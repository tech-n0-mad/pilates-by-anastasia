import type { BookingSource } from "@/lib/bookings";
import { BookingError } from "@/lib/booking-error";
import type { BookingNotification } from "@/lib/notifications";
import type { Locale } from "@/messages";
import { requireDb, type RuntimeEnv } from "@/lib/runtime-env";
import {
  buildUpcomingSlots,
  getSessionId,
  type ClassType,
  type ScheduleSlot,
} from "@/lib/schedule";

export type AttendanceStatus = "unmarked" | "attended" | "no_show";
export type ClassSessionStatus = "scheduled" | "cancelled";

export type SessionOverride = {
  id: string;
  status: ClassSessionStatus;
  cancellationNote?: string;
};

type SessionBookingRow = {
  id: string;
  source: BookingSource;
  notification_locale: Locale;
  attendee_name: string;
  attendee_email: string | null;
  telegram_chat_id: string | null;
  class_date: string;
  class_type: ClassType;
  class_time: string;
};

export function parseSessionId(
  value: string,
): { classDate: string; classType: ClassType } | null {
  const match = /^(\d{4}-\d{2}-\d{2})_(beginner|experienced)$/u.exec(value);
  if (!match) return null;
  return {
    classDate: match[1],
    classType: match[2] as ClassType,
  };
}

function cleanCancellationNote(value: string): string | null {
  const note = value.trim().replace(/\s+/gu, " ").slice(0, 500);
  return note || null;
}

