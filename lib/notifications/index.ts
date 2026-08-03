import type { RuntimeEnv } from "@/lib/runtime-env";
import { GmailNotificationProvider } from "./gmail";
import { ResendNotificationProvider } from "./resend";
import type { NotificationProvider } from "./types";

export function createNotificationProvider(env: RuntimeEnv): NotificationProvider {
  return env.NOTIFICATION_PROVIDER === "resend"
    ? new ResendNotificationProvider(env)
    : new GmailNotificationProvider(env);
}

export type { BookingNotification, NotificationProvider, NotificationTemplate } from "./types";
