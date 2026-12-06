import { requireAdministrator } from "@/features/common/components/session/requireAdministrator";
import { generateSpecificMetadata } from "@/utils/metadata";
// Client subpath, NOT /core: the container is a client component (see the
// ai-connections route for the trap a directive-less barrel causes).
import { SkillsAdminContainer } from "@carlonicora/nextjs-jsonapi/components";
import { AdministrationProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return await generateSpecificMetadata({ title: t("entities.skills", { count: 2 }) });
}

/**
 * Administrative editor for the global skills every account gets.
 *
 * requireAdministrator() at the top of the page sends anyone without the
 * Administrator role to notFound(), and a logged-out visitor to login.
 *
 * `AdministrationProvider` stays: the header breadcrumb and title bar read
 * `useSharedContext()` from far up the tree (see AdministrationContext.tsx).
 */
export default async function AdministrationSkillsPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  await requireAdministrator(locale);
  const t = await getTranslations();

  return (
    <AdministrationProvider section={t("entities.skills", { count: 2 })}>
      <SkillsAdminContainer />
    </AdministrationProvider>
  );
}
