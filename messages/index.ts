import { en } from "./en";
import { ru } from "./ru";

export type Locale = "en" | "ru";
export const messages = { en, ru };

export function sitePath(locale: Locale, path: "/" | "/privacy" | "/booking/cancel" = "/"): string {
  return locale === "en" ? path : path === "/" ? "/ru" : `/ru${path}`;
}

export const dateLocale = { en: "en-GB", ru: "ru-RU" } satisfies Record<Locale, string>;
