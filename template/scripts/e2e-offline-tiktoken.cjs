// e2e only. Preloaded (node --require) into the api, worker and corpus of every
// e2e shard by scripts/e2e.sh.
//
// @langchain/core's getEncoding() downloads its token table from the hard-coded
// https://tiktoken.pages.dev/js/<encoding>.json on the first streamed chat call
// (ChatOpenAI estimates token usage for streams). That is a real third-party
// call, which the runner's network check rejects. js-tiktoken ships the same
// tables locally (js-tiktoken/ranks/<encoding>), so this answers that one URL
// from them and passes every other request through untouched.
const { createRequire } = require("node:module");
const path = require("node:path");

const TIKTOKEN_URL = /^https:\/\/tiktoken\.pages\.dev\/js\/([a-z0-9_]+)\.json$/;
const requireFromPackage = createRequire(
  path.join(__dirname, "..", "packages", "nestjs-neo4jsonapi", "package.json"),
);

const realFetch = globalThis.fetch;

globalThis.fetch = async function e2eOfflineFetch(input, init) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
  const match = typeof url === "string" ? TIKTOKEN_URL.exec(url) : null;
  if (!match) return realFetch(input, init);
  const ranks = requireFromPackage(`js-tiktoken/ranks/${match[1]}`);
  return new Response(JSON.stringify(ranks.default ?? ranks), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};
