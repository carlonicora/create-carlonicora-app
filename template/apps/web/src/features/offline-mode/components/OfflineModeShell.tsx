"use client";

import LayoutDetails from "@/features/common/components/details/LayoutDetails";
import { SessionFallback } from "@/features/common/components/session/SessionFallback";
import { OfflineModePage } from "@/features/offline-mode/components/OfflineModePage";
import { OfflineModeRuntime } from "@/features/offline-mode/components/OfflineModeRuntime";
import { buildOfflineModeConfig } from "@/features/offline-mode/offlineModeConfig";
import { matchOfflineModeScreen } from "@/features/offline-mode/offlineModeScreens";
import { routing } from "@/i18n/routing";
import { RoleId } from "@{{name}}/shared";
import { SidebarProvider } from "@carlonicora/nextjs-jsonapi/components";
import {
  CurrentUserProvider,
  DateLocaleProvider,
  NotificationContextProvider,
  SessionProvider,
  SocketProvider,
  useCurrentUserContext,
  ViewportProvider,
} from "@carlonicora/nextjs-jsonapi/contexts";
import { CURRENT_USER_STORAGE_KEY, MOBILE_BREAKPOINT, VIEWPORT_COOKIE_NAME } from "@carlonicora/nextjs-jsonapi/core";
import { configureOffline, isOfflineConfigured, isOfflineEnabledOnDevice } from "@carlonicora/nextjs-jsonapi/offline";
import { ReactNode, useEffect, useState } from "react";

type SessionPromise = Parameters<typeof SessionProvider>[0]["session"];
type SessionSnapshot = Awaited<SessionPromise>;

function readCookie(name: string): string | undefined {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
}

/**
 * The session the shell hands to the providers, built in the browser: signed in when
 * CurrentUserProvider's localStorage copy of the user is there. No token, so the socket
 * does not connect offline.
 */
function readBrowserSession(): SessionSnapshot {
  let storedUser: string | null = null;
  try {
    storedUser = window.localStorage.getItem(CURRENT_USER_STORAGE_KEY);
  } catch {
    storedUser = null;
  }
  const viewport = readCookie(VIEWPORT_COOKIE_NAME);

  return {
    isLogged: !!storedUser && storedUser !== "null",
    isAdministrator: (readCookie("roles") ?? "").includes(RoleId.Administrator),
    token: undefined,
    sidebarOpen: readCookie("sidebar_state") !== "false",
    isMobile: viewport ? viewport === "1" : window.innerWidth < MOBILE_BREAKPOINT,
    // The browser's language order, in the Accept-Language shape the server reads.
    acceptLanguage: navigator.languages.join(",") || navigator.language,
  };
}

/** A promise `use()` reads at once: it is already marked fulfilled, so nothing suspends. */
function fulfilled(snapshot: SessionSnapshot): SessionPromise {
  return Object.assign(Promise.resolve(snapshot), { status: "fulfilled", value: snapshot });
}

type ScreenState = { kind: "loading" } | { kind: "screen"; node: ReactNode } | { kind: "offline" };

/** The screen of the current path drawn from the device copy, or the offline page. */
function OfflineModeScreen() {
  const { currentUser } = useCurrentUserContext();
  const userId = currentUser?.id;
  const [state, setState] = useState<ScreenState>({ kind: "loading" });

  useEffect(() => {
    if (!userId) return;
    // OfflineModeRuntime configures the layer in its own effect, which runs first; the
    // guard keeps the loader from reaching the network if it has not yet.
    if (!isOfflineConfigured()) {
      const config = buildOfflineModeConfig();
      if (config) configureOffline(config);
    }

    // Offline mode not configured, or off on this device: nothing was saved, so every
    // page is the offline notice.
    if (!isOfflineConfigured() || !isOfflineEnabledOnDevice(userId)) {
      setState({ kind: "offline" });
      return;
    }

    const current = matchOfflineModeScreen(window.location.pathname, routing.locales);
    if (!current) {
      setState({ kind: "offline" });
      return;
    }

    let cancelled = false;
    // Query values come first, so a path param always wins.
    const params = { ...Object.fromEntries(new URLSearchParams(window.location.search)), ...current.params };
    current.screen
      .load(params)
      .then((node) => {
        if (!cancelled) setState({ kind: "screen", node });
      })
      .catch((error) => {
        console.error("[offline] could not open this page from the device copy", error);
        if (!cancelled) setState({ kind: "offline" });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  if (state.kind === "screen") return <>{state.node}</>;
  if (state.kind === "offline") return <OfflineModePage framed />;
  return null;
}

/**
 * The offline shell: the client providers AppShell mounts, then the screen of the
 * failed navigation's path. Everything that reads the browser runs after mount, so the
 * prerender of the shell touches no `window` and calls no API.
 */
export function OfflineModeShell() {
  const [browserSession, setBrowserSession] = useState<{ snapshot: SessionSnapshot; session: SessionPromise } | null>(
    null,
  );

  useEffect(() => {
    const snapshot = readBrowserSession();
    setBrowserSession({ snapshot, session: fulfilled(snapshot) });
  }, []);

  if (!browserSession) return <SessionFallback />;

  // Nobody signed in on this device: the offline page, without the app frame (the
  // frame would send the visitor to a login page that cannot load offline).
  if (!browserSession.snapshot.isLogged) return <OfflineModePage />;

  const { session } = browserSession;

  return (
    <SessionProvider session={session}>
      <ViewportProvider session={session}>
        <DateLocaleProvider session={session}>
          <SocketProvider session={session}>
            <CurrentUserProvider>
              <NotificationContextProvider>
                <SidebarProvider session={session}>
                  <OfflineModeRuntime />
                  <LayoutDetails>
                    <OfflineModeScreen />
                  </LayoutDetails>
                </SidebarProvider>
              </NotificationContextProvider>
            </CurrentUserProvider>
          </SocketProvider>
        </DateLocaleProvider>
      </ViewportProvider>
    </SessionProvider>
  );
}
