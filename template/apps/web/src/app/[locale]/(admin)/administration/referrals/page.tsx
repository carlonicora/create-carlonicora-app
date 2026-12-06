import { requireAdministrator } from "@/features/common/components/session/requireAdministrator";
import { generateSpecificMetadata } from "@/utils/metadata";
import { ReferralsAdminContainer } from "@carlonicora/nextjs-jsonapi/components";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return await generateSpecificMetadata({ title: t("referral.admin.title") });
}

/**
 * The container owns the providers and the page shell: a Server Component
 * cannot pass a module to a client component (the registry entry carries an
 * icon component and methods).
 */
export default async function ReferralsAdminPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  await requireAdministrator(locale);

  return <ReferralsAdminContainer />;
}
