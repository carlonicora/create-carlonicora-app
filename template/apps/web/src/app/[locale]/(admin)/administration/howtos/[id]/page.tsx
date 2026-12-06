import { requireAdministrator } from "@/features/common/components/session/requireAdministrator";
import { generateSpecificMetadata } from "@/utils/metadata";
import { HowToContainer } from "@carlonicora/nextjs-jsonapi/components";
import { HowToProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { HowToInterface, HowToService } from "@carlonicora/nextjs-jsonapi/core";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { cache } from "react";

const getCachedHowTo = cache(async (id: string): Promise<HowToInterface | null> => {
  try {
    return await HowToService.findOne({ id });
  } catch {
    return null;
  }
});

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  const t = await getTranslations();
  const howTo = await getCachedHowTo(params.id);

  if (!howTo) return await generateSpecificMetadata({ title: t(`entities.howtos`, { count: 1 }) });

  return await generateSpecificMetadata({
    title: `[${t(`entities.howtos`, { count: 1 })}] ${howTo.name}`,
  });
}

export default async function HowToPage(props: { params: Promise<{ locale: string; id: string }> }) {
  const params = await props.params;
  await requireAdministrator(params.locale);

  const howTo = await getCachedHowTo(params.id);
  if (!howTo) notFound();

  return (
    <HowToProvider dehydratedHowTo={howTo.dehydrate()}>
      <HowToContainer />
    </HowToProvider>
  );
}
