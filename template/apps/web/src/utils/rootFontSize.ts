/**
 * Root font size preference.
 *
 * Everything in the UI is sized in rem (Tailwind's whole scale is), so the one
 * value that scales the entire interface is `font-size` on <html>. Nothing sets
 * it in CSS, so the browser default (16px) renders unless the user has picked
 * something here (ROOT_FONT_SIZE_DEFAULT must stay equal to that value).
 *
 * The preference is per-device and lives in localStorage: it is a display
 * comfort setting for the screen in front of you, not part of the user record,
 * and it has to be readable synchronously before the first paint (see the
 * inline bootstrap script in app/[locale]/layout.tsx) or the page renders at the
 * wrong size and visibly reflows.
 */

export const ROOT_FONT_SIZE_STORAGE_KEY = "{{name}}:rootFontSize";

export const ROOT_FONT_SIZE_MIN = 12;
export const ROOT_FONT_SIZE_MAX = 20;
export const ROOT_FONT_SIZE_STEP = 1;

/** Matches the `:root { font-size }` in globals.css: what <html> renders at with no preference set. */
export const ROOT_FONT_SIZE_DEFAULT = 16;

export function clampRootFontSize(size: number): number {
  return Math.min(ROOT_FONT_SIZE_MAX, Math.max(ROOT_FONT_SIZE_MIN, Math.round(size)));
}

export function readStoredRootFontSize(): number {
  if (typeof window === "undefined") return ROOT_FONT_SIZE_DEFAULT;

  try {
    const stored = window.localStorage.getItem(ROOT_FONT_SIZE_STORAGE_KEY);
    if (!stored) return ROOT_FONT_SIZE_DEFAULT;

    const parsed = Number.parseInt(stored, 10);
    if (Number.isNaN(parsed)) return ROOT_FONT_SIZE_DEFAULT;

    return clampRootFontSize(parsed);
  } catch {
    // Safari in private mode throws on localStorage access.
    return ROOT_FONT_SIZE_DEFAULT;
  }
}

export function storeRootFontSize(size: number): void {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(ROOT_FONT_SIZE_STORAGE_KEY, String(size));
  } catch {
    // Preference simply does not survive the reload; the UI still resizes.
  }
}

export function applyRootFontSize(size: number): void {
  if (typeof document === "undefined") return;

  document.documentElement.style.fontSize = `${size}px`;
}

/**
 * The pre-paint bootstrap, as source. Rendered into an inline <script> at the
 * top of <body> so <html> already carries the stored size before React mounts.
 * It is deliberately dependency-free and generated from the constants above so
 * the key and the bounds can never drift from the component that writes them.
 */
export function rootFontSizeBootstrapScript(): string {
  return (
    `(function(){try{` +
    `var v=parseInt(window.localStorage.getItem(${JSON.stringify(ROOT_FONT_SIZE_STORAGE_KEY)})||"",10);` +
    `if(!isNaN(v)&&v>=${ROOT_FONT_SIZE_MIN}&&v<=${ROOT_FONT_SIZE_MAX}){document.documentElement.style.fontSize=v+"px"}` +
    `}catch(e){}})()`
  );
}
