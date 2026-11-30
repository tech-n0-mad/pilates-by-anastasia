import PrivacyPage from "../../PrivacyPage";
import { publicMetadata } from "../../SiteLayout";

export const generateMetadata = () => publicMetadata("en", "/privacy");

export default function EnglishPrivacy() {
  return <PrivacyPage locale="en" />;
}
