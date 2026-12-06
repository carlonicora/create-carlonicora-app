import { matchPattern } from "@carlonicora/nextjs-jsonapi/offline";
import type { ReactNode } from "react";

/**
 * A page the offline shell can draw from the device copy. `pattern` is the app path
 * without the locale prefix, one entry per segment, ":name" for a parameter
 * (["accounts", ":id"] matches /accounts/123). `load` reads the records through the
 * usual services (answered from the device copy while offline) and returns the same
 * Provider + screen the online page renders.
 */
export type OfflineModeScreen = {
  pattern: string[];
  load: (params: Record<string, string>) => Promise<ReactNode>;
};

/** Empty until the app turns offline mode on (offlineModeConfig.ts). */
export const offlineModeScreens: OfflineModeScreen[] = [];

/** The screen for a browser path (any locale prefix), or null: the shell then shows the offline page. */
export function matchOfflineModeScreen(
  pathname: string,
  locales: readonly string[],
): { screen: OfflineModeScreen; params: Record<string, string> } | null {
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const path = `/${(locales.includes(segments[0]) ? segments.slice(1) : segments).join("/")}`;
  for (const screen of offlineModeScreens) {
    const params = matchPattern(screen.pattern, path);
    if (params) return { screen, params };
  }
  return null;
}
