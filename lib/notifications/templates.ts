import { formatClassDate, getClassTitle } from "@/lib/schedule";
import type { BookingNotification, EmailMessage, NotificationTemplate } from "./types";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function details(notification: BookingNotification): string {
  return `${formatClassDate(notification.classDate)}, ${notification.classTime} (${notification.timezone})`;
}

function meetText(notification: BookingNotification): string {
  return notification.meetUrl
    ? `Ссылка Google Meet: ${notification.meetUrl}`
    : "Ссылка Google Meet будет отправлена администратором отдельно.";
}

function meetHtml(notification: BookingNotification): string {
  return notification.meetUrl
    ? `<p><a href="${escapeHtml(notification.meetUrl)}" style="color:#344b3f;font-weight:700">Открыть Google Meet</a></p>`
    : "<p>Ссылка Google Meet будет отправлена администратором отдельно.</p>";
}

function googleCalendarUrl(notification: BookingNotification): string {
  const [year, month, day] = notification.classDate.split("-");
  const [hour, minute] = notification.classTime.split(":").map(Number);
  const start = `${year}${month}${day}T${String(hour).padStart(2, "0")}${String(minute).padStart(2, "0")}00`;
  const endMinutes = hour * 60 + minute + 60;
  const end = `${year}${month}${day}T${String(Math.floor(endMinutes / 60)).padStart(2, "0")}${String(endMinutes % 60).padStart(2, "0")}00`;
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: `Pilates by Anastasia — ${getClassTitle(notification.classType)}`,
    dates: `${start}/${end}`,
    ctz: notification.timezone,
    details: notification.meetUrl
      ? `Google Meet: ${notification.meetUrl}\n\nПодключитесь за 5 минут до начала.`
      : "Подключитесь за 5 минут до начала.",
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

function calendarHtml(notification: BookingNotification): string {
  const google = googleCalendarUrl(notification);
  const ics = notification.calendarUrl
    ? `<a href="${escapeHtml(notification.calendarUrl)}" style="color:#344b3f;font-size:13px">Скачать приглашение .ics</a>`
    : "";
  return `<p style="margin:26px 0 0"><a href="${escapeHtml(google)}" style="display:inline-block;padding:12px 16px;background:#344b3f;color:#fff;text-decoration:none;font-weight:700">Добавить в Google Calendar</a></p>${ics ? `<p style="margin:12px 0 0">${ics}</p>` : ""}`;
}

function calendarText(notification: BookingNotification): string {
  return `\n\nДобавить в Google Calendar: ${googleCalendarUrl(notification)}${notification.calendarUrl ? `\nСкачать приглашение .ics: ${notification.calendarUrl}` : ""}`;
}

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="ru"><body style="margin:0;background:#f5f0e8;color:#27352f;font-family:Arial,sans-serif">
<div style="max-width:620px;margin:0 auto;padding:40px 24px">
<p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase">Pilates by Anastasia</p>
<div style="background:#fbf8f2;padding:32px;border-radius:18px">
<h1 style="font-family:Georgia,serif;font-size:32px;font-weight:400;margin-top:0">${escapeHtml(title)}</h1>
${body}
</div>
<p style="font-size:12px;color:#65716b">Онлайн-пилатес · Краков · Europe/Warsaw</p>
</div></body></html>`;
}

export function renderEmail(
  template: NotificationTemplate,
  notification: BookingNotification,
): EmailMessage {
  const title = getClassTitle(notification.classType);
  const when = details(notification);

  if (template === "booking_confirmation") {
    const cancelText = notification.cancelUrl
      ? `\nОтменить запись: ${notification.cancelUrl}`
      : "";
    const cancelHtml = notification.cancelUrl
      ? `<p style="margin-top:28px"><a href="${escapeHtml(notification.cancelUrl)}" style="color:#65716b">Отменить запись</a></p>`
      : "";
    return {
      to: notification.email ?? "",
      subject: `Запись подтверждена — ${title}`,
      text: `Здравствуйте, ${notification.name}!\n\nВаша запись подтверждена.\n${title}\n${when}\n${meetText(notification)}\n\nПодготовьте коврик и подключитесь за 5 минут до начала.${calendarText(notification)}${cancelText}`,
      html: layout(
        "Запись подтверждена",
        `<p>Здравствуйте, ${escapeHtml(notification.name)}!</p>
<p>Вы записаны на <strong>${escapeHtml(title)}</strong>.</p>
<p>${escapeHtml(when)}</p>${meetHtml(notification)}
<p>Подготовьте коврик и подключитесь за 5 минут до начала.</p>${calendarHtml(notification)}${cancelHtml}`,
      ),
    };
  }

  if (template === "booking_reminder") {
    return {
      to: notification.email ?? "",
      subject: `Напоминание о занятии — ${title}`,
      text: `Здравствуйте, ${notification.name}!\n\nНапоминаем о занятии ${title}.\n${when}\n${meetText(notification)}`,
      html: layout(
        "Скоро увидимся",
        `<p>Здравствуйте, ${escapeHtml(notification.name)}!</p>
<p>Напоминаем о занятии <strong>${escapeHtml(title)}</strong>.</p>
<p>${escapeHtml(when)}</p>${meetHtml(notification)}`,
      ),
    };
  }

  if (template === "booking_cancellation") {
    return {
      to: notification.email ?? "",
      subject: `Запись отменена — ${title}`,
      text: `Здравствуйте, ${notification.name}!\n\nЗапись на ${title}, ${when}, отменена.`,
      html: layout(
        "Запись отменена",
        `<p>Здравствуйте, ${escapeHtml(notification.name)}!</p>
<p>Запись на <strong>${escapeHtml(title)}</strong>, ${escapeHtml(when)}, отменена.</p>`,
      ),
    };
  }

  if (template === "class_cancellation") {
    const noteText = notification.cancellationNote
      ? `\n\nКомментарий: ${notification.cancellationNote}`
      : "";
    const noteHtml = notification.cancellationNote
      ? `<p><strong>Комментарий:</strong> ${escapeHtml(notification.cancellationNote)}</p>`
      : "";
    return {
      to: notification.email ?? "",
      subject: `Занятие отменено — ${title}`,
      text: `Здравствуйте, ${notification.name}!\n\nК сожалению, занятие ${title}, ${when}, отменено.${noteText}`,
      html: layout(
        "Занятие отменено",
        `<p>Здравствуйте, ${escapeHtml(notification.name)}!</p>
<p>К сожалению, занятие <strong>${escapeHtml(title)}</strong>, ${escapeHtml(when)}, отменено.</p>${noteHtml}
<p>Будем рады видеть вас на другом занятии.</p>`,
      ),
    };
  }

  if (template === "admin_cancellation") {
    return {
      to: notification.email ?? "",
      subject: `Запись отменена — ${title}`,
      text: `Отмена записи\n\n${notification.name}${notification.email ? ` (${notification.email})` : ""}\nИсточник: ${notification.source}\n${title}\n${when}\nID записи: ${notification.bookingId}`,
      html: layout(
        "Запись отменена",
        `<p><strong>${escapeHtml(notification.name)}</strong>${notification.email ? ` · ${escapeHtml(notification.email)}` : ""}</p>
<p>Источник: ${notification.source === "telegram" ? "Telegram" : "Email"}</p>
<p>${escapeHtml(title)}<br>${escapeHtml(when)}</p>
<p style="font-size:12px;color:#65716b">ID записи: ${escapeHtml(notification.bookingId)}</p>`,
      ),
    };
  }

  return {
    to: notification.email ?? "",
    subject: `Новая запись — ${title}`,
    text: `Новая запись\n\n${notification.name}${notification.email ? ` (${notification.email})` : ""}\nИсточник: ${notification.source}\n${title}\n${when}`,
    html: layout(
      "Новая запись",
      `<p><strong>${escapeHtml(notification.name)}</strong>${notification.email ? ` · ${escapeHtml(notification.email)}` : ""}</p>
<p>Источник: ${notification.source === "telegram" ? "Telegram" : "Email"}</p>
<p>${escapeHtml(title)}<br>${escapeHtml(when)}</p>`,
    ),
  };
}
