// Import env first to ensure bootstrap() runs before any Modules access
import { generateSpecificMetadata } from "@/utils/metadata";
import { AccountDeletionKeepContainer } from "@carlonicora/nextjs-jsonapi/components";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return await generateSpecificMetadata({
    title: t("features.accountDeletion.keep.title"),
    path: "/account/keep",
  });
}

type KeepSearchParams = Promise<{ token?: string | string[] }>;

// The token is read at request time inside its own boundary, so the page shell
// stays static. The container calls the keep endpoint on mount (client side).
async function KeepAccount({ searchParams }: { searchParams: KeepSearchParams }) {
  const { token } = await searchParams;
  return <AccountDeletionKeepContainer token={typeof token === "string" ? token : undefined} />;
}

export default function AccountKeepPage(props: { searchParams: KeepSearchParams }) {
  return (
    <Suspense fallback={null}>
      <KeepAccount searchParams={props.searchParams} />
    </Suspense>
  );
}
