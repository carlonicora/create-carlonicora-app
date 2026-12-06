/**
 * Decides what LanguageSync does once the current user is loaded.
 *
 * - No saved language (or one the app no longer supports): save the locale
 *   next-intl resolved for this visit (URL, cookie, browser).
 * - Saved language differs from the current locale: move to the saved locale.
 *   The saved language wins on every device; only the menu switch changes it.
 * - Saved language matches: nothing to do.
 */
export function resolveLanguageSync(params: {
  saved?: string;
  current: string;
  supported: readonly string[];
}): { save?: string; redirectTo?: string } {
  const { saved, current, supported } = params;

  if (!saved || !supported.includes(saved)) {
    return { save: supported.includes(current) ? current : supported[0] };
  }

  if (saved !== current) return { redirectTo: saved };

  return {};
}
