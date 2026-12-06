"use client";

import { InstallPrompt } from "@/features/pwa/components/InstallPrompt";
import { usePWA } from "@/hooks/usePWA";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

/** Stable sonner ids so a flapping connection replaces the toast, not stacks it. */
const OFFLINE_TOAST_ID = "pwa-offline";
const UPDATE_TOAST_ID = "pwa-update";

export function PWAProvider({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const { updateAvailable, applyUpdate, isOnline } = usePWA();
  const wasOnline = useRef(true);

  // Register the worker for EVERY user, in every environment. The package's
  // usePushNotifications also registers (identical URL — idempotent) but only for
  // logged-in non-administrators; without this call, administrators never get
  // the offline fallback or update detection.
  //
  // The URL MUST match the package's registration exactly, or the two alternately
  // replace the scope-"/" registration on every mount, reinstalling the worker and
  // re-firing the update toast. Relative, because an absolute app URL registers on
  // one origin only and fails on previews and custom hosts. updateViaCache "none"
  // keeps an HTTP cache from serving a stale sw-config.js.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  }, []);

  // iOS (Safari and standalone) can leave the layout viewport scrolled after the
  // software keyboard closes. The app shell is a fixed-height column with no body
  // scroll, so any residual offset IS the stuck-keyboard state — snap back. The
  // scrollHeight guard means genuinely scrollable pages are never touched.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (
        vv.height >= window.innerHeight - 1 &&
        window.scrollY > 0 &&
        document.body.scrollHeight <= window.innerHeight + 1
      ) {
        window.scrollTo(0, 0);
      }
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!updateAvailable) return;
    toast.info(t("pwa.update.available"), {
      id: UPDATE_TOAST_ID,
      duration: Infinity,
      action: { label: t("pwa.update.button"), onClick: applyUpdate },
    });
  }, [updateAvailable, applyUpdate, t]);

  useEffect(() => {
    if (!isOnline) {
      toast.warning(t("pwa.offline.title"), { id: OFFLINE_TOAST_ID, duration: Infinity });
      wasOnline.current = false;
      return;
    }
    // Only announce recovery if we actually went offline — otherwise every mount
    // would fire a spurious "back online" toast.
    if (!wasOnline.current) {
      toast.dismiss(OFFLINE_TOAST_ID);
      toast.success(t("pwa.online.restored"), { id: OFFLINE_TOAST_ID });
      wasOnline.current = true;
    }
  }, [isOnline, t]);

  return (
    <>
      {children}
      <InstallPrompt />
    </>
  );
}
