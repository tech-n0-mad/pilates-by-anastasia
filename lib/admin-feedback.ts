export type AdminFeedbackTone = "success" | "error";

export function actionMessage(action?: string): string | null {
  if (action === "class_cancelled") {
    return "Занятие отменено, участники получили уведомления.";
  }
  if (action === "class_already_cancelled") return "Занятие уже было отменено.";
  if (action === "attendance_updated") return "Посещаемость сохранена.";
  if (action === "attendance_too_early") {
    return "Посещаемость можно отметить после завершения занятия.";
  }
  if (action === "cancelled") {
    return "Запись отменена. Уведомления участнику и администратору отправлены.";
  }
  if (action === "already_cancelled") return "Эта запись уже была отменена.";
  if (action === "retried") return "Повторная отправка выполнена.";
  if (action === "reminder_queued") return "Напоминание отправлено участнику.";
  if (action === "reminder_unavailable") return "Напоминание нельзя отправить для этой записи.";
  if (action === "calendar_synced") return "Google Calendar синхронизирован.";
  if (action === "calendar_pending") {
    return "События созданы. Google Meet ещё готовится для части занятий — повторите синхронизацию чуть позже.";
  }
  if (action === "calendar_error") {
    return "Часть событий не синхронизировалась. Ошибки показаны в настройках Calendar.";
  }
  if (action === "calendar_not_configured") {
    return "Google Calendar ещё не настроен полностью.";
  }
  if (action === "telegram_connected") return "Telegram webhook подключён.";
  if (action === "telegram_error") return "Не удалось подключить Telegram webhook. Проверьте настройки в этом разделе.";
  return null;
}

export function actionTone(action?: string): AdminFeedbackTone {
  return action === "calendar_error" || action === "calendar_not_configured" || action === "telegram_error"
    ? "error"
    : "success";
}
