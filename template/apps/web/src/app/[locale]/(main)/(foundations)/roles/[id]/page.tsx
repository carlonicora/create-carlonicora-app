// Import env first to ensure bootstrap() runs before any Modules access
import { generateSpecificMetadata } from "@/utils/metadata";
import { PageContainer, RoleContainer } from "@carlonicora/nextjs-jsonapi/components";
import { RoleProvider } from "@carlonicora/nextjs-jsonapi/contexts";
import { Action, Modules, RoleInterface } from "@carlonicora/nextjs-jsonapi/core";
import { ServerRoleService, ServerSession } from "@carlonicora/nextjs-jsonapi/server";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cache } from "react";

const getCachedRole = cache(async (id: string) => ServerRoleService.findById({ roleId: id }));

export async function generateMetadata(props: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const params = await props.params;
  const t = await getTranslations();

  const role: RoleInterface = await getCachedRole(params.id);

  return await generateSpecificMetadata({
    title: `[${t("entities.roles", { count: 1 })}] ${role.name}`,
  });
}

export default async function RolePage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const role: RoleInterface = await getCachedRole(params.id);

  await ServerSession.checkPermission({ module: Modules.Role, action: Action.Read, data: role });

  return (
    <RoleProvider dehydratedRole={role.dehydrate()}>
      <PageContainer>
        <RoleContainer />
      </PageContainer>
    </RoleProvider>
  );
}
