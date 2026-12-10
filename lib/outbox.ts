import { AdminDiagnosticError, adminDiagnostic, storedAdminError } from "@/lib/admin-diagnostic";
import { createNotificationProvider, type BookingNotification, type NotificationTemplate } from "@/lib/notifications";
import type { RuntimeEnv } from "@/lib/runtime-env";
import { requireDb } from "@/lib/runtime-env";
import { formatClassDate } from "@/lib/schedule";
import { meetingUrl, personalGoogleCalendarUrl } from "@/lib/bookings";
import { DEFAULT_TELEGRAM_LOCALE, telegramClassTime, telegramClassTitle, telegramText } from "@/lib/telegram-language";
import { messages, type Locale } from "@/messages";

type OutboxRow = {
  id: string;
  booking_id: string | null;
  channel: "email" | "telegram";
  recipient: string;
  template: NotificationTemplate;
  payload: string;
  attempts: number;
};

type ReminderBookingRow = {
  id: string;
  cancellation_nonce_hash: string;
  source: "email" | "telegram";
  notification_locale: Locale;
  attendee_name: string;
  attendee_email: string | null;
  telegram_chat_id: string | null;
  class_date: string;
  class_type: "beginner" | "experienced";
  class_time: string;
  status: "booked" | "cancelled";
  meet_url: string | null;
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
  if (row.template === "class_cancellation") {
    return provider.sendClassCancellation(row.recipient, payload);
  }
  if (row.template === "admin_cancellation") {
    return provider.sendAdminCancellation(row.recipient, payload);
  }
  return provider.sendAdminBooking(row.recipient, payload);
}

function telegramNotificationText(template: NotificationTemplate, payload: BookingNotification, locale: Locale): string {
  if (template === "admin_booking" || template === "admin_cancellation") {
    const heading = template === "admin_booking" ? "New booking" : "Booking cancelled";
    const title = messages.en.schedule.names[payload.classType];
    const source = payload.source === "telegram" ? "Telegram" : "Email";
    return `${heading}\n\n${payload.name}${payload.email ? ` · ${payload.email}` : ""}\n${title}\n${formatClassDate(payload.classDate, "en-GB")} · ${payload.classTime}\nSource: ${source}`;
  }
  const copy = telegramText[locale];
  const title = telegramClassTitle(locale, payload.classType);
  const time = telegramClassTime(locale, payload.classType, payload.classTime, payload.classDate);
  const meet = payload.meetUrl ? `Google Meet: ${payload.meetUrl}` : copy.meetLater;
  if (template === "booking_confirmation") {
    return `${copy.confirmed} 🌿\n\n${title}\n${time}\n${meet}\n\n${copy.prepareMat}`;
  }
  if (template === "booking_cancellation") {
    return `${copy.cancelled}.\n\n${title} · ${time}`;
  }
  if (template === "class_cancellation") {
    const note = payload.cancellationNote ? `\n\n${copy.cancellationNote} ${payload.cancellationNote}` : "";
    return `${copy.classCancelled}\n\n${title} · ${time}${note}\n\n${copy.seeYou}`;
  }
  if (template === "booking_reminder") {
    return `${copy.reminder} 🌿\n\n${title}\n${time}\n${meet}`;
  }
  throw new AdminDiagnosticError(adminDiagnostic("telegramTemplateUnknown"));
}

export async function sendTelegramMessage(
  env: RuntimeEnv,
  chatId: string,
  text: string,
  replyMarkup?: unknown,
): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN) throw new AdminDiagnosticError(adminDiagnostic("missingSetting", ["TELEGRAM_BOT_TOKEN"]));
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
    throw new AdminDiagnosticError(adminDiagnostic("telegramDeliveryFailed", [response.status], await response.text()));
  }
}

