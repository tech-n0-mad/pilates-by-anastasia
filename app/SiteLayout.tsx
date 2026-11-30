import type { Metadata } from "next";
import { headers } from "next/headers";
import { messages, sitePath, type Locale } from "@/messages";
import "./globals.css";

export const siteIcons = {
  icon: [{ url: "/shoulder-bridge-logo.png", type: "image/png" }],
  shortcut: "/shoulder-bridge-logo.png",
};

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
  const socialImage = `${origin}/og.png`;

  return {
    title,
    description,
    alternates: { canonical, languages: { en: english, ru: russian, "x-default": english } },
    openGraph: {
      title, description, type: "website", url: canonical,
      locale: locale === "en" ? "en_GB" : "ru_RU",
      images: [{ url: socialImage, width: 1732, height: 909, alt: "Pilates by Anastasia" }],
    },
    twitter: { card: "summary_large_image", title, description, images: [socialImage] },
  };
}

export default function SiteLayout({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  return <html lang={locale}><body>{children}</body></html>;
}
