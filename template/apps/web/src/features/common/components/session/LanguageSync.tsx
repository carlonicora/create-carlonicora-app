"use client";

import { usePathname, useRouter } from "@/i18n/navigation";
import { resolveLanguageSync } from "@/utils/language-sync";
import { useCurrentUserContext } from "@carlonicora/nextjs-jsonapi/contexts";
import { UserInterface, UserService } from "@carlonicora/nextjs-jsonapi/core";
import { SUPPORTED_LANGUAGES } from "@{{name}}/shared";
import { useLocale } from "next-intl";
import { useEffect, useRef } from "react";

/**
 * Keeps the saved user language and the URL locale in step. Renders nothing.
 *
 * First authenticated load with no saved language: the current locale is saved
 * silently. A saved language that differs from the URL locale wins: the page
 * moves to the saved locale.
 *
 * The decision is made on the language read from the API, not on the cached
 * user: that cache lives in localStorage and is only refreshed at login or on a
 * token refresh, so after a change on another device it still holds the old
 * language and would send the page back to it. It runs once per mount, so a
 * failed save or a slow navigation can never loop; a locale change remounts the
 * root layout and with it this check.
 */
export function LanguageSync() {
  const { currentUser, refreshUser } = useCurrentUserContext<UserInterface>();
  const currentLocale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const ran = useRef(false);

  useEffect(() => {
    if (!currentUser || ran.current) return;
    ran.current = true;

    void (async () => {
      const fresh = await UserService.findFullUser().catch(() => undefined);
      const saved = fresh ? fresh.language : currentUser.language;

      const { save, redirectTo } = resolveLanguageSync({
        saved,
        current: currentLocale,
        supported: SUPPORTED_LANGUAGES,
      });

      if (save) {
        await UserService.patchLanguage({ id: currentUser.id, language: save });
        await refreshUser({ skipCookieUpdate: true });
        return;
      }

      if (fresh && fresh.language !== currentUser.language) void refreshUser({ skipCookieUpdate: true });

      if (redirectTo) router.replace(pathname, { locale: redirectTo });
    })();
  }, [currentUser, currentLocale, pathname, router, refreshUser]);

  return null;
}
