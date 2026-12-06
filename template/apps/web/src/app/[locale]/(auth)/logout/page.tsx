// Import env first to ensure bootstrap() runs before any Modules access
import { generateSpecificMetadata } from "@/utils/metadata";
import { Logout } from "@carlonicora/nextjs-jsonapi/components";
import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return await generateSpecificMetadata({ title: t("auth.buttons.logout"), path: "/logout" });
}

/** A path inside this app only ("/x", never "//host" or a full URL): anything else is dropped. */
function localPath(value: string | string[] | undefined): string | undefined {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return undefined;
  }
  return value;
}

export default async function LogoutPage(props: { searchParams: Promise<{ callbackUrl?: string | string[] }> }) {
  // `?callbackUrl=/path`: where to go once logged out (e.g. back to a page the user
  // opened with another account; the proxy then asks for the login and returns there).
  const { callbackUrl } = await props.searchParams;
  return <Logout redirectTo={localPath(callbackUrl)} />;
}
