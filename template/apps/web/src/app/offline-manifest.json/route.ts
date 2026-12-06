// Outside [locale]: the proxy matcher skips dotted paths, so nothing rewrites this
// route to a locale.
//
// A route handler renders no layout, so nothing else loads env.ts here.
import "@/config/env";
import { buildOfflineManifest, OFFLINE_SQLITE_FILES } from "@carlonicora/nextjs-jsonapi/server";
import { connection } from "next/server";
import path from "node:path";

// The same directory next.config builds into: an e2e build writes to
// E2E_DIST_DIR (one per shard) or createNextConfig's ".next-e2e", `next dev` to
// ".next/dev", every other build to ".next". So every running server describes its own build.
function distDir(): string {
  if (process.env.E2E_BUILD === "true") return process.env.E2E_DIST_DIR || ".next-e2e";
  if (process.env.NODE_ENV === "development") return path.join(".next", "dev");
  return ".next";
}

// The icon files public/manifest.json lists (public/icons/).
const OFFLINE_MANIFEST_ICONS = [
  ...[72, 128, 144, 152, 192, 384, 512].map((size) => `/icons/web-app-manifest-${size}x${size}.png`),
  "/icons/favicon-96x96.png",
  "/icons/web-app-manifest-192x192-maskable.png",
  "/icons/web-app-manifest-512x512-maskable.png",
];

// The service worker reads this on install to precache the offline shell
// (`<appId>-shell-<buildId>`), but only once public/sw-config.js sets `offlineShell`
// (offline mode, src/features/offline-mode). Read per request, never during `next build`.
export async function GET() {
  await connection();

  const manifest = await buildOfflineManifest({
    // Read at run time from the server's own build folder; not a file the bundle needs traced.
    distDir: path.join(/* turbopackIgnore: true */ process.cwd(), distDir()),
    // The SQLite files the device worker loads (public/offline-sqlite/, scripts/copy-offline-sqlite.mjs),
    // then the app manifest, its icons and the logo the app frame shows: the frame renders offline too.
    extraAssets: [
      ...OFFLINE_SQLITE_FILES.map((file) => `/offline-sqlite/${file}`),
      "/manifest.json",
      "/favicon.ico",
      "/logo.webp",
      ...OFFLINE_MANIFEST_ICONS,
    ],
  });
  // The worker caches each asset under the URL listed here and looks it up by the exact URL
  // the page requests. Next writes asset links with each path segment encodeURIComponent'd
  // (next/dist/shared/lib/encode-uri-path), so list them the same way: a dev chunk named
  // "[root-of-the-server]__x.js" or "02gs_@base-ui_x.js" is requested as %5B…%5D / %40 and
  // would otherwise miss the cache, leaving the offline shell without its CSS and code.
  const assets = manifest.assets.map((asset) => asset.split("/").map(encodeURIComponent).join("/"));
  return Response.json({ ...manifest, assets }, { headers: { "Cache-Control": "no-store" } });
}
