import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useDateFnsLocale } from "@/i18n/useDateFnsLocale";
import { configureI18n } from "@carlonicora/nextjs-jsonapi";
import type { MessageKey } from "@/i18n/messages.types";
import { useLocale, useTranslations, type TranslationValues } from "next-intl";
import { getLocale } from "next-intl/server";
import { ENV } from "./instrumentation-env";

// Re-export ENV for use by non-middleware code
export { ENV };

// Configure i18n (router, translations, link component, locale)
// The library calls t with keys it builds at runtime (`${namespace}.${key}`), so it
// takes a plain string-keyed translator. Passing next-intl's generic useTranslations
// directly makes TypeScript expand every namespace × key pair and run out of memory.
function useLibraryTranslations(namespace?: string) {
  const t = useTranslations();
  return (key: string, values?: TranslationValues): string =>
    t((namespace ? `${namespace}.${key}` : key) as MessageKey, values);
}

configureI18n({
  useRouter,
  useTranslations: useLibraryTranslations,
  useLocale,
  useDateFnsLocale,
  Link,
  usePathname,
  // The library reads the server locale through this instead of importing next-intl,
  // so instrumentation (which loads the library) never reaches i18n/request.ts.
  getLocale,
});
