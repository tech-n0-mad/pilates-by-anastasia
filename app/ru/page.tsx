import Home from "../Home";
import { publicMetadata } from "../SiteLayout";

export const generateMetadata = () => publicMetadata("ru", "/");

export default function RussianHome() {
  return <Home locale="ru" />;
}
