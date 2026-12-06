"use client";

import { applyRootFontSize, readStoredRootFontSize } from "@/utils/rootFontSize";
import { useLocale } from "next-intl";
import { useLayoutEffect } from "react";

/**
 * Re-applies the stored root font size after a language switch.
 *
 * The pre-paint bootstrap script (rootFontSizeBootstrapScript) runs only while
 * the browser parses server HTML. Switching language is a client navigation to
 * another [locale] root layout: React renders a fresh <html> without the inline
 * font-size, and the script does not run again, so the page fell back to 16px
 * while the Text Size stepper still read the stored value.
 *
 * useLayoutEffect, keyed on the locale, writes the size back before the browser
 * paints the new language. Renders nothing.
 */
export default function RootFontSizeSync(): null {
  const locale = useLocale();

  useLayoutEffect(() => {
    applyRootFontSize(readStoredRootFontSize());
  }, [locale]);

  return null;
}
