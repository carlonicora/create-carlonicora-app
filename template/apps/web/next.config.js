const { createNextConfig } = require("@carlonicora/nextjs-jsonapi/next-config");
const createNextIntlPlugin = require("next-intl/plugin");
const createMDX = require("@next/mdx");

const withNextIntl = createNextIntlPlugin();
const withMDX = createMDX({ extension: /\.mdx?$/ });

const nextConfig = withNextIntl(
  withMDX(
    createNextConfig({
      devOrigins: ["{{name}}.test"],
      // stripe: billing; discord: avatars of Discord logins; googleMaps: the company
      // editor's address autocomplete (FormPlaceAutocomplete, Places API).
      // No turnstile (nothing renders a widget) and no googleFonts (next/font self-hosts Inter).
      services: ["stripe", "discord", "googleMaps"],
      mdx: true,
    }),
  ),
);

// A sharded e2e run (scripts/e2e.sh) builds the app once per shard, because each shard's
// NEXT_PUBLIC_* URLs carry its own ports and are inlined at build time. createNextConfig
// gives every E2E_BUILD the same ".next-e2e", so the other shards name their own directory.
// Set for `next build` AND `next start`, like E2E_BUILD.
if (process.env.E2E_BUILD === "true" && process.env.E2E_DIST_DIR) {
  nextConfig.distDir = process.env.E2E_DIST_DIR;
}

// Dev only (the flag is read only by `next dev`). By default React's server-component debug
// data reaches the browser over the dev server's websocket, keyed to the one request that
// rendered the page, and the page does not start until that channel delivers. The offline
// shell (src/app/[locale]/offline) is a page cached by the service worker: offline there is
// no websocket and the request is long gone, so the cached shell would never start and every
// offline page would be blank. false puts the same debug data inside the page's own stream.
nextConfig.experimental = { ...nextConfig.experimental, reactDebugChannel: false };

module.exports = nextConfig;
