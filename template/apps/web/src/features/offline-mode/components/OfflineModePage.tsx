"use client";

import { Button, ContentTitle, RoundPageContainer } from "@carlonicora/nextjs-jsonapi/components";
import { SharedProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { RefreshCwIcon, WifiOffIcon } from "lucide-react";
import { useTranslations } from "next-intl";

type OfflineModePageProps = {
  /**
   * Inside the app frame (a signed-in user): the notice sits in a RoundPageContainer,
   * like every other page. Without the frame (nobody signed in on this device) it is
   * the bare notice.
   */
  framed?: boolean;
};

/**
 * The "You are offline" page inside the offline shell: the same text and Retry button
 * as public/offline.html (the `offline.*` strings), for a path the shell has no screen
 * for or a screen whose data is not on this device.
 */
export function OfflineModePage({ framed = false }: OfflineModePageProps) {
  const t = useTranslations();

  const body = (
    <div className="flex min-h-[60dvh] flex-1 flex-col items-center justify-center p-4 text-center">
      <div className="bg-muted text-muted-foreground mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full">
        <WifiOffIcon className="h-8 w-8" aria-hidden="true" />
      </div>
      <ContentTitle element={t("offline.title")} headingLevel={1} className="mb-2 justify-center text-center" />
      <p className="text-muted-foreground mb-6 max-w-md text-sm">{t("offline.description")}</p>
      <Button size="sm" onClick={() => window.location.reload()}>
        <RefreshCwIcon aria-hidden="true" />
        {t("offline.retry")}
      </Button>
    </div>
  );

  if (!framed) return body;

  return (
    <SharedProvider value={{ breadcrumbs: [], title: { type: t("offline.title") } }}>
      <RoundPageContainer testId="page-offline">{body}</RoundPageContainer>
    </SharedProvider>
  );
}
