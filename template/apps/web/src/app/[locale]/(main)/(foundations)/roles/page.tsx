// Import env first to ensure bootstrap() runs before any Modules access
import { generateSpecificMetadata } from "@/utils/metadata";
import { PageContainer, RolesList } from "@carlonicora/nextjs-jsonapi/components";
import { RoleProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return await generateSpecificMetadata({ title: t("entities.roles", { count: 2 }) });
}

export default async function RolesListPage() {
  return (
    <RoleProvider>
      <PageContainer>
        <RolesList />
      </PageContainer>
    </RoleProvider>
  );
}
