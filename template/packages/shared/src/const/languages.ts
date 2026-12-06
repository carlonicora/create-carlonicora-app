/** The locales the app serves. Keep in step with apps/web/src/i18n/routing.ts. */
export const SUPPORTED_LANGUAGES = ["en"] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** The language the web serves without a prefix (next-intl `localePrefix: "as-needed"`): `/x`, never `/en/x`. */
export const DEFAULT_LANGUAGE: SupportedLanguage = "en";
