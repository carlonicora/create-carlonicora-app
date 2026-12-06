"use client";

import { isIOSDevice, isStandaloneDisplay } from "@/features/pwa/utils/platform";
import { useCallback, useEffect, useState } from "react";
import { ENV } from "@/config/middleware-env";

export const PWA_DISMISS_STORAGE_KEY = "pwa-install-prompt-dismissed";

/** Chromium-only; not in lib.dom. */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export type UsePWAReturn = {
  isIOS: boolean;
  isStandalone: boolean;
  isOnline: boolean;
  canInstall: boolean;
  showInstallPrompt: boolean;
  updateAvailable: boolean;
  install: () => Promise<void>;
  dismissInstallPrompt: () => void;
  applyUpdate: () => void;
};

export function usePWA(): UsePWAReturn {
  const [isIOS, setIsIOS] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | undefined>(undefined);
  const [dismissed, setDismissed] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  // Deliberately seeded `true` rather than from navigator.onLine: the dev
  // server's HMR socket makes navigator.onLine report false negatives on first
  // paint, which would flash an "offline" toast on every reload. Only the
  // explicit online/offline events mutate it.
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;

    setIsIOS(
      isIOSDevice({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
        platform: navigator.platform,
      }),
    );
    setIsStandalone(
      isStandaloneDisplay({
        matchesStandaloneQuery: window.matchMedia("(display-mode: standalone)").matches,
        navigatorStandalone: (navigator as Navigator & { standalone?: boolean }).standalone,
      }),
    );
    setDismissed(localStorage.getItem(PWA_DISMISS_STORAGE_KEY) === "true");

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);

    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // The worker is registered by PWAProvider (and again, idempotently, by the
  // package's usePushNotifications for push-enabled users); this only WATCHES
  // for a waiting update. `ready` rather than a one-shot getRegistration(): the
  // registration usually lands after this hook mounts, and getRegistration()
  // would resolve undefined and leave update detection dead for the session.
  useEffect(() => {
    // Dev rebuilds the worker on every source change; the update toast would
    // spam. Updates are a production concern.
    if (!ENV.IS_PRODUCTION) return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    let cancelled = false;
    void navigator.serviceWorker.ready.then((registration) => {
      if (cancelled) return;
      if (registration.waiting) setUpdateAvailable(true);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) setUpdateAvailable(true);
        });
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const install = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setInstallEvent(undefined);
  }, [installEvent]);

  const dismissInstallPrompt = useCallback(() => {
    localStorage.setItem(PWA_DISMISS_STORAGE_KEY, "true");
    setDismissed(true);
  }, []);

  const applyUpdate = useCallback(() => {
    void navigator.serviceWorker.ready.then((registration) => {
      if (!registration.waiting) return;
      // Reload only once the new worker has taken control — an immediate reload
      // can beat activation and serve the OLD assets again.
      navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
      registration.waiting.postMessage({ type: "SKIP_WAITING" });
    });
  }, []);

  // iOS Safari never fires beforeinstallprompt, so an install offer there is
  // instructional. Gating on !isStandalone is what stops an ALREADY-INSTALLED
  // iOS app from advertising installation to itself — the bug in the previous
  // implementation.
  const canInstall = (!!installEvent || isIOS) && !isStandalone;

  return {
    isIOS,
    isStandalone,
    isOnline,
    canInstall,
    showInstallPrompt: canInstall && !dismissed,
    updateAvailable,
    install,
    dismissInstallPrompt,
    applyUpdate,
  };
}
