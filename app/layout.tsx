import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

const title = "Pilates by Anastasia — пилатес онлайн";
const description =
  "Бесплатные онлайн-занятия пилатесом на мате с Анастасией: группы для начинающих и продолжающих в Google Meet.";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.includes("localhost") ? "http" : "https");
  const socialImage = `${protocol}://${host}/og.png`;

  return {
    title,
    description,
    icons: {
      icon: [{ url: "/shoulder-bridge-logo.png", type: "image/png" }],
      shortcut: "/shoulder-bridge-logo.png",
    },
    openGraph: {
      title,
      description,
      type: "website",
      images: [{ url: socialImage, width: 1732, height: 909, alt: "Pilates by Anastasia" }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [socialImage],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
