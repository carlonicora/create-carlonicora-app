import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { gotoWithRetry } from "../support/actions";

/**
 * The `chromium-pwa` project: baseURL is http://localhost:<port> and the
 * storageState is the localhost-domain administrator session, because
 * `navigator.serviceWorker` exists only in a secure context and the custom
 * host over plain HTTP is not one. Same server either way.
 *
 * public/sw.js is the library's standard worker: without `offlineShell` in
 * public/sw-config.js it caches exactly one thing, /offline.html, under
 * `<appId>-offline-<offlineRevision>`, and answers a navigation whose fetch
 * throws with that page.
 */
const APP_ID = "{{name}}";
const DEFAULT_LOCALE = "en";
const offline = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../messages", `${DEFAULT_LOCALE}.json`), "utf8"),
).offline;

test.describe("service worker", () => {
  test("sw.js, sw-config.js and offline.html are served as static files", async ({ request }) => {
    for (const file of ["/sw.js", "/sw-config.js"]) {
      const response = await request.get(file);
      expect(response.status(), file).toBe(200);
      expect(response.headers()["content-type"], file).toMatch(/javascript/);
    }
    const page = await request.get("/offline.html");
    expect(page.status()).toBe(200);
    expect(page.headers()["content-type"]).toMatch(/text\/html/);
  });

  test("installs, caches only the offline page, and falls back to it offline", async ({ page, context }) => {
    // A cache the new worker must delete on activate. Created on the static
    // offline page, which registers nothing, so it exists before any worker does.
    await page.goto("/offline.html");
    await page.evaluate(() => caches.open("stale-test"));

    await gotoWithRetry(page, "/", (p) => p.getByTestId("admin-index-companies"));
    await page.evaluate(() => navigator.serviceWorker.ready);

    await expect
      .poll(() => page.evaluate(() => caches.keys()), { timeout: 30000 })
      .toEqual([expect.stringMatching(new RegExp(`^${APP_ID}-offline-`))]);
    const entries = await page.evaluate(async () => {
      const [name] = await caches.keys();
      const requests = await (await caches.open(name)).keys();
      return requests.map((request) => request.url);
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatch(/\/offline\.html$/);

    const heading = page.getByRole("heading", { name: offline.title });
    try {
      await context.setOffline(true);
      await page.goto("/administration", { waitUntil: "domcontentloaded" }).catch(() => undefined);
      await expect(heading).toBeVisible({ timeout: 15000 });
      // The worker answered the navigation with the offline page: the address
      // bar stays on the requested URL.
      expect(page.url()).toContain("/administration");
    } finally {
      await context.setOffline(false);
    }

    // Retry reloads the SAME URL, which now succeeds for real.
    await page.getByRole("button", { name: offline.retry }).click();
    await expect(page.getByTestId("admin-index-companies")).toBeVisible({ timeout: 15000 });
  });
});
