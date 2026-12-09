import type { Metadata } from "next";
import { headers } from "next/headers";
import { messages, sitePath, type Locale } from "@/messages";
import "./globals.css";

export const siteIcons = {
  icon: [{ url: "/shoulder-bridge-logo.png", type: "image/png" }],
  shortcut: "/shoulder-bridge-logo.png",
};

const socialImages = {
  en: { path: "/og-en.png", width: 1731, height: 909, alt: "Pilates by Anastasia — Online Pilates in Krakow" },
  ru: { path: "/og.png", width: 1731, height: 909, alt: "Pilates by Anastasia — пилатес онлайн в Кракове" },
} satisfies Record<Locale, { path: string; width: number; height: number; alt: string }>;

export async function publicMetadata(locale: Locale, path: "/" | "/privacy"): Promise<Metadata> {
  const request = await headers();
  const host = request.get("x-forwarded-host") ?? request.get("host") ?? "localhost:3000";
  const protocol = request.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  const origin = `${protocol}://${host}`;
  const dictionary = messages[locale];
  const { title, description } = path === "/" ? dictionary.metadata : {
    title: dictionary.privacy.metadataTitle,
    description: dictionary.privacy.description,
  };
  const canonical = `${origin}${sitePath(locale, path)}`;
  const english = `${origin}${sitePath("en", path)}`;
  const russian = `${origin}${sitePath("ru", path)}`;
  const { path: imagePath, ...imageMetadata } = socialImages[locale];
  const socialImage = `${origin}${imagePath}`;

  return {
    title,
    description,
    alternates: { canonical, languages: { en: english, ru: russian, "x-default": english } },
    openGraph: {
      title, description, type: "website", url: canonical,
      locale: locale === "en" ? "en_GB" : "ru_RU",
      images: [{ url: socialImage, ...imageMetadata }],
    },
    twitter: { card: "summary_large_image", title, description, images: [socialImage] },
  };
}

export default function SiteLayout({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  return <html lang={locale}><body>{children}</body></html>;
}
