import { AdminDiagnosticError, adminDiagnostic, storedAdminError } from "@/lib/admin-diagnostic";
import { createCalendarProvider, type CalendarEvent } from "@/lib/calendar";
import { isCalendarConfigured, requireDb, type RuntimeEnv } from "@/lib/runtime-env";
import {
  buildUpcomingSlots,
  getClassTitle,
  getSessionId,
  type ClassType,
  type ScheduleSlot,
} from "@/lib/schedule";

export type CalendarSyncStatus = "pending" | "synced" | "error";

type CalendarSessionRow = {
  id: string;
  class_date: string;
  class_type: ClassType;
  class_time: "19:00" | "09:00";
  status: "scheduled" | "cancelled";
  google_calendar_event_id: string | null;
};

export type CalendarSyncResult = {
  total: number;
  synced: number;
  pending: number;
  errors: number;
};

function slotFromRow(row: CalendarSessionRow): ScheduleSlot {
  return {
    date: row.class_date,
    day: row.class_type === "beginner" ? "ВТ" : "СБ",
    time: row.class_time,
    classType: row.class_type,
    level: "Для всех уровней",
    title: getClassTitle(row.class_type),
  };
}

async function saveEvent(
  env: RuntimeEnv,
  sessionId: string,
  event: CalendarEvent,
): Promise<"synced" | "pending"> {
  if (event.cancelled) throw new AdminDiagnosticError(adminDiagnostic("calendarManuallyDeleted"));
  const status: "synced" | "pending" = event.meetUrl ? "synced" : "pending";
  await requireDb(env)
    .prepare(
      `UPDATE class_sessions SET google_calendar_event_id = ?,
       google_calendar_html_link = ?, meet_url = ?, calendar_sync_status = ?,
       calendar_last_error = NULL, calendar_synced_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      event.id,
      event.htmlLink ?? null,
      event.meetUrl ?? null,
      status,
      Date.now(),
      Date.now(),
      sessionId,
    )
    .run();
  return status;
}

async function saveError(env: RuntimeEnv, sessionId: string, error: unknown): Promise<void> {
  const message = storedAdminError(error, "calendarUnknown");
  await requireDb(env)
    .prepare(
      `UPDATE class_sessions SET calendar_sync_status = 'error',
       calendar_last_error = ?, calendar_synced_at = ?, updated_at = ? WHERE id = ?`,
    )
    .bind(message, Date.now(), Date.now(), sessionId)
    .run();
}

async function ensureCalendarHorizon(env: RuntimeEnv): Promise<void> {
  const db = requireDb(env);
  const now = Date.now();
  const statements = buildUpcomingSlots(new Date(), 35).map((slot) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO class_sessions (
          id, class_date, class_type, class_time, timezone, status,
          calendar_sync_status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'Europe/Warsaw', 'scheduled', 'pending', ?, ?)`,
      )
      .bind(getSessionId(slot.date, slot.classType), slot.date, slot.classType, slot.time, now, now),
  );
  if (statements.length) await db.batch(statements);
}

async function syncRows(
  env: RuntimeEnv,
  rows: CalendarSessionRow[],
): Promise<CalendarSyncResult> {
  const provider = createCalendarProvider(env);
  const result: CalendarSyncResult = { total: rows.length, synced: 0, pending: 0, errors: 0 };

  for (const row of rows) {
    try {
      if (row.status === "cancelled") {
        if (row.google_calendar_event_id) {
          await provider.deleteEvent(row.google_calendar_event_id);
        }
        const now = Date.now();
        await requireDb(env)
          .prepare(
            `UPDATE class_sessions SET google_calendar_event_id = NULL,
             google_calendar_html_link = NULL, meet_url = NULL,
             calendar_sync_status = 'synced', calendar_last_error = NULL,
             calendar_synced_at = ?, updated_at = ? WHERE id = ?`,
          )
          .bind(now, now, row.id)
          .run();
        result.synced += 1;
        continue;
      }

      const event = row.google_calendar_event_id
        ? await provider.updateEvent(row.google_calendar_event_id, row.id, slotFromRow(row))
        : await provider.createEvent(row.id, slotFromRow(row));
      const status = await saveEvent(env, row.id, event);
      result[status] += 1;
    } catch (error) {
      await saveError(env, row.id, error);
      result.errors += 1;
    }
  }
  return result;
}

export async function syncCalendarHorizon(env: RuntimeEnv): Promise<CalendarSyncResult> {
  if (!isCalendarConfigured(env)) {
    throw new AdminDiagnosticError(adminDiagnostic("calendarNotConfigured"));
  }
  await ensureCalendarHorizon(env);
  const slots = buildUpcomingSlots(new Date(), 35);
  if (!slots.length) return { total: 0, synced: 0, pending: 0, errors: 0 };
  const rows = await requireDb(env)
    .prepare(
      `SELECT id, class_date, class_type, class_time, status, google_calendar_event_id
       FROM class_sessions WHERE class_date >= ? AND class_date <= ?
       ORDER BY class_date ASC, class_time ASC`,
    )
    .bind(slots[0].date, slots[slots.length - 1].date)
    .all<CalendarSessionRow>();
  return syncRows(env, rows.results);
}

export async function syncCalendarSession(
  env: RuntimeEnv,
  sessionId: string,
): Promise<CalendarSyncResult> {
  if (!isCalendarConfigured(env)) throw new AdminDiagnosticError(adminDiagnostic("calendarNotConfigured"));
  const row = await requireDb(env)
    .prepare(
      `SELECT id, class_date, class_type, class_time, status, google_calendar_event_id
       FROM class_sessions WHERE id = ?`,
    )
    .bind(sessionId)
    .first<CalendarSessionRow>();
  if (!row) throw new AdminDiagnosticError(adminDiagnostic("calendarClassNotFound"));
  await requireDb(env)
    .prepare(
      `UPDATE class_sessions SET calendar_sync_status = 'pending',
       calendar_last_error = NULL, updated_at = ? WHERE id = ?`,
    )
    .bind(Date.now(), sessionId)
    .run();
  return syncRows(env, [row]);
}
