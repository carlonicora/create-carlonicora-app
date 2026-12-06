import { SUPPORTED_LANGUAGES } from "@{{name}}/shared";
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: [...SUPPORTED_LANGUAGES],
  defaultLocale: "en",
  localePrefix: "as-needed",
});
