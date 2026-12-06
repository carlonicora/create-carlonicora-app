"use client";

import { usePageUrlGenerator } from "@carlonicora/nextjs-jsonapi/client";
import { UserAvatar, useSidebarControls } from "@carlonicora/nextjs-jsonapi/components";
import {
  MobileNavigationProvider,
  useCurrentUserContext,
  type MobileNavigationItem,
} from "@carlonicora/nextjs-jsonapi/contexts";
import { UserInterface } from "@carlonicora/nextjs-jsonapi/core";
import { PanelLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useMemo, type ReactNode } from "react";

/**
 * Selects which items the package's MobileNavigationBar shows: menu, home and
 * account. The bar itself is rendered by RoundPageContainer and shows nothing
 * on desktop.
 *
 * MUST render inside ViewportProvider so the bar's useIsMobile() reads the
 * server-seeded value and does not pop in a frame after hydration, and inside
 * SidebarProvider for the menu slot.
 */
export default function AppMobileNavigation({ children }: { children: ReactNode }) {
  const t = useTranslations();
  const { currentUser } = useCurrentUserContext<UserInterface>();
  const generateUrl = usePageUrlGenerator();
  // useSidebarControls, not useSidebar: this wrapper sits between the layout and
  // {children}, and useSidebar suspends on the session to read isMobile.
  const { toggleSidebar } = useSidebarControls();

  const items = useMemo(() => {
    const next: MobileNavigationItem[] = [];

    // Opens the off-canvas sidebar — the exhaustive navigation the bar shortcuts.
    next.push({
      key: "menu",
      label: t("common.mobileNavigation.menu"),
      icon: PanelLeftIcon,
      onClick: () => toggleSidebar(),
    });

    next.push({
      key: "home",
      label: t("common.home"),
      // A bare <Image>, never a Link-wrapped logo: the bar already wraps href
      // slots in a <Link>, and nested anchors are invalid HTML and trigger a
      // hydration error.
      render: <Image src="/logo.webp" alt="" width={24} height={24} className="size-6 object-contain" />,
      href: generateUrl({ page: "/" }),
    });

    if (currentUser) {
      next.push({
        key: "account",
        label: t("common.mobileNavigation.account"),
        // showTooltip={false} is load-bearing: the tooltip variant wraps the
        // avatar in a TooltipTrigger <button>, and this href slot is already
        // wrapped in a <Link>.
        render: <UserAvatar user={currentUser} className="h-6 w-6" showTooltip={false} />,
        href: generateUrl({ page: "/settings" }),
      });
    }

    return next;
  }, [currentUser, generateUrl, t, toggleSidebar]);

  return <MobileNavigationProvider items={items}>{children}</MobileNavigationProvider>;
}
