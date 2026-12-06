import { ServerJsonApiGet } from "@carlonicora/nextjs-jsonapi/server";
import { Modules } from "@carlonicora/nextjs-jsonapi/core";
import type { HowToInterface } from "@carlonicora/nextjs-jsonapi/core";
import { getLocale } from "next-intl/server";

// `cache: "help"` is not a cacheLife profile name → cachedServerGet ("use cache", token-free) tags it "help" with cacheLife("max").
//
// A FUNCTION, not a module-scope constant. `next build` collects route config by
// importing route handlers in worker processes that never run instrumentation.ts,
// so nothing has called setBootstrapper there; reading Modules.HowTo while this
// module evaluates throws "Module HowTo not registered" and fails the build.
// Resolving the module at call time keeps the read on the request path, where
// instrumentation has run.
const publicHowToKey = () => ({ ...Modules.HowTo, cache: "help" });

// `language` is for callers with no request locale: a route handler, where
// getLocale() throws. Pages leave it out and read the locale.
export async function fetchPublicHowTos(
  params: { howToType?: string; language?: string } = {},
): Promise<HowToInterface[]> {
  const language = params.language ?? (await getLocale()) ?? "en";
  const endpoint = params.howToType ? `public/howtos?type=${params.howToType}` : `public/howtos`;
  const res = await ServerJsonApiGet({ classKey: publicHowToKey(), endpoint, language });
  if (!res.ok || !res.data) return [];
  return (Array.isArray(res.data) ? res.data : [res.data]) as HowToInterface[];
}

export async function fetchPublicHowTo(params: {
  howToType: string;
  slug: string;
  language?: string;
}): Promise<HowToInterface | null> {
  const language = params.language ?? (await getLocale()) ?? "en";
  const res = await ServerJsonApiGet({
    classKey: publicHowToKey(),
    endpoint: `public/howtos/${params.howToType}/${params.slug}`,
    language,
  });
  if (!res.ok || !res.data) return null;
  return (Array.isArray(res.data) ? res.data[0] : res.data) as HowToInterface;
}

export async function fetchRelatedHowTos(params: { howToType: string; slug: string }): Promise<HowToInterface[]> {
  const language = (await getLocale()) ?? "en";
  const res = await ServerJsonApiGet({
    classKey: publicHowToKey(),
    endpoint: `public/howtos/${params.howToType}/${params.slug}/related`,
    language,
  });
  if (!res.ok || !res.data) return [];
  return (Array.isArray(res.data) ? res.data : [res.data]) as HowToInterface[];
}
