"use client";

import { TrialExpiringBanner } from "@/features/common/components/banners/TrialExpiringBanner";
import AppMobileNavigation from "@/features/common/components/navigations/AppMobileNavigation";
import QuickCreateMenu from "@/features/common/components/navigations/QuickCreateMenu";
import { AppSidebar } from "@/features/common/components/session/AppSidebar";
import { SidebarSkeleton } from "@/features/common/components/skeletons/SidebarSkeleton";
import { TrialBlockingWrapper } from "@/features/common/components/wrappers/TrialBlockingWrapper";
import { useNotificationSync, usePageTracker } from "@carlonicora/nextjs-jsonapi/client";
import { HeaderLeftContentProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { Suspense, useEffect, useRef } from "react";

type LayoutDetailsProps = { children: React.ReactNode };

// usePageTracker reads the pathname, which suspends during the shell prerender.
// It lives in its own leaf behind its own boundary so the frame and {children}
// are never held behind it.
function PageTracker() {
  usePageTracker();
  return null;
}

// Publishes the slot's live height as `--app-banner-h` on <html>. The library's
// RoundPageContainer sizes the page as the viewport minus the header minus this
// value; without it a banner pushes the page past the viewport and full-height
// pages scroll the banner out of view.
function BannerSlot({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty("--app-banner-h", `${element.offsetHeight}px`);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--app-banner-h");
    };
  }, []);

  return (
    <div ref={ref} className="shrink-0">
      {children}
    </div>
  );
}

export default function LayoutDetails({ children }: LayoutDetailsProps) {
  // Notifications are loaded once by NotificationContextProvider's own mount
  // effect; this component no longer triggers a duplicate load.
  useNotificationSync();

  return (
    <div data-wrapper className="bg-sidebar flex h-full w-full">
      <Suspense fallback={null}>
        <PageTracker />
      </Suspense>
      <Suspense fallback={<SidebarSkeleton />}>
        <AppSidebar />
      </Suspense>
      <HeaderLeftContentProvider content={<QuickCreateMenu />}>
        <div className="flex min-w-0 flex-1 flex-col">
          <BannerSlot>
            <TrialExpiringBanner />
          </BannerSlot>
          {/* The mobile bottom bar's items; RoundPageContainer renders the bar. */}
          <AppMobileNavigation>
            {/* Covers only this column while the subscription status loads or
                blocks, so the sidebar skeleton shows on a cold load. */}
            <TrialBlockingWrapper>{children}</TrialBlockingWrapper>
          </AppMobileNavigation>
        </div>
      </HeaderLeftContentProvider>
    </div>
  );
}
