import SiteLayout, { siteIcons } from "../SiteLayout";
import { messages } from "@/messages";

export const metadata = { ...messages.ru.metadata, icons: siteIcons };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout locale="ru">{children}</SiteLayout>;
}
