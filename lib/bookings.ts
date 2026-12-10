import type { RuntimeEnv } from "@/lib/runtime-env";
import { isCalendarEnabled, requireDb } from "@/lib/runtime-env";
import { createCancellationToken, createNonce, sha256 } from "@/lib/security";
import { ensureScheduledSession } from "@/lib/class-sessions";
import { BookingError } from "@/lib/booking-error";
import { sitePath, type Locale } from "@/messages";
import { getValidSlot, type ClassType, type ScheduleSlot } from "@/lib/schedule";
import { telegramClassTitle, telegramText } from "@/lib/telegram-language";
import type { BookingNotification, NotificationTemplate } from "@/lib/notifications";

export type BookingSource = "email" | "telegram";

export type CreateBookingInput = {
  source: BookingSource;
  locale?: Locale;
  name: string;
  email?: string;
  telegramUserId?: string;
  telegramChatId?: string;
  classDate: string;
  classType: ClassType;
  origin: string;
};

export type BookingResult = {
  id: string;
  duplicate: boolean;
  cancelToken?: string;
  slot: ScheduleSlot;
};

export type TelegramBooking = {
  id: string;
  classDate: string;
  classType: ClassType;
  classTime: string;
  meetUrl?: string;
};

export type PersonalCalendarDetails = Pick<
  BookingNotification,
  "classDate" | "classType" | "classTime" | "timezone" | "meetUrl"
>;

function normalizeEmail(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value) && value.length <= 254;
}

