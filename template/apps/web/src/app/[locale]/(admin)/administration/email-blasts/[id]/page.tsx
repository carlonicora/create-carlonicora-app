import { requireAdministrator } from "@/features/common/components/session/requireAdministrator";
import { generateSpecificMetadata } from "@/utils/metadata";
import { EmailBlastContainer } from "@carlonicora/nextjs-jsonapi/components";
import { EmailBlastInterface, EmailBlastService } from "@carlonicora/nextjs-jsonapi/core";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";

const getCachedEmailBlast = cache(async (id: string): Promise<EmailBlastInterface | null> => {
  try {
    return await EmailBlastService.findOne({ id });
  } catch {
    return null;
  }
});

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  const t = await getTranslations();
  const blast = await getCachedEmailBlast(params.id);

  if (!blast) return await generateSpecificMetadata({ title: t("emailBlasts.admin.title") });

  return await generateSpecificMetadata({
    title: `[${t("emailBlasts.admin.title")}] ${blast.subject}`,
  });
}

export default async function EmailBlastPage(props: { params: Promise<{ locale: string; id: string }> }) {
  const params = await props.params;
  await requireAdministrator(params.locale);

  const blast = await getCachedEmailBlast(params.id);
  if (!blast) notFound();

  return <EmailBlastContainer blastId={params.id} />;
}
