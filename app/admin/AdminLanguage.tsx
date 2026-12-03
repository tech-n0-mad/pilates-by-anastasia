"use client";

import type { Locale } from "@/messages";

function changeLanguage(language: Locale, current: Locale) {
  if (language === current) return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `admin_locale=${language}; Path=/admin; Max-Age=31536000; SameSite=Lax${secure}`;
  window.location.reload();
}

export function AdminLanguage({ locale, label }: { locale: Locale; label: string }) {
  return (
    <div className="languageSwitch" role="group" aria-label={label}>
      {(["en", "ru"] as const).map((language) => (
        <button
          key={language}
          type="button"
          lang={language}
          aria-label={language === "en" ? "English" : "Русский"}
          aria-pressed={language === locale}
          onClick={() => changeLanguage(language, locale)}
        >
          {language.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
