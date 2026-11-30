import SiteLayout, { siteIcons } from "../SiteLayout";

export const metadata = { icons: siteIcons };

export default function RussianLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout locale="ru">{children}</SiteLayout>;
}
