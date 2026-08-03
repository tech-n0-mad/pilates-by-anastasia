import { createNotificationProvider, type BookingNotification, type NotificationTemplate } from "@/lib/notifications";
import type { RuntimeEnv } from "@/lib/runtime-env";
import { requireDb } from "@/lib/runtime-env";
import { formatClassDate, getClassTitle } from "@/lib/schedule";
import { telegramConfirmationText } from "@/lib/bookings";

type OutboxRow = {
  id: string;
  booking_id: string | null;
  channel: "email" | "telegram";
  recipient: string;
  template: NotificationTemplate;
  payload: string;
  attempts: number;
};

async function sendEmail(
  env: RuntimeEnv,
  row: OutboxRow,
  payload: BookingNotification,
): Promise<void> {
  const provider = createNotificationProvider(env);
  if (row.template === "booking_confirmation") {
    return provider.sendBookingConfirmation(row.recipient, payload);
  }
  if (row.template === "booking_reminder") {
    return provider.sendReminder(row.recipient, payload);
  }
  if (row.template === "booking_cancellation") {
    return provider.sendCancellation(row.recipient, payload);
  }
  if (row.template === "admin_cancellation") {
    return provider.sendAdminCancellation(row.recipient, payload);
  }
  return provider.sendAdminBooking(row.recipient, payload);
}

function telegramText(template: NotificationTemplate, payload: BookingNotification): string {
  if (template === "booking_confirmation") return telegramConfirmationText(payload);
  if (template === "booking_cancellation") {
    return `Запись отменена.\n\n${getClassTitle(payload.classType)} · ${formatClassDate(payload.classDate)} · ${payload.classTime}`;
  }
  if (template === "booking_reminder") {
    return `Напоминание о занятии 🌿\n\n${getClassTitle(payload.classType)}\n${formatClassDate(payload.classDate)} · ${payload.classTime}\n${payload.meetUrl ?? "Ссылку Google Meet администратор отправит отдельно."}`;
  }
  if (template === "admin_cancellation") {
    return `Запись отменена\n\n${payload.name}${payload.email ? ` · ${payload.email}` : ""}\n${getClassTitle(payload.classType)}\n${formatClassDate(payload.classDate)} · ${payload.classTime}\nИсточник: ${payload.source === "telegram" ? "Telegram" : "Email"}`;
  }
  return `Новая запись\n\n${payload.name}${payload.email ? ` · ${payload.email}` : ""}\n${getClassTitle(payload.classType)}\n${formatClassDate(payload.classDate)} · ${payload.classTime}\nИсточник: ${payload.source === "telegram" ? "Telegram" : "Email"}`;
}

export async function sendTelegramMessage(
  env: RuntimeEnv,
  chatId: string,
  text: string,
  replyMarkup?: unknown,
): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN) throw new Error("Telegram is not configured: missing TELEGRAM_BOT_TOKEN");
  const response = await fetch(
    `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    },
  );
  if (!response.ok) {
    throw new Error(`Telegram delivery failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
  }
}

async function sendTelegram(
  env: RuntimeEnv,
  row: OutboxRow,
  payload: BookingNotification,
): Promise<void> {
  const replyMarkup =
    row.template === "booking_confirmation"
      ? {
          inline_keyboard: [
            [{ text: "Отменить запись", callback_data: `cancel|${payload.bookingId}` }],
          ],
        }
      : undefined;
  return sendTelegramMessage(env, row.recipient, telegramText(row.template, payload), replyMarkup);
}

