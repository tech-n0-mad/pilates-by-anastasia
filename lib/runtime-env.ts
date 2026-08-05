import { env } from "cloudflare:workers";

export interface RuntimeEnv {
  ASSETS?: Fetcher;
  DB: D1Database;
  IMAGES?: unknown;
  APP_BASE_URL?: string;
  MEET_TUESDAY_URL?: string;
  MEET_SATURDAY_URL?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_CHANNEL_URL?: string;
  ADMIN_EMAIL?: string;
  ADMIN_TELEGRAM_CHAT_ID?: string;
  NOTIFICATION_PROVIDER?: "gmail" | "resend";
  NOTIFICATION_FROM_NAME?: string;
  NOTIFICATION_FROM_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REFRESH_TOKEN?: string;
  GOOGLE_CALENDAR_ID?: string;
  CALENDAR_ENABLED?: string;
  RESEND_API_KEY?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  CRON_SECRET?: string;
  CANCEL_TOKEN_SECRET?: string;
  RATE_LIMIT_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

export function isTurnstileConfigured(runtimeEnv: RuntimeEnv): boolean {
  return Boolean(
    runtimeEnv.TURNSTILE_SITE_KEY?.trim() && runtimeEnv.TURNSTILE_SECRET_KEY?.trim(),
  );
}

export function isCalendarEnabled(runtimeEnv: RuntimeEnv): boolean {
  return runtimeEnv.CALENDAR_ENABLED?.trim().toLocaleLowerCase("en-US") === "true";
}

export function isCalendarConfigured(runtimeEnv: RuntimeEnv): boolean {
  return Boolean(
    runtimeEnv.GOOGLE_CLIENT_ID?.trim() &&
      runtimeEnv.GOOGLE_CLIENT_SECRET?.trim() &&
      runtimeEnv.GOOGLE_REFRESH_TOKEN?.trim() &&
      runtimeEnv.GOOGLE_CALENDAR_ID?.trim(),
  );
}

export function getRuntimeEnv(): RuntimeEnv {
  return env as RuntimeEnv;
}

export function requireDb(runtimeEnv = getRuntimeEnv()): D1Database {
  if (!runtimeEnv.DB) {
    throw new Error("Database binding DB is unavailable");
  }
  return runtimeEnv.DB;
}
