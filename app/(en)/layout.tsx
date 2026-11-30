import SiteLayout, { siteIcons } from "../SiteLayout";

export const metadata = { icons: siteIcons };

export default function EnglishLayout({ children }: { children: React.ReactNode }) {
  return <SiteLayout locale="en">{children}</SiteLayout>;
}
