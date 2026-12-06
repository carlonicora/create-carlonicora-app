"use client";

import { usePWA } from "@/hooks/usePWA";
import {
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@carlonicora/nextjs-jsonapi/components";
import { Share, X } from "lucide-react";
import { useTranslations } from "next-intl";

export function InstallPrompt() {
  const t = useTranslations();
  const { isIOS, showInstallPrompt, install, dismissInstallPrompt } = usePWA();

  if (!showInstallPrompt) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:hidden">
      <Card size="sm" className="shadow-lg">
        <CardHeader>
          <CardTitle>{t("pwa.install.title")}</CardTitle>
          <CardDescription>{isIOS ? t("pwa.install.ios_description") : t("pwa.install.description")}</CardDescription>
          {/* CardAction is the design system's slot for header-trailing controls:
              CardHeader switches to grid-cols-[1fr_auto] when one is present, so
              the button lands in the card's own top-right corner. Absolute
              positioning would anchor to the outer fixed wrapper instead — Card
              is not position:relative.
              Base UI note: this is a plain Button, NOT a trigger, so no `render`
              prop is involved and no nested <button> can occur. */}
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label={t("pwa.install.dismiss")} onClick={dismissInstallPrompt}>
              <X />
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {isIOS ? (
            // iOS Safari has no beforeinstallprompt, so installation is manual.
            // Role 8 UI chrome, single-line, hence plain text-xs.
            <ol className="text-muted-foreground flex flex-col gap-1 text-xs">
              <li className="flex items-center gap-2">
                <Share className="size-3.5 shrink-0" aria-hidden />
                {t("pwa.install.ios_step1")}
              </li>
              <li className="flex items-center gap-2">
                <span className="size-3.5 shrink-0" aria-hidden />
                {t("pwa.install.ios_step2")}
              </li>
            </ol>
          ) : (
            <Button onClick={() => void install()} className="w-full">
              {t("pwa.install.button")}
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
