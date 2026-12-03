import { cookies } from "next/headers";
import { dateLocale, type Locale } from "@/messages";

export async function getAdminLocale(): Promise<Locale> {
  return (await cookies()).get("admin_locale")?.value === "ru" ? "ru" : "en";
}

export function formatAdminTimestamp(value: number, locale: Locale): string {
  return new Intl.DateTimeFormat(dateLocale[locale], {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Warsaw",
  }).format(value);
}
