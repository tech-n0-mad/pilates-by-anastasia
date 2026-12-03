import type { Locale } from "@/messages";

const en = {
  calendarDisabled: "Calendar sync is disabled in site settings.",
  calendarResult: "Synced: {0}. Pending: {1}. Errors: {2}.",
  remindersResult: "Reminders queued: {0}. Sent: {1}.",
  retentionResult: "Expired technical records deleted: {0}.",
  calendarManuallyDeleted: "The event was deleted directly in Google Calendar.",
  calendarNotConfigured: "Google Calendar setup is incomplete.",
  calendarClassNotFound: "Class not found.",
  calendarUnknown: "Unknown Calendar error.",
  calendarMissingId: "Google Calendar returned an event without an ID.",
  calendarCreateFailed: "Google Calendar could not create the event (HTTP {0}).",
  calendarUpdateFailed: "Google Calendar could not update the event (HTTP {0}).",
  calendarReadFailed: "Google Calendar could not read the event (HTTP {0}).",
  calendarDeleteFailed: "Google Calendar could not delete the event (HTTP {0}).",
  telegramWebhookUnavailable: "Telegram did not return webhook status.",
  telegramUnreachable: "Could not reach Telegram.",
  deliveryInterrupted: "Delivery interrupted. A retry is queued.",
  deliveryUnknown: "Unknown delivery error.",
  jobUnknown: "Unknown job error.",
  telegramTemplateUnknown: "Unknown Telegram notification template.",
  missingSetting: "Required setting is missing: {0}.",
  telegramDeliveryFailed: "Telegram delivery failed (HTTP {0}).",
  gmailDeliveryFailed: "Gmail delivery failed (HTTP {0}).",
  resendDeliveryFailed: "Resend delivery failed (HTTP {0}).",
  googleOAuthFailed: "Google OAuth authorization failed.",
};

const ru: typeof en = {
  calendarDisabled: "Синхронизация Calendar отключена в настройках сайта.",
  calendarResult: "Синхронизировано: {0}. Ожидает: {1}. Ошибок: {2}.",
  remindersResult: "Напоминаний в очереди: {0}. Отправлено: {1}.",
  retentionResult: "Удалено устаревших технических записей: {0}.",
  calendarManuallyDeleted: "Событие удалено непосредственно в Google Calendar.",
  calendarNotConfigured: "Google Calendar ещё не настроен.",
  calendarClassNotFound: "Занятие не найдено.",
  calendarUnknown: "Неизвестная ошибка Calendar.",
  calendarMissingId: "Google Calendar вернул событие без идентификатора.",
  calendarCreateFailed: "Не удалось создать событие в Google Calendar (HTTP {0}).",
  calendarUpdateFailed: "Не удалось обновить событие в Google Calendar (HTTP {0}).",
  calendarReadFailed: "Не удалось прочитать событие в Google Calendar (HTTP {0}).",
  calendarDeleteFailed: "Не удалось удалить событие в Google Calendar (HTTP {0}).",
  telegramWebhookUnavailable: "Telegram не вернул состояние webhook.",
  telegramUnreachable: "Не удалось связаться с Telegram.",
  deliveryInterrupted: "Отправка прервана, запланирована повторная попытка.",
  deliveryUnknown: "Неизвестная ошибка доставки.",
  jobUnknown: "Неизвестная ошибка фоновой задачи.",
  telegramTemplateUnknown: "Неизвестный шаблон уведомления Telegram.",
  missingSetting: "Не задана обязательная настройка: {0}.",
  telegramDeliveryFailed: "Ошибка доставки Telegram (HTTP {0}).",
  gmailDeliveryFailed: "Ошибка доставки Gmail (HTTP {0}).",
  resendDeliveryFailed: "Ошибка доставки Resend (HTTP {0}).",
  googleOAuthFailed: "Не удалось авторизоваться через Google OAuth.",
};

export type AdminDiagnosticCode = keyof typeof en;

const prefix = "pba:admin:v1:";

export function adminDiagnostic(
  code: AdminDiagnosticCode,
  args: (number | string)[] = [],
  detail = "",
): string {
  return prefix + JSON.stringify({ code, args, detail });
}

export class AdminDiagnosticError extends Error {
  constructor(readonly diagnostic: string) {
    super(formatAdminDiagnostic(diagnostic, "en"));
  }
}

export function storedAdminError(error: unknown, fallback: AdminDiagnosticCode): string {
  if (error instanceof AdminDiagnosticError) return error.diagnostic;
  return error instanceof Error ? error.message.slice(0, 500) : adminDiagnostic(fallback);
}

export function formatAdminDiagnostic(value: string, locale: Locale): string {
  if (!value.startsWith(prefix)) return value;
  try {
    const { code, args, detail } = JSON.parse(value.slice(prefix.length));
    const copy = locale === "ru" ? ru : en;
    if (typeof code !== "string" || !Object.hasOwn(copy, code) || !Array.isArray(args) || typeof detail !== "string") {
      return value;
    }
    const message = copy[code as AdminDiagnosticCode].replace(/\{(\d+)\}/g, (_, index) => String(args[Number(index)] ?? ""));
    return detail ? `${message} ${detail}` : message;
  } catch {
    return value;
  }
}
