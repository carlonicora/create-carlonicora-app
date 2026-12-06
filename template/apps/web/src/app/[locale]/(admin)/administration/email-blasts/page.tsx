import { requireAdministrator } from "@/features/common/components/session/requireAdministrator";
import { generateSpecificMetadata } from "@/utils/metadata";
import { EmailBlastsListContainer } from "@carlonicora/nextjs-jsonapi/components";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return await generateSpecificMetadata({ title: t("emailBlasts.admin.title") });
}

/**
 * The container owns the providers and the page shell. It has to: a Server
 * Component cannot pass `Modules.EmailBlast` to a client component — the
 * registry entry carries an icon component and methods.
 */
export default async function EmailBlastsListPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  await requireAdministrator(locale);

  return <EmailBlastsListContainer />;
}
