import { ENV } from "@/config/middleware-env";

/**
 * Whether cookies for an app served at `appUrl` should carry the Secure flag.
 *
 * Browsers drop Secure cookies set over plain http on a non-localhost host, so
 * the flag follows the scheme the app is served on, not NODE_ENV: a production
 * build served at http://{{name}}.test (local `next start`, E2E builds) must
 * still keep its session cookies.
 */
export function isSecureCookieUrl(appUrl: string): boolean {
  try {
    return new URL(appUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * The Secure flag for every auth cookie the app sets. Derived from the public
 * app URL (NEXT_PUBLIC_ADDRESS); when that is unset, falls back to NODE_ENV.
 */
export const SECURE_COOKIES: boolean = ENV.APP_URL ? isSecureCookieUrl(ENV.APP_URL) : ENV.IS_PRODUCTION;
