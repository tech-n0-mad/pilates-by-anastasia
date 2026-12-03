import { personalGoogleCalendarUrl } from "@/lib/bookings";
import { formatClassDate } from "@/lib/schedule";
import { dateLocale, messages, sitePath, type Locale } from "@/messages";
import type { BookingNotification, EmailMessage, NotificationTemplate } from "./types";

const copy = {
  en: {
    greeting: "Hello",
    confirmation: "Booking confirmed",
    confirmed: "Your booking is confirmed.",
    reminder: "Class reminder",
    reminded: "Here’s a reminder about your upcoming Pilates class.",
    cancellation: "Booking cancelled",
    cancelled: "Your booking has been cancelled.",
    classCancellation: "Class cancelled",
    classCancelled: "Unfortunately, this class has been cancelled.",
    preparation: "Have your mat ready and join 5 minutes before the class starts.",
    meet: "Open Google Meet",
    noMeet: "The Google Meet link will be sent separately.",
    googleCalendar: "Add to Google Calendar",
    ics: "Download .ics invitation",
    cancel: "Cancel your booking",
    note: "Note",
    footer: "Online Pilates · Kraków · Europe/Warsaw",
  },
  ru: {
    greeting: "Здравствуйте",
    confirmation: "Запись подтверждена",
    confirmed: "Ваша запись подтверждена.",
    reminder: "Напоминание о занятии",
    reminded: "Напоминаем о предстоящем занятии по пилатесу.",
    cancellation: "Запись отменена",
    cancelled: "Ваша запись отменена.",
    classCancellation: "Занятие отменено",
    classCancelled: "К сожалению, это занятие отменено.",
    preparation: "Подготовьте коврик и подключитесь за 5 минут до начала.",
    meet: "Открыть Google Meet",
    noMeet: "Ссылка Google Meet будет отправлена администратором отдельно.",
    googleCalendar: "Добавить в Google Calendar",
    ics: "Скачать приглашение .ics",
    cancel: "Отменить запись",
    note: "Комментарий",
    footer: "Онлайн-пилатес · Краков · Europe/Warsaw",
  },
} satisfies Record<Locale, Record<string, string>>;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function layout(locale: Locale, title: string, body: string): string {
  return `<!doctype html>
<html lang="${locale}"><body style="margin:0;background:#f5f0e8;color:#27352f;font-family:Arial,sans-serif">
<div style="max-width:620px;margin:0 auto;padding:40px 24px">
<p style="font-size:12px;letter-spacing:.12em;text-transform:uppercase">Pilates by Anastasia</p>
<div style="background:#fbf8f2;padding:32px;border-radius:18px">
<h1 style="font-family:Georgia,serif;font-size:32px;font-weight:400;margin-top:0">${escapeHtml(title)}</h1>
${body}
</div>
<p style="font-size:12px;color:#65716b">${copy[locale].footer}</p>
</div></body></html>`;
}

function cancellationUrl(value: string, locale: Locale): string {
  const url = new URL(value);
  url.pathname = sitePath(locale, "/booking/cancel");
  return url.toString();
}

export function renderEmail(
  template: NotificationTemplate,
  notification: BookingNotification,
): EmailMessage {
  const admin = template === "admin_booking" || template === "admin_cancellation";
  const locale = !admin && notification.locale === "ru" ? "ru" : "en";
  const labels = copy[locale];
  const title = messages[locale].schedule.names[notification.classType];
  const date = formatClassDate(notification.classDate, dateLocale[locale]);
  const when = date + ", " + notification.classTime + " (" + notification.timezone + ")";
  const text: string[] = [];
  const html: string[] = [];

  function paragraph(value: string) {
    text.push(value);
    html.push("<p>" + escapeHtml(value) + "</p>");
  }

  function link(label: string, url: string, button = false) {
    const style = button
      ? "display:inline-block;padding:12px 16px;background:#344b3f;color:#fff;text-decoration:none;font-weight:700"
      : "color:#344b3f";
    text.push(label + ": " + url);
    html.push('<p><a href="' + escapeHtml(url) + '" style="' + style + '">' + escapeHtml(label) + "</a></p>");
  }

  let heading: string;
  if (admin) {
    heading = template === "admin_booking" ? "New booking" : "Booking cancelled";
    paragraph(notification.name + (notification.email ? " · " + notification.email : ""));
    paragraph("Source: " + (notification.source === "telegram" ? "Telegram" : "Email"));
    paragraph(title);
    paragraph(when);
    if (template === "admin_cancellation") paragraph("Booking ID: " + notification.bookingId);
  } else {
    const content = {
      booking_confirmation: [labels.confirmation, labels.confirmed],
      booking_reminder: [labels.reminder, labels.reminded],
      booking_cancellation: [labels.cancellation, labels.cancelled],
      class_cancellation: [labels.classCancellation, labels.classCancelled],
    };
    const [subject, intro] = content[template];
    heading = subject;
    paragraph(labels.greeting + ", " + notification.name + "!");
    paragraph(intro);
    paragraph(title);
    paragraph(when);

    if (template === "booking_confirmation" || template === "booking_reminder") {
      if (notification.meetUrl) link(labels.meet, notification.meetUrl);
      else paragraph(labels.noMeet);
    }
    if (template === "booking_confirmation") {
      paragraph(labels.preparation);
      link(labels.googleCalendar, personalGoogleCalendarUrl(notification, locale), true);
      if (notification.calendarUrl) link(labels.ics, notification.calendarUrl);
      if (notification.cancelUrl) link(labels.cancel, cancellationUrl(notification.cancelUrl, locale));
    }
    if (template === "class_cancellation" && notification.cancellationNote) {
      paragraph(labels.note + ": " + notification.cancellationNote);
    }
  }

  return {
    to: notification.email ?? "",
    subject: heading + " — " + title,
    text: text.join("\n\n"),
    html: layout(locale, heading, html.join("\n")),
  };
}
