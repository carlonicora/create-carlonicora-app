import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";

// The service worker is three static files in public/: sw.js (the library's
// standard worker, copied verbatim), sw-config.js and offline.html (per app).
// Nothing builds or serves them, so this spec is what keeps them honest.
const OFFLINE_KEY_PATH = "offline";
const APP_ID = "{{name}}";

const WEB_DIR = path.resolve(__dirname, "../..");
const PUBLIC_DIR = path.join(WEB_DIR, "public");
const THEME_TOKENS = ["background", "foreground", "muted", "muted-foreground", "primary", "primary-foreground"];

const read = (file: string) => readFileSync(file, "utf8");
const offlineHtml = () => read(path.join(PUBLIC_DIR, "offline.html"));
const librarySwPath = () => createRequire(import.meta.url).resolve("@carlonicora/nextjs-jsonapi/pwa/sw.js");

/** Every `:root` / `.name` block that declares --background, as selector → token → value. */
function themeBlocks(css: string): Map<string, Map<string, string>> {
  const blocks = new Map<string, Map<string, string>>();
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector, body] of stripped.matchAll(/(:root|\.[\w-]+)\s*\{([^{}]*)\}/g)) {
    if (!/--background\s*:/.test(body)) continue;
    const tokens = new Map<string, string>();
    for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) tokens.set(name, value.trim());
    blocks.set(selector, tokens);
  }
  return blocks;
}

describe("service worker files", () => {
  it("public/sw.js is byte-identical to the library's pwa/sw.js", () => {
    const library = readFileSync(librarySwPath());
    const app = readFileSync(path.join(PUBLIC_DIR, "sw.js"));
    expect(app.equals(library)).toBe(true);
  });

  it("sw-config.js sets NJA_SW_CONFIG with appId, a matching offlineRevision and an existing icon", () => {
    const self: { NJA_SW_CONFIG?: { appId: string; offlineRevision: string; notificationIcon: string } } = {};
    new Function("self", read(path.join(PUBLIC_DIR, "sw-config.js")))(self);
    const config = self.NJA_SW_CONFIG;

    expect(config?.appId).toBe(APP_ID);
    expect(config?.offlineRevision).toBe(createHash("sha256").update(offlineHtml()).digest("hex").slice(0, 8));
    // A missing or empty icon must not resolve to public/ itself (a directory exists too).
    const icon = config?.notificationIcon;
    expect(icon, "notificationIcon").toMatch(/^\/.+/);
    const iconPath = path.join(PUBLIC_DIR, icon as string);
    expect(existsSync(iconPath) && statSync(iconPath).isFile(), iconPath).toBe(true);
  });

  it("offline.html is self-contained", () => {
    const html = offlineHtml();
    expect(html).not.toContain("/_next/");
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+href=/i);
    expect(html).not.toContain("url(http");
    expect(html).not.toContain("@import");
  });

  it("offline.html carries the offline strings of every shipped locale", () => {
    const html = offlineHtml();
    for (const locale of routing.locales) {
      const messages = JSON.parse(read(path.join(WEB_DIR, "messages", `${locale}.json`)));
      const strings = OFFLINE_KEY_PATH.split(".").reduce((node, key) => node?.[key], messages);
      for (const key of ["title", "description", "retry"]) {
        expect(strings?.[key], `${locale}.${key}`).toBeTruthy();
        expect(html, `${locale}.${key}`).toContain(JSON.stringify(strings[key]));
      }
    }
  });

  it("offline.html carries the globals.css tokens per theme block", () => {
    const expected = themeBlocks(read(path.join(WEB_DIR, "src/app/globals.css")));
    const style = /<style>([\s\S]*?)<\/style>/.exec(offlineHtml())?.[1] ?? "";
    const actual = themeBlocks(style);

    expect(expected.has(":root")).toBe(true);
    for (const [selector, tokens] of expected) {
      for (const token of THEME_TOKENS) {
        // Both sides must declare the token: undefined === undefined is not a match.
        expect(tokens.get(token), `globals.css ${selector} --${token}`).toBeDefined();
        expect(actual.get(selector)?.get(token), `${selector} --${token}`).toBe(tokens.get(token));
      }
    }
  });

  it("no Serwist, no worker build, no dev worker remain", () => {
    const pkg = JSON.parse(read(path.join(WEB_DIR, "package.json")));
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(names.filter((name) => name === "serwist" || name.startsWith("@serwist/") || name === "esbuild")).toEqual(
      [],
    );
    expect(existsSync(path.join(WEB_DIR, "src/app/sw.ts"))).toBe(false);
    expect(existsSync(path.join(WEB_DIR, "src/app/serwist"))).toBe(false);
    expect(existsSync(path.join(PUBLIC_DIR, "sw-dev.js"))).toBe(false);
  });

  it("versions.production.json pins the installed library's major", () => {
    const versions = JSON.parse(read(path.resolve(WEB_DIR, "../../versions.production.json")));
    const installed = JSON.parse(read(path.resolve(path.dirname(librarySwPath()), "../package.json")));
    const major = (version: string) => version.replace(/^[^\d]*/, "").split(".")[0];
    expect(major(versions["@carlonicora/nextjs-jsonapi"])).toBe(major(installed.version));
  });
});
