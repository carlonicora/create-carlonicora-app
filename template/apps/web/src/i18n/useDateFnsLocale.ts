"use client";

import { useDateLocale } from "@carlonicora/nextjs-jsonapi/date-locale";
import type { Locale } from "date-fns";
import { dateFnsLocaleFor } from "./dateFnsLocale";

export function useDateFnsLocale(): Locale {
  return dateFnsLocaleFor(useDateLocale().locale);
}