async function sendTelegram(
  env: RuntimeEnv,
  row: OutboxRow,
  payload: BookingNotification,
): Promise<void> {
  let locale = DEFAULT_TELEGRAM_LOCALE;
  if (row.booking_id && row.template !== "admin_booking" && row.template !== "admin_cancellation") {
    const preference = await requireDb(env).prepare(
      `SELECT p.locale FROM bookings b
       JOIN telegram_language_preferences p ON p.user_id = b.telegram_user_id WHERE b.id = ?`,
    ).bind(row.booking_id).first<{ locale: Locale }>();
    locale = preference?.locale ?? DEFAULT_TELEGRAM_LOCALE;
  }
  const copy = telegramText[locale];
  const replyMarkup =
    row.template === "booking_confirmation"
      ? {
          inline_keyboard: [
            [
              ...(payload.meetUrl ? [{ text: copy.meet, url: payload.meetUrl }] : []),
              { text: copy.calendar, url: personalGoogleCalendarUrl(payload, locale) },
            ],
            [{ text: copy.cancel, callback_data: `cancel|${payload.bookingId}` }],
            [{ text: copy.bookings, callback_data: "my_bookings" }],
          ],
        }
      : undefined;
  return sendTelegramMessage(env, row.recipient, telegramNotificationText(row.template, payload, locale), replyMarkup);
}

export async function processOutbox(env: RuntimeEnv, limit = 10): Promise<number> {
  if (!env.DB) return 0;
  const db = requireDb(env);
  const now = Date.now();
  await db
    .prepare(
      `UPDATE notification_outbox SET status = 'failed', next_attempt_at = ?,
       last_error = ?, updated_at = ?
       WHERE status = 'processing' AND updated_at < ?`,
    )
    .bind(now, adminDiagnostic("deliveryInterrupted"), now, now - 5 * 60 * 1000)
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

  return deliverOutboxRows(env, db, rows.results);
}

export async function attemptOutboxDelivery(env: RuntimeEnv, ids: readonly string[]): Promise<number> {
  if (!env.DB || !ids.length) return 0;
  const db = requireDb(env);
  let sent = 0;
  for (const id of ids) {
    try {
      const row = await db
        .prepare(
          `SELECT id, booking_id, channel, recipient, template, payload, attempts
           FROM notification_outbox
           WHERE id = ? AND status IN ('pending', 'failed') AND next_attempt_at <= ?`,
        )
        .bind(id, Date.now())
        .first<OutboxRow>();
      if (row) sent += await deliverOutboxRows(env, db, [row]);
    } catch (error) {
      // The write already committed. The background job can recover an interrupted attempt.
      console.error("Could not process newly queued notification", storedAdminError(error, "deliveryUnknown"));
    }
  }
  return sent;
}

async function deliverOutboxRows(env: RuntimeEnv, db: D1Database, rows: OutboxRow[]): Promise<number> {
  let sent = 0;
  for (const row of rows) {
    const claimed = await db
      .prepare(
        `UPDATE notification_outbox SET status = 'processing', updated_at = ?
         WHERE id = ? AND status IN ('pending', 'failed') AND attempts = ? AND next_attempt_at <= ?`,
      )
      .bind(Date.now(), row.id, row.attempts, Date.now())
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
          storedAdminError(error, "deliveryUnknown"),
          Date.now(),
          row.id,
        )
        .run();
    }
  }
  return sent;
}

function warsawDateTime(now: Date): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  };
}

function addIsoDays(value: string, offsetDays: number): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function reminderRecipient(booking: ReminderBookingRow): string | null {
  return booking.source === "email"
    ? booking.attendee_email
    : booking.telegram_chat_id;
}

function reminderPayload(
  env: RuntimeEnv,
  booking: ReminderBookingRow,
): BookingNotification {
  return {
    bookingId: booking.id,
    name: booking.attendee_name,
    email: booking.attendee_email ?? undefined,
    source: booking.source,
    locale: booking.notification_locale,
    classDate: booking.class_date,
    classType: booking.class_type,
    classTime: booking.class_time,
    timezone: "Europe/Warsaw",
    meetUrl: meetingUrl(env, booking.class_type, booking.meet_url),
  };
}

