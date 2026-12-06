// Import env first to ensure bootstrap() runs before any Modules access
import { generateSpecificMetadata } from "@/utils/metadata";
import { NotificationsListContainer } from "@carlonicora/nextjs-jsonapi/components";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();

  return await generateSpecificMetadata({ title: t("entities.notifications", { count: 2 }) });
}

/**
 * NotificationsListContainer brings its own RoundPageContainer shell, so this
 * route must NOT wrap it in PageContainer — two shells render two headers.
 */
export default async function NotificationListPage() {
  return <NotificationsListContainer />;
}
