import type { Locale } from "@/messages";

export type AdminFeedbackTone = "success" | "error";

const en = {
  class_cancelled: "Class cancelled. Participant notifications were queued.",
  class_already_cancelled: "This class was already cancelled.",
  attendance_updated: "Attendance saved.",
  attendance_too_early: "Attendance can be marked after the class ends.",
  cancelled: "Booking cancelled. Notifications were queued.",
  already_cancelled: "This booking was already cancelled.",
  cancellation_closed: "Cancellation is closed because the class has started.",
  retried: "Delivery retry completed.",
  reminder_queued: "Reminder queued for the participant.",
  reminder_unavailable: "A reminder cannot be sent for this booking.",
  calendar_synced: "Google Calendar synced.",
  calendar_pending: "Events were created. Some Google Meet links are still being generated. Try syncing again shortly.",
  calendar_error: "Some events could not sync. Check Calendar settings for details.",
  calendar_not_configured: "Google Calendar setup is incomplete.",
  telegram_connected: "Telegram webhook connected.",
  telegram_error: "Could not connect the Telegram webhook. Check the settings in this section.",
};

const ru: typeof en = {
  class_cancelled: "Занятие отменено. Уведомления участникам поставлены в очередь.",
  class_already_cancelled: "Занятие уже было отменено.",
  attendance_updated: "Посещаемость сохранена.",
  attendance_too_early: "Посещаемость можно отметить после завершения занятия.",
  cancelled: "Запись отменена. Уведомления поставлены в очередь.",
  already_cancelled: "Эта запись уже была отменена.",
  cancellation_closed: "Занятие уже началось. Отмена записи закрыта.",
  retried: "Повторная отправка выполнена.",
  reminder_queued: "Напоминание участнику поставлено в очередь.",
  reminder_unavailable: "Напоминание нельзя отправить для этой записи.",
  calendar_synced: "Google Calendar синхронизирован.",
  calendar_pending: "События созданы. Google Meet ещё готовится для части занятий — повторите синхронизацию чуть позже.",
  calendar_error: "Часть событий не синхронизировалась. Ошибки показаны в настройках Calendar.",
  calendar_not_configured: "Google Calendar ещё не настроен полностью.",
  telegram_connected: "Telegram webhook подключён.",
  telegram_error: "Не удалось подключить Telegram webhook. Проверьте настройки в этом разделе.",
};

export function actionMessage(locale: Locale, action?: string): string | null {
  const copy = locale === "ru" ? ru : en;
  return action && Object.hasOwn(copy, action) ? copy[action as keyof typeof copy] : null;
}

export function actionTone(action?: string): AdminFeedbackTone {
  return action && ["calendar_error", "calendar_not_configured", "telegram_error", "attendance_too_early", "reminder_unavailable", "cancellation_closed"].includes(action)
    ? "error"
    : "success";
}
