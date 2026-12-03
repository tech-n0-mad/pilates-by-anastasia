import SiteLayout, { siteIcons } from "../SiteLayout";
import { getAdminLocale } from "@/lib/admin-locale";
import { adminMessages } from "@/messages/admin";

export async function generateMetadata() {
  const locale = await getAdminLocale();
  return { title: adminMessages[locale].adminTitle, icons: siteIcons };
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout locale={await getAdminLocale()}>{children}</SiteLayout>;
}
