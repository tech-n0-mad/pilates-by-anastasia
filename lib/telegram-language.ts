import { messages, type Locale } from "@/messages";
import { requireDb, type RuntimeEnv } from "@/lib/runtime-env";
import { CLASS_SCHEDULE, formatTelegramDate, WARSAW_TIMEZONE, type ClassType } from "@/lib/schedule";

const en = {
  bookings: "My Bookings",
  channel: "Telegram channel",
  website: "Website",
  choose: "Choose a class",
  meet: "Open Google Meet",
  calendar: "Add to calendar",
  cancel: "Cancel booking",
  yesCancel: "Yes, cancel",
  keep: "Keep booking",
  schedule: "Choose an upcoming online class. Times are in Europe/Warsaw.",
  noSlots: "There are no more available classes this month. Please check the schedule on the website.",
  about: "About the classes",
  aboutIntro: "Online mat Pilates on Google Meet.",
  aboutDetails: "Each class lasts 60 minutes and all you need is a mat. You will receive a Google Meet link after booking.",
  noBookings: "You have no active bookings yet.",
  upcoming: "Your upcoming bookings:",
  another: "Would you like to choose another class?",
  help: "Help",
  guidance: "To book, use the buttons in the messages or Menu next to the message field.",
  chatId: "Your Telegram chat ID:",
  showing: "Showing your bookings",
  page: "Choose a class or go to another page",
  unavailable: "This class is unavailable",
  participant: "Participant",
  duplicate: "You already have a booking",
  confirmed: "Booking confirmed",
  bookingFailed: "Could not book the class",
  invalidName: "Your name must be at least two characters long.",
  kept: "Booking kept",
  stillActive: "Your booking is still active.",
  cancelled: "Booking cancelled",
  alreadyCancelled: "This booking was already cancelled",
  cancelFailed: "Could not cancel the booking",
  cancellationClosed: "Self-service cancellation closes one hour before class.",
  notFound: "Booking not found",
  confirmCancel: "Confirm cancellation",
  cancelQuestion: "Cancel your booking for",
  language: "Language",
  chooseLanguage: "Choose your language.",
  languageSaved: "Language updated.",
  english: "English",
  russian: "Russian",
  classCancelled: "Class cancelled.",
  cancellationNote: "Note:",
  seeYou: "We hope to see you another time.",
  reminder: "Class reminder",
  meetLater: "The instructor will send the Google Meet link separately.",
  prepareMat: "Have your mat ready and join 5 minutes before class.",
  joinEarly: "Join 5 minutes before class.",
};

const ru: typeof en = {
  bookings: "Мои записи",
  channel: "Telegram-канал",
  website: "Сайт",
  choose: "Выбрать занятие",
  meet: "Открыть Google Meet",
  calendar: "Добавить в календарь",
  cancel: "Отменить запись",
  yesCancel: "Да, отменить",
  keep: "Оставить запись",
  schedule: "Выберите ближайшее онлайн-занятие. Время указано по Кракову (Europe/Warsaw).",
  noSlots: "В этом месяце больше нет доступных занятий. Пожалуйста, проверьте расписание на сайте.",
  about: "О занятиях",
  aboutIntro: "Онлайн-пилатес на мате в Google Meet.",
  aboutDetails: "Занятие длится 60 минут, понадобится только коврик. Ссылку на Google Meet вы получите после записи.",
  noBookings: "У вас пока нет активных записей.",
  upcoming: "Ваши ближайшие записи:",
  another: "Хотите выбрать ещё одно занятие?",
  help: "Помощь",
  guidance: "Для записи используйте кнопки в сообщениях или Menu рядом со строкой ввода.",
  chatId: "Ваш Telegram chat ID:",
  showing: "Показываю записи",
  page: "Выберите занятие или перейдите к другой странице",
  unavailable: "Это занятие недоступно",
  participant: "Участник",
  duplicate: "Вы уже записаны",
  confirmed: "Запись подтверждена",
  bookingFailed: "Не удалось записаться",
  invalidName: "Имя должно содержать хотя бы два символа.",
  kept: "Запись сохранена",
  stillActive: "Хорошо, ваша запись остаётся активной.",
  cancelled: "Запись отменена",
  alreadyCancelled: "Запись уже была отменена",
  cancelFailed: "Не удалось отменить запись",
  cancellationClosed: "Самостоятельная отмена закрывается за час до занятия.",
  notFound: "Запись не найдена",
  confirmCancel: "Подтвердите отмену",
  cancelQuestion: "Отменить запись на",
  language: "Язык",
  chooseLanguage: "Выберите язык.",
  languageSaved: "Язык изменён.",
  english: "Английский",
  russian: "Русский",
  classCancelled: "Занятие отменено.",
  cancellationNote: "Комментарий:",
  seeYou: "Будем рады видеть вас в другой раз.",
  reminder: "Напоминание о занятии",
  meetLater: "Ссылку Google Meet администратор отправит отдельно.",
  prepareMat: "Подготовьте коврик и подключитесь за 5 минут до начала.",
  joinEarly: "Подключитесь за 5 минут до начала.",
};

export const telegramText = { en, ru };
export const DEFAULT_TELEGRAM_LOCALE: Locale = "en";

export function telegramClassTitle(locale: Locale, type: ClassType): string {
  return messages[locale].schedule.names[type];
}

export function telegramClassTime(locale: Locale, type: ClassType, time: string, date?: string): string {
  const teachingLanguage = CLASS_SCHEDULE[type].teachingLanguage === "en"
    ? telegramText[locale].english
    : telegramText[locale].russian;
  const formattedDate = date && (locale === "ru" ? formatTelegramDate(date) :
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
      .format(new Date(`${date}T00:00:00Z`)));
  return `${formattedDate ? `${formattedDate} · ` : ""}${time} (${WARSAW_TIMEZONE}) · ${teachingLanguage}`;
}

export async function getTelegramLocale(env: RuntimeEnv, userId?: string): Promise<Locale> {
  if (!env.DB || !userId) return DEFAULT_TELEGRAM_LOCALE;
  const preference = await env.DB.prepare("SELECT locale FROM telegram_language_preferences WHERE user_id = ?")
    .bind(userId).first<{ locale: Locale }>();
  return preference?.locale ?? DEFAULT_TELEGRAM_LOCALE;
}

export async function setTelegramLocale(env: RuntimeEnv, userId: string, locale: Locale): Promise<void> {
  await requireDb(env).prepare(
    `INSERT INTO telegram_language_preferences (user_id, locale) VALUES (?, ?)
     ON CONFLICT (user_id) DO UPDATE SET locale = excluded.locale`,
  ).bind(userId, locale).run();
}
