import { SessionFallback } from "@/features/common/components/session/SessionFallback";
import { ReferralCodeCapture } from "@carlonicora/nextjs-jsonapi/components";
import { CurrentUserProvider, DateLocaleProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { Suspense } from "react";

export default async function MainLayout(props: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { children } = props;

  // CurrentUserProvider reads usePathname, which suspends on the [code] routes
  // while they prerender: the boundary keeps that out of the shell above it.
  // The referral capture reads useSearchParams, which always suspends; it renders
  // nothing, so its own boundary falls back to null.
  return (
    <DateLocaleProvider mode="public">
      <Suspense fallback={<SessionFallback />}>
        <CurrentUserProvider>
          <Suspense fallback={null}>
            <ReferralCodeCapture />
          </Suspense>
          {/* min-h-svh, not h-svh: the page can grow (and scroll) when a phone
              keyboard shrinks the viewport instead of cutting the form off.
              Phone side padding keeps the card's border off the screen edge. */}
          <div data-wrapper className="flex min-h-svh w-full items-center justify-center max-md:px-4 max-md:py-6">
            {children}
          </div>
        </CurrentUserProvider>
      </Suspense>
    </DateLocaleProvider>
  );
}