function warsawNowParts(now = new Date()): { date: string; time: string } {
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

export function hasSessionEnded(
  classDate: string,
  classTime: string,
  now = new Date(),
): boolean {
  const current = warsawNowParts(now);
  if (classDate < current.date) return true;
  if (classDate > current.date) return false;
  const [hour, minute] = classTime.split(":").map(Number);
  const end = `${String(hour + 1).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return current.time >= end;
}

export async function ensureScheduledSession(
  env: RuntimeEnv,
  slot: ScheduleSlot,
): Promise<{ id: string; meetUrl?: string }> {
  const db = requireDb(env);
  const id = getSessionId(slot.date, slot.classType);
  const now = Date.now();
  await db
    .prepare(
      `INSERT OR IGNORE INTO class_sessions (
        id, class_date, class_type, class_time, timezone, status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'Europe/Warsaw', 'scheduled', ?, ?)`,
    )
    .bind(id, slot.date, slot.classType, slot.time, now, now)
    .run();
  const session = await db
    .prepare("SELECT status, meet_url FROM class_sessions WHERE id = ?")
    .bind(id)
    .first<{ status: ClassSessionStatus; meet_url: string | null }>();
  if (session?.status === "cancelled") {
    throw new BookingError("cancelled");
  }
  return { id, meetUrl: session?.meet_url ?? undefined };
}

export async function getSessionOverrides(
  env: RuntimeEnv,
  fromDate?: string,
): Promise<SessionOverride[]> {
  const db = requireDb(env);
  const query = fromDate
    ? db
        .prepare(
          `SELECT id, status, cancellation_note
           FROM class_sessions WHERE class_date >= ?`,
        )
        .bind(fromDate)
    : db.prepare("SELECT id, status, cancellation_note FROM class_sessions");
  const rows = await query.all<{
    id: string;
    status: ClassSessionStatus;
    cancellation_note: string | null;
  }>();
  return rows.results.map((row) => ({
    id: row.id,
    status: row.status,
    cancellationNote: row.cancellation_note ?? undefined,
  }));
}

function participantRecipient(
  booking: SessionBookingRow,
): { channel: "email" | "telegram"; recipient: string } | null {
  if (booking.source === "email" && booking.attendee_email) {
    return { channel: "email", recipient: booking.attendee_email };
  }
  if (booking.source === "telegram" && booking.telegram_chat_id) {
    return { channel: "telegram", recipient: booking.telegram_chat_id };
  }
  return null;
}

export async function cancelClassSession(
  env: RuntimeEnv,
  sessionId: string,
  noteValue: string,
  dispatch?: (ids: string[]) => Promise<unknown>,
): Promise<"cancelled" | "already_cancelled" | "invalid"> {
  const parsed = parseSessionId(sessionId);
  if (!parsed) return "invalid";
  const slot = buildUpcomingSlots().find(
    (item) =>
      item.date === parsed.classDate && item.classType === parsed.classType,
  );
  if (!slot || hasSessionEnded(slot.date, slot.time)) return "invalid";

  const db = requireDb(env);
  const existing = await db
    .prepare("SELECT status FROM class_sessions WHERE id = ?")
    .bind(sessionId)
    .first<{ status: ClassSessionStatus }>();
  if (existing?.status === "cancelled") return "already_cancelled";

  const bookings = await db
    .prepare(
      `SELECT id, source, attendee_name, attendee_email, telegram_chat_id,
       class_date, class_type, class_time, notification_locale
       FROM bookings WHERE session_id = ? AND status = 'booked'`,
    )
    .bind(sessionId)
    .all<SessionBookingRow>();
  const now = Date.now();
  const cancellationNote = cleanCancellationNote(noteValue);
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO class_sessions (
          id, class_date, class_type, class_time, timezone, status,
          cancellation_note, cancelled_at, calendar_sync_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'Europe/Warsaw', 'cancelled', ?, ?, 'pending', ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = 'cancelled',
          cancellation_note = excluded.cancellation_note,
          cancelled_at = excluded.cancelled_at,
          calendar_sync_status = 'pending',
          calendar_last_error = NULL,
          updated_at = excluded.updated_at`,
      )
      .bind(
        sessionId,
        slot.date,
        slot.classType,
        slot.time,
        cancellationNote,
        now,
        now,
        now,
      ),
    db
      .prepare(
        `UPDATE bookings SET status = 'cancelled', cancellation_kind = 'class',
         attendance_status = 'unmarked', attendance_marked_at = NULL,
         cancelled_at = ?, updated_at = ?, cancellation_nonce_hash = ?
         WHERE session_id = ? AND status = 'booked'`,
      )
      .bind(now, now, `class-cancelled:${sessionId}`, sessionId),
  ];

  for (const booking of bookings.results) {
    const destination = participantRecipient(booking);
    if (!destination) continue;
    const payload: BookingNotification = {
      bookingId: booking.id,
      name: booking.attendee_name,
      email: booking.attendee_email ?? undefined,
      source: booking.source,
      locale: booking.notification_locale,
      classDate: booking.class_date,
      classType: booking.class_type,
      classTime: booking.class_time,
      timezone: "Europe/Warsaw",
      cancellationNote: cancellationNote ?? undefined,
    };
    statements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO notification_outbox (
            id, booking_id, channel, recipient, template, payload,
            status, attempts, next_attempt_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'class_cancellation', ?, 'pending', 0, ?, ?, ?) RETURNING id`,
        )
        .bind(
          `class-cancel-${booking.id}`,
          booking.id,
          destination.channel,
          destination.recipient,
          JSON.stringify(payload),
          now,
          now,
          now,
        ),
    );
  }

  const results = await db.batch<{ id: string }>(statements);
  await dispatch?.(results.slice(2).flatMap((result) => result.results.map((row) => row.id)));
  return "cancelled";
}

export async function markAllAttended(
  env: RuntimeEnv,
  sessionId: string,
): Promise<"updated" | "too_early" | "invalid"> {
  const parsed = parseSessionId(sessionId);
  if (!parsed) return "invalid";
  const slot = buildUpcomingSlots(new Date(Date.now() - 40 * 24 * 60 * 60 * 1000), 75).find(
    (item) => item.date === parsed.classDate && item.classType === parsed.classType,
  );
  const classTime =
    slot?.time ?? (parsed.classType === "beginner" ? "19:00" : "09:00");
  if (!hasSessionEnded(parsed.classDate, classTime)) return "too_early";
  const now = Date.now();
  await requireDb(env)
    .prepare(
      `UPDATE bookings SET attendance_status = 'attended',
       attendance_marked_at = ?, updated_at = ?
       WHERE session_id = ? AND status = 'booked'`,
    )
    .bind(now, now, sessionId)
    .run();
  return "updated";
}

export async function markBookingAttendance(
  env: RuntimeEnv,
  sessionId: string,
  bookingId: string,
  attendance: Exclude<AttendanceStatus, "unmarked">,
): Promise<"updated" | "too_early" | "invalid"> {
  const db = requireDb(env);
  const booking = await db
    .prepare(
      `SELECT class_date, class_time, status
       FROM bookings WHERE id = ? AND session_id = ?`,
    )
    .bind(bookingId, sessionId)
    .first<{ class_date: string; class_time: string; status: string }>();
  if (!booking || booking.status !== "booked") return "invalid";
  if (!hasSessionEnded(booking.class_date, booking.class_time)) return "too_early";
  const now = Date.now();
  await db
    .prepare(
      `UPDATE bookings SET attendance_status = ?, attendance_marked_at = ?,
       updated_at = ? WHERE id = ? AND status = 'booked'`,
    )
    .bind(attendance, now, now, bookingId)
    .run();
  return "updated";
}
