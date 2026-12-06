// node --test scripts/e2e-offline-tiktoken.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const requireFromPackage = createRequire(path.join(here, "..", "packages", "nestjs-neo4jsonapi", "package.json"));

test("answers the tiktoken.pages.dev table from the local js-tiktoken ranks, without the network", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    throw new Error("network must not be reached");
  };
  try {
    delete require.cache[require.resolve("./e2e-offline-tiktoken.cjs")];
    require("./e2e-offline-tiktoken.cjs");
    const res = await globalThis.fetch("https://tiktoken.pages.dev/js/cl100k_base.json");
    const data = await res.json();
    const { Tiktoken } = requireFromPackage("js-tiktoken/lite");
    assert.ok(new Tiktoken(data).encode("hello world").length > 0);
    assert.deepEqual(calls, []);

    await assert.rejects(globalThis.fetch("https://example.org/x"), /network must not be reached/);
    assert.deepEqual(calls, ["https://example.org/x"]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