export function meetingUrl(
  env: RuntimeEnv,
  classType: ClassType,
  sessionMeetUrl?: string | null,
): string | undefined {
  const value =
    isCalendarEnabled(env) && sessionMeetUrl
      ? sessionMeetUrl
      : classType === "beginner"
        ? env.MEET_TUESDAY_URL
        : env.MEET_SATURDAY_URL;
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function personalCalendarText(classType: ClassType, meetUrl?: string, locale: Locale = "en") {
  const joinEarly = telegramText[locale].joinEarly;
  return {
    title: `Pilates by Anastasia — ${telegramClassTitle(locale, classType)}`,
    description: meetUrl ? `Google Meet: ${meetUrl}\n\n${joinEarly}` : joinEarly,
  };
}

export function personalGoogleCalendarUrl(notification: PersonalCalendarDetails, locale?: Locale): string {
  const [year, month, day] = notification.classDate.split("-");
  const [hour, minute] = notification.classTime.split(":").map(Number);
  const start = `${year}${month}${day}T${String(hour).padStart(2, "0")}${String(minute).padStart(2, "0")}00`;
  const endMinutes = hour * 60 + minute + 60;
  const end = `${year}${month}${day}T${String(Math.floor(endMinutes / 60)).padStart(2, "0")}${String(endMinutes % 60).padStart(2, "0")}00`;
  const { title, description } = personalCalendarText(notification.classType, notification.meetUrl, locale);
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${start}/${end}`,
    ctz: notification.timezone,
    details: description,
  });
  return `https://calendar.google.com/calendar/render?${query.toString()}`;
}

function cleanName(value: string): string {
  return value.trim().replace(/\s+/gu, " ").slice(0, 100);
}

export async function createBooking(
  env: RuntimeEnv,
  input: CreateBookingInput,
  dispatch?: (ids: string[]) => Promise<unknown>,
): Promise<BookingResult> {
  const db = requireDb(env);
  const name = cleanName(input.name);
  if (name.length < 2) throw new BookingError("invalidName");

  const slot = getValidSlot(input.classDate, input.classType);
  if (!slot) throw new BookingError("unavailable");
  const session = await ensureScheduledSession(env, slot);

  const email = input.email ? normalizeEmail(input.email) : undefined;
  if (input.source === "email" && (!email || !validEmail(email))) {
    throw new BookingError("invalidEmail");
  }
  if (input.source === "telegram" && (!input.telegramUserId || !input.telegramChatId)) {
    throw new Error("Could not identify the Telegram user");
  }

  const identityKey =
    input.source === "email" ? `email:${email}` : `telegram:${input.telegramUserId}`;
  const id = (await sha256(`${identityKey}|${slot.date}|${slot.classType}`)).slice(0, 40);
  const secret = env.CANCEL_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new BookingError("notConfigured");
  }
  const nonce = createNonce();
  const nonceHash = await sha256(nonce);
  const cancelToken = await createCancellationToken(id, nonce, secret);
  const now = Date.now();

  const locale = input.locale ?? "en";
  const notification: BookingNotification = {
    bookingId: id,
    name,
    email,
    source: input.source,
    locale,
    classDate: slot.date,
    classType: slot.classType,
    classTime: slot.time,
    timezone: "Europe/Warsaw",
    meetUrl: meetingUrl(env, slot.classType, session.meetUrl),
    cancelUrl: `${input.origin}${sitePath(locale, "/booking/cancel")}?token=${encodeURIComponent(cancelToken)}`,
    calendarUrl: `${input.origin}/api/bookings/calendar?token=${encodeURIComponent(cancelToken)}`,
  };

  const statements = [
    db
      .prepare(
        `INSERT INTO bookings (
          id, session_id, identity_key, source, attendee_name, attendee_email,
          telegram_user_id, telegram_chat_id, class_date, class_type,
          class_time, notification_locale, timezone, status, cancellation_kind,
          attendance_status, attendance_marked_at, cancellation_nonce_hash,
          created_at, updated_at, cancelled_at
        ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Europe/Warsaw', 'booked', NULL,
          'unmarked', NULL, ?, ?, ?, NULL
        FROM class_sessions WHERE id = ? AND status = 'scheduled'
        ON CONFLICT(id) DO UPDATE SET
          session_id = excluded.session_id,
          source = excluded.source,
          attendee_name = excluded.attendee_name,
          attendee_email = excluded.attendee_email,
          telegram_user_id = excluded.telegram_user_id,
          telegram_chat_id = excluded.telegram_chat_id,
          notification_locale = excluded.notification_locale,
          status = 'booked',
          cancellation_kind = NULL,
          attendance_status = 'unmarked',
          attendance_marked_at = NULL,
          cancellation_nonce_hash = excluded.cancellation_nonce_hash,
          updated_at = excluded.updated_at,
          cancelled_at = NULL
        WHERE bookings.status = 'cancelled'`,
      )
      .bind(
        id,
        session.id,
        identityKey,
        input.source,
        name,
        email ?? null,
        input.telegramUserId ?? null,
        input.telegramChatId ?? null,
        slot.date,
        slot.classType,
        slot.time,
        locale,
        nonceHash,
        now,
        now,
        session.id,
      ),
  ];

  // Only the request that created this booking generation may clear old reminders.
  statements.push(
    db.prepare(
      `DELETE FROM notification_outbox
       WHERE booking_id = ? AND template = 'booking_reminder'
         AND id GLOB 'reminder-*'
         AND status IN ('pending', 'failed', 'processing')
         AND EXISTS (SELECT 1 FROM bookings WHERE id = ? AND cancellation_nonce_hash = ?)`,
    ).bind(id, id, nonceHash),
  );

  if (input.source === "email" && email) {
    statements.push(
      outboxStatement(db, id, "email", email, "booking_confirmation", notification, now, nonceHash),
    );
  } else if (input.telegramChatId) {
    statements.push(
      outboxStatement(db, id, "telegram", input.telegramChatId, "booking_confirmation", notification, now, nonceHash),
    );
  }

  if (env.ADMIN_EMAIL) {
    statements.push(
      outboxStatement(db, id, "email", env.ADMIN_EMAIL, "admin_booking", notification, now, nonceHash),
    );
  }
  if (env.ADMIN_TELEGRAM_CHAT_ID) {
    statements.push(
      outboxStatement(
        db,
        id,
        "telegram",
        env.ADMIN_TELEGRAM_CHAT_ID,
        "admin_booking",
        notification,
        now,
        nonceHash,
      ),
    );
  }

  statements.push(
    db.prepare("SELECT status FROM class_sessions WHERE id = ?").bind(session.id),
  );
  const results = await db.batch<{ status: string; id: string }>(statements);
  if (results.at(-1)?.results[0]?.status !== "scheduled") {
    throw new BookingError("cancelled");
  }
  if (!results[0].meta.changes) return { id, duplicate: true, slot };
  await dispatch?.(results.slice(2, -1).flatMap((result) => result.results.map((row) => row.id)));
  return { id, duplicate: false, cancelToken, slot };
}

function outboxStatement(
  db: D1Database,
  bookingId: string,
  channel: "email" | "telegram",
  recipient: string,
  template: NotificationTemplate,
  payload: BookingNotification,
  now: number,
  bookingNonceHash?: string,
): D1PreparedStatement {
  // In the booking batch, only the request that stored its nonce may enqueue notifications.
  const values = "?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?";
  const insert = bookingNonceHash
    ? `SELECT ${values} FROM bookings
       WHERE id = ? AND status = 'booked' AND cancellation_nonce_hash = ?`
    : `VALUES (${values})`;
  return db
    .prepare(
      `INSERT INTO notification_outbox (
        id, booking_id, channel, recipient, template, payload,
        status, attempts, next_attempt_at, created_at, updated_at
      ) ${insert} RETURNING id`,
    )
    .bind(
      crypto.randomUUID(),
      bookingId,
      channel,
      recipient,
      template,
      JSON.stringify(payload),
      now,
      now,
      now,
      ...(bookingNonceHash ? [bookingId, bookingNonceHash] : []),
    );
}

