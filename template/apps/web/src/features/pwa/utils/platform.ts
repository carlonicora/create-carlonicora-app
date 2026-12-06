/**
 * Pure platform predicates, kept free of `window` so they are unit-testable.
 * usePWA reads the real browser values and passes them in.
 */

/**
 * Modern iPadOS reports a desktop Mac user agent, so UA sniffing alone misses
 * every iPad. Touch points disambiguate: a desktop Mac reports 0.
 */
export function isIOSDevice(params: { userAgent: string; maxTouchPoints: number; platform: string }): boolean {
  const { userAgent, maxTouchPoints, platform } = params;
  if (/iPad|iPhone|iPod/.test(userAgent)) return true;
  return /Mac/.test(platform) && maxTouchPoints > 1;
}

/**
 * Chrome and friends expose standalone via the display-mode media query; iOS
 * Safari only sets the non-standard navigator.standalone.
 */
export function isStandaloneDisplay(params: {
  matchesStandaloneQuery: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return params.matchesStandaloneQuery || params.navigatorStandalone === true;
}
