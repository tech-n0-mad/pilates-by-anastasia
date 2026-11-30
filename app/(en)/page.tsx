import Home from "../Home";
import { publicMetadata } from "../SiteLayout";

export const generateMetadata = () => publicMetadata("en", "/");

export default function EnglishHome() {
  return <Home locale="en" />;
}
