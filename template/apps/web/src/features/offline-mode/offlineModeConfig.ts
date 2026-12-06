import { getPathname } from "@/i18n/navigation";
import type { OfflineConfig } from "@carlonicora/nextjs-jsonapi/offline";

/**
 * Offline mode (opt-in, `@carlonicora/nextjs-jsonapi/offline`, see the library's
 * docs/offline-mode.md).
 *
 * OFF until this app fills `buildOfflineModeConfig()`. While it answers null, nothing
 * offline runs: OfflineModeRuntime renders nothing, the offline shell (/offline) shows
 * the "You are offline" page, and the service worker precaches no shell because
 * public/sw-config.js leaves `offlineShell` commented out.
 *
 * Offline mode needs app-specific choices, so the template cannot make them:
 * - `rootModule` + `listSyncRoots`: the record kind that owns every other record kept
 *   on the device (one database per user), and which of those roots this user keeps.
 *   The API must answer `{rootModule}/:rootId/sync` for it.
 * - `types`: one `OfflineTypeConfig` per record type the device keeps.
 * - `routes`: local answers for the app's custom endpoints (generic CRUD on a
 *   configured type is answered by the library; anything else answers 503 offline).
 * - `offlineModeScreens` (offlineModeScreens.ts): which pages the shell can draw
 *   from the device copy.
 *
 * To turn it on: return a config below, list screens in offlineModeScreens.ts,
 * uncomment `offlineShell` (and `offlineImageHosts` if records hold API images) in
 * public/sw-config.js, and pass a `beforeLogout` to <Logout> that calls
 * `prepareOfflineLogout()` / `finishOfflineLogout(userId)` so unsent changes are never
 * dropped silently.
 */

/** How often the background sync runs while online. */
export const OFFLINE_SYNC_INTERVAL_MS = 300000;

/** The signed-in user, as the React tree knows it. The runtime reads it outside React. */
let currentUserId: string | undefined;

export function setOfflineModeUserId(userId: string | undefined): void {
  currentUserId = userId;
}

/** For `OfflineConfig.getUserId`: the runtime calls it outside React. */
export function getOfflineModeUserId(): string | undefined {
  return currentUserId;
}

export function buildOfflineModeConfig(): OfflineConfig | null {
  // Return the app's config here, for example:
  // return {
  //   getUserId: getOfflineModeUserId,
  //   rootModule: Modules.YourRoot,
  //   types: [...],
  //   routes: [...],
  //   listSyncRoots: async () => (await YourRootService.findMany({ fetchAll: true })).map((root) => root.id),
  //   requireOptIn: true,
  //   shellPath: offlineShellPath,
  //   syncIntervalMs: OFFLINE_SYNC_INTERVAL_MS,
  // };
  return null;
}

/** The offline shell of a locale: src/app/[locale]/offline, cached by the service worker. */
export function offlineShellPath(locale: string): string {
  return getPathname({ href: "/offline", locale });
}
