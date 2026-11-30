import PrivacyPage from "../../PrivacyPage";
import { publicMetadata } from "../../SiteLayout";

export const generateMetadata = () => publicMetadata("ru", "/privacy");

export default function RussianPrivacy() {
  return <PrivacyPage locale="ru" />;
}