export async function processOutbox(env: RuntimeEnv, limit = 10): Promise<number> {
  if (!env.DB) return 0;
  const db = requireDb(env);
  const now = Date.now();
  await db
    .prepare(
      `UPDATE notification_outbox SET status = 'failed', next_attempt_at = ?,
       last_error = 'Delivery interrupted; queued for retry', updated_at = ?
       WHERE status = 'processing' AND updated_at < ?`,
    )
    .bind(now, now, now - 5 * 60 * 1000)
    .run();
  const rows = await db
    .prepare(
      `SELECT id, booking_id, channel, recipient, template, payload, attempts
       FROM notification_outbox
       WHERE status IN ('pending', 'failed') AND next_attempt_at <= ?
       ORDER BY created_at ASC LIMIT ?`,
    )
    .bind(now, limit)
    .all<OutboxRow>();

  let sent = 0;
  for (const row of rows.results) {
    const claimed = await db
      .prepare(
        `UPDATE notification_outbox SET status = 'processing', updated_at = ?
         WHERE id = ? AND status IN ('pending', 'failed')`,
      )
      .bind(Date.now(), row.id)
      .run();
    if (!claimed.meta.changes) continue;

    try {
      const payload = JSON.parse(row.payload) as BookingNotification;
      if (row.channel === "email") {
        await sendEmail(env, row, payload);
      } else {
        await sendTelegram(env, row, payload);
      }
      const completedAt = Date.now();
      await db
        .prepare(
          `UPDATE notification_outbox SET status = 'sent', attempts = attempts + 1,
           last_error = NULL, sent_at = ?, updated_at = ? WHERE id = ?`,
        )
        .bind(completedAt, completedAt, row.id)
        .run();
      sent += 1;
    } catch (error) {
      const attempts = row.attempts + 1;
      const retryDelay = Math.min(24 * 60 * 60 * 1000, 60_000 * 2 ** Math.min(attempts, 8));
      await db
        .prepare(
          `UPDATE notification_outbox SET status = 'failed', attempts = ?,
           next_attempt_at = ?, last_error = ?, updated_at = ? WHERE id = ?`,
        )
        .bind(
          attempts,
          Date.now() + retryDelay,
          error instanceof Error ? error.message.slice(0, 500) : "Unknown delivery error",
          Date.now(),
          row.id,
        )
        .run();
    }
  }
  return sent;
}

function warsawIsoDate(now: Date, offsetDays: number): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const date = new Date(
    Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)),
  );
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

export async function enqueueTomorrowReminders(env: RuntimeEnv): Promise<number> {
  if (!env.DB) return 0;
  const db = requireDb(env);
  const tomorrow = warsawIsoDate(new Date(), 1);
  const rows = await db
    .prepare(
      `SELECT id, source, attendee_name, attendee_email, telegram_chat_id,
       class_date, class_type, class_time
       FROM bookings WHERE status = 'booked' AND class_date = ?`,
    )
    .bind(tomorrow)
    .all<{
      id: string;
      source: "email" | "telegram";
      attendee_name: string;
      attendee_email: string | null;
      telegram_chat_id: string | null;
      class_date: string;
      class_type: "beginner" | "experienced";
      class_time: string;
    }>();

  const now = Date.now();
  let queued = 0;
  for (const booking of rows.results) {
    const recipient =
      booking.source === "email" ? booking.attendee_email : booking.telegram_chat_id;
    if (!recipient) continue;
    const meetUrl =
      booking.class_type === "beginner" ? env.MEET_TUESDAY_URL : env.MEET_SATURDAY_URL;
    const payload: BookingNotification = {
      bookingId: booking.id,
      name: booking.attendee_name,
      email: booking.attendee_email ?? undefined,
      source: booking.source,
      classDate: booking.class_date,
      classType: booking.class_type,
      classTime: booking.class_time,
      timezone: "Europe/Warsaw",
      meetUrl,
    };
    const result = await db
      .prepare(
        `INSERT OR IGNORE INTO notification_outbox (
          id, booking_id, channel, recipient, template, payload,
          status, attempts, next_attempt_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'booking_reminder', ?, 'pending', 0, ?, ?, ?)`,
      )
      .bind(
        `reminder-${booking.id}`,
        booking.id,
        booking.source,
        recipient,
        JSON.stringify(payload),
        now,
        now,
        now,
      )
      .run();
    queued += result.meta.changes ?? 0;
  }
  return queued;
}
