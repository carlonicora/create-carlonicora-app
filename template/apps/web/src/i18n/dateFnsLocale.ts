import type { Locale } from "date-fns";
import { enAU, enCA, enGB, enIE, enIN, enNZ, enUS, enZA } from "date-fns/locale";

// Pure on purpose (no hook import), so its spec runs on its own.
// Adding an app language means adding its regional and base entries here.
const REGIONAL_LOCALES: Record<string, Locale> = {
  "en-AU": enAU,
  "en-CA": enCA,
  "en-GB": enGB,
  "en-IE": enIE,
  "en-IN": enIN,
  "en-NZ": enNZ,
  "en-US": enUS,
  "en-ZA": enZA,
};

const BASE_LOCALES: Record<string, Locale> = {
  en: enUS,
};

/** The date-fns locale of a resolved date locale: the exact region, else its base language, else enUS. */
export function dateFnsLocaleFor(locale: string): Locale {
  return REGIONAL_LOCALES[locale] ?? BASE_LOCALES[locale.split("-")[0]] ?? enUS;
}