export async function cancelBooking(
  env: RuntimeEnv,
  bookingId: string,
  nonce: string,
): Promise<"cancelled" | "already_cancelled" | "invalid"> {
  const db = requireDb(env);
  const booking = await db
    .prepare(
      `SELECT id, attendee_name, attendee_email, source, class_date,
        class_type, class_time, status, cancellation_nonce_hash,
        telegram_chat_id, notification_locale
      FROM bookings WHERE id = ?`,
    )
    .bind(bookingId)
    .first<{
      id: string;
      attendee_name: string;
      attendee_email: string | null;
      source: BookingSource;
      class_date: string;
      class_type: ClassType;
      class_time: string;
      status: "booked" | "cancelled";
      cancellation_nonce_hash: string;
      telegram_chat_id: string | null;
      notification_locale: Locale;
    }>();

  if (!booking || (await sha256(nonce)) !== booking.cancellation_nonce_hash) return "invalid";
  if (booking.status === "cancelled") return "already_cancelled";

  const now = Date.now();
  const payload: BookingNotification = {
    bookingId,
    name: booking.attendee_name,
    email: booking.attendee_email ?? undefined,
    source: booking.source,
    locale: booking.notification_locale,
    classDate: booking.class_date,
    classType: booking.class_type,
    classTime: booking.class_time,
    timezone: "Europe/Warsaw",
  };
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = ?,
          cancellation_kind = 'participant', attendance_status = 'unmarked',
          attendance_marked_at = NULL, updated_at = ?, cancellation_nonce_hash = ?
          WHERE id = ?`,
      )
      .bind(now, now, await sha256(`used:${nonce}`), bookingId),
  ];

  if (booking.attendee_email) {
    statements.push(
      outboxStatement(db, bookingId, "email", booking.attendee_email, "booking_cancellation", payload, now),
    );
  } else if (booking.telegram_chat_id) {
    statements.push(
      outboxStatement(db, bookingId, "telegram", booking.telegram_chat_id, "booking_cancellation", payload, now),
    );
  }
  if (env.ADMIN_EMAIL) {
    statements.push(
      outboxStatement(db, bookingId, "email", env.ADMIN_EMAIL, "admin_cancellation", payload, now),
    );
  }
  if (env.ADMIN_TELEGRAM_CHAT_ID) {
    statements.push(
      outboxStatement(
        db,
        bookingId,
        "telegram",
        env.ADMIN_TELEGRAM_CHAT_ID,
        "admin_cancellation",
        payload,
        now,
      ),
    );
  }
  await db.batch(statements);
  return "cancelled";
}

export async function cancelTelegramBooking(
  env: RuntimeEnv,
  bookingId: string,
  telegramUserId: string,
): Promise<"cancelled" | "already_cancelled" | "invalid"> {
  const db = requireDb(env);
  const booking = await db
    .prepare(
      `SELECT attendee_name, attendee_email, source, class_date, class_type,
       class_time, telegram_chat_id, cancellation_nonce_hash, status
       FROM bookings WHERE id = ? AND telegram_user_id = ?`,
    )
    .bind(bookingId, telegramUserId)
    .first<{
      attendee_name: string;
      attendee_email: string | null;
      source: BookingSource;
      class_date: string;
      class_type: ClassType;
      class_time: string;
      telegram_chat_id: string | null;
      cancellation_nonce_hash: string;
      status: string;
    }>();
  if (!booking) return "invalid";
  if (booking.status === "cancelled") return "already_cancelled";

  const now = Date.now();
  const payload: BookingNotification = {
    bookingId,
    name: booking.attendee_name,
    email: booking.attendee_email ?? undefined,
    source: booking.source,
    classDate: booking.class_date,
    classType: booking.class_type,
    classTime: booking.class_time,
    timezone: "Europe/Warsaw",
  };
  const statements: D1PreparedStatement[] = [
    db.prepare(
      `UPDATE bookings SET status = 'cancelled', cancelled_at = ?,
       cancellation_kind = 'participant', attendance_status = 'unmarked',
       attendance_marked_at = NULL, updated_at = ?, cancellation_nonce_hash = ?
       WHERE id = ?`,
    )
      .bind(now, now, await sha256(`telegram-used:${bookingId}:${now}`), bookingId),
  ];
  if (env.ADMIN_EMAIL) {
    statements.push(
      outboxStatement(db, bookingId, "email", env.ADMIN_EMAIL, "admin_cancellation", payload, now),
    );
  }
  if (env.ADMIN_TELEGRAM_CHAT_ID) {
    statements.push(
      outboxStatement(
        db,
        bookingId,
        "telegram",
        env.ADMIN_TELEGRAM_CHAT_ID,
        "admin_cancellation",
        payload,
        now,
      ),
    );
  }
  await db.batch(statements);
  return "cancelled";
}

export async function getTelegramBookings(
  env: RuntimeEnv,
  telegramUserId: string,
): Promise<TelegramBooking[]> {
  const rows = await requireDb(env)
    .prepare(
      `SELECT b.id, b.class_date, b.class_type, b.class_time, s.meet_url
       FROM bookings b LEFT JOIN class_sessions s ON s.id = b.session_id
       WHERE b.telegram_user_id = ? AND b.status = 'booked'
         AND (s.status IS NULL OR s.status = 'scheduled')
       ORDER BY b.class_date ASC, b.class_time ASC LIMIT 12`,
    )
    .bind(telegramUserId)
    .all<{
      id: string;
      class_date: string;
      class_type: ClassType;
      class_time: string;
      meet_url: string | null;
    }>();
  return rows.results.map((row) => ({
    id: row.id,
    classDate: row.class_date,
    classType: row.class_type,
    classTime: row.class_time,
    meetUrl: meetingUrl(env, row.class_type, row.meet_url),
  }));
}

export async function cancelBookingByAdmin(
  env: RuntimeEnv,
  bookingId: string,
  dispatch?: (ids: string[]) => Promise<unknown>,
): Promise<"cancelled" | "already_cancelled" | "invalid"> {
  const db = requireDb(env);
  const booking = await db
    .prepare(
      `SELECT attendee_name, attendee_email, source, class_date, class_type,
       class_time, telegram_chat_id, status, notification_locale
       FROM bookings WHERE id = ?`,
    )
    .bind(bookingId)
    .first<{
      attendee_name: string;
      attendee_email: string | null;
      source: BookingSource;
      class_date: string;
      class_type: ClassType;
      class_time: string;
      telegram_chat_id: string | null;
      status: "booked" | "cancelled";
      notification_locale: Locale;
    }>();
  if (!booking) return "invalid";
  if (booking.status === "cancelled") return "already_cancelled";

  const now = Date.now();
  const payload: BookingNotification = {
    bookingId,
    name: booking.attendee_name,
    email: booking.attendee_email ?? undefined,
    source: booking.source,
    locale: booking.notification_locale,
    classDate: booking.class_date,
    classType: booking.class_type,
    classTime: booking.class_time,
    timezone: "Europe/Warsaw",
  };
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = ?,
         cancellation_kind = 'admin', attendance_status = 'unmarked',
         attendance_marked_at = NULL, updated_at = ?, cancellation_nonce_hash = ?
         WHERE id = ?`,
      )
      .bind(
        now,
        now,
        await sha256(`admin-used:${bookingId}:${now}`),
        bookingId,
      ),
  ];

  if (booking.attendee_email) {
    statements.push(
      outboxStatement(
        db,
        bookingId,
        "email",
        booking.attendee_email,
        "booking_cancellation",
        payload,
        now,
      ),
    );
  } else if (booking.telegram_chat_id) {
    statements.push(
      outboxStatement(
        db,
        bookingId,
        "telegram",
        booking.telegram_chat_id,
        "booking_cancellation",
        payload,
        now,
      ),
    );
  }
  if (env.ADMIN_EMAIL) {
    statements.push(
      outboxStatement(
        db,
        bookingId,
        "email",
        env.ADMIN_EMAIL,
        "admin_cancellation",
        payload,
        now,
      ),
    );
  }
  if (env.ADMIN_TELEGRAM_CHAT_ID) {
    statements.push(
      outboxStatement(
        db,
        bookingId,
        "telegram",
        env.ADMIN_TELEGRAM_CHAT_ID,
        "admin_cancellation",
        payload,
        now,
      ),
    );
  }

  const results = await db.batch<{ id: string }>(statements);
  await dispatch?.(results.slice(1).flatMap((result) => result.results.map((row) => row.id)));
  return "cancelled";
}