async function insertReminder(
  env: RuntimeEnv,
  booking: ReminderBookingRow,
  reminderId: string,
): Promise<boolean> {
  const recipient = reminderRecipient(booking);
  if (!recipient) return false;
  const now = Date.now();
  const result = await requireDb(env)
    .prepare(
      `INSERT OR IGNORE INTO notification_outbox (
        id, booking_id, channel, recipient, template, payload,
        status, attempts, next_attempt_at, created_at, updated_at
      ) SELECT ?, id, ?, ?, 'booking_reminder', ?, 'pending', 0, ?, ?, ?
        FROM bookings
        WHERE id = ? AND status = 'booked' AND cancellation_nonce_hash = ?
          AND NOT EXISTS (
            SELECT 1 FROM notification_outbox
            WHERE id = ? AND created_at >= bookings.updated_at
          )`,
    )
    .bind(
      reminderId,
      booking.source,
      recipient,
      JSON.stringify(reminderPayload(env, booking)),
      now,
      now,
      now,
      booking.id,
      booking.cancellation_nonce_hash,
      // A reminder queued before generation-specific IDs still counts for this booking.
      reminderId.startsWith("reminder-") ? `reminder-${booking.id}` : null,
    )
    .run();
  return Boolean(result.meta.changes);
}

export async function enqueueUpcomingReminders(
  env: RuntimeEnv,
  now = new Date(),
  dispatch?: (ids: string[]) => Promise<unknown>,
): Promise<number> {
  if (!env.DB) return 0;
  const db = requireDb(env);
  const warsawNow = warsawDateTime(now);
  const tomorrow = addIsoDays(warsawNow.date, 1);
  const rows = await db
    .prepare(
      `SELECT b.id, b.source, b.attendee_name, b.attendee_email, b.telegram_chat_id,
       b.class_date, b.class_type, b.class_time, b.status, s.meet_url, b.notification_locale,
       b.cancellation_nonce_hash
       FROM bookings b
       LEFT JOIN class_sessions s ON s.id = b.session_id
       WHERE b.status = 'booked' AND b.class_date IN (?, ?)`,
    )
    .bind(warsawNow.date, tomorrow)
    .all<ReminderBookingRow>();

  const queued: string[] = [];
  for (const booking of rows.results) {
    const withinWindow =
      (booking.class_date === warsawNow.date &&
        booking.class_time > warsawNow.time) ||
      (booking.class_date === tomorrow &&
        booking.class_time <= warsawNow.time);
    if (!withinWindow) continue;
    const id = `reminder-${booking.id}-${booking.cancellation_nonce_hash}`;
    if (await insertReminder(env, booking, id)) queued.push(id);
  }
  await dispatch?.(queued);
  return queued.length;
}

export async function enqueueManualReminder(
  env: RuntimeEnv,
  bookingId: string,
  dispatch?: (ids: string[]) => Promise<unknown>,
): Promise<"queued" | "invalid" | "cancelled" | "missing_recipient"> {
  const booking = await requireDb(env)
    .prepare(
      `SELECT b.id, b.source, b.attendee_name, b.attendee_email, b.telegram_chat_id,
       b.class_date, b.class_type, b.class_time, b.status, s.meet_url, b.notification_locale,
       b.cancellation_nonce_hash
       FROM bookings b
       LEFT JOIN class_sessions s ON s.id = b.session_id
       WHERE b.id = ?`,
    )
    .bind(bookingId)
    .first<ReminderBookingRow>();
  if (!booking) return "invalid";
  if (booking.status === "cancelled") return "cancelled";
  if (!reminderRecipient(booking)) return "missing_recipient";

  const id = `manual-reminder-${booking.id}-${crypto.randomUUID()}`;
  if (!(await insertReminder(env, booking, id))) return "cancelled";
  await dispatch?.([id]);
  return "queued";
}
