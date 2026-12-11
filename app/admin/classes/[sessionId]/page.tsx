import { formatAdminDiagnostic } from "@/lib/admin-diagnostic";
import { dateLocale, messages } from "@/messages";
import { getAdminLocale } from "@/lib/admin-locale";
import { adminMessages } from "@/messages/admin";
import { AdminLanguage } from "@/app/admin/AdminLanguage";
import { env } from "cloudflare:workers";
import Link from "next/link";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { AdminNavigation } from "@/app/admin/AdminNavigation";
import { AdminBrand } from "@/app/admin/AdminBrand";
import { AdminToast } from "@/app/admin/AdminToast";
import { AttendanceManager } from "@/app/admin/classes/[sessionId]/AttendanceManager";
import { actionMessage, actionTone } from "@/lib/admin-feedback";
import {
  hasSessionEnded,
  parseSessionId,
  type AttendanceStatus,
  type ClassSessionStatus,
} from "@/lib/class-sessions";
import { isCalendarConfigured, type RuntimeEnv } from "@/lib/runtime-env";
import type { CalendarSyncStatus } from "@/lib/calendar-sync";
import { formatClassDate, getWarsawDateTime } from "@/lib/schedule";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<{ action?: string }>;
};

type BookingRow = {
  id: string;
  source: "email" | "telegram";
  attendee_name: string;
  attendee_email: string | null;
  telegram_user_id: string | null;
  status: "booked" | "cancelled";
  cancellation_kind: "participant" | "admin" | "class" | null;
  attendance_status: AttendanceStatus;
};

async function ClassSessionContent({
  sessionId,
  action,
}: {
  sessionId: string;
  action?: string;
}) {
  const locale = await getAdminLocale();
  const copy = adminMessages[locale];
  const user = await requireChatGPTUser(`/admin/classes/${sessionId}`);
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <p className="eyebrow">{copy.protectedArea}</p>
          <h1>{copy.accessDenied}</h1>
          <p>{copy.classesDenied}</p>
          <a href={chatGPTSignOutPath("/")}>{copy.signOutAccount}</a>
        </section>
      </main>
    );
  }

  const parsed = parseSessionId(sessionId);
  if (!parsed) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <h1>{copy.classNotFound}</h1>
          <Link href="/admin">{copy.backToAdmin}</Link>
        </section>
      </main>
    );
  }
  const classTime = parsed.classType === "beginner" ? "19:00" : "09:00";
  const [session, bookingsResult, failedResult] = await Promise.all([
    runtimeEnv.DB.prepare(
      `SELECT status, cancellation_note, calendar_sync_status,
       calendar_last_error, meet_url, calendar_synced_at
       FROM class_sessions WHERE id = ?`,
    )
      .bind(sessionId)
      .first<{
        status: ClassSessionStatus;
        cancellation_note: string | null;
        calendar_sync_status: CalendarSyncStatus;
        calendar_last_error: string | null;
        meet_url: string | null;
        calendar_synced_at: number | null;
      }>(),
    runtimeEnv.DB.prepare(
      `SELECT id, source, attendee_name, attendee_email, telegram_user_id,
       status, cancellation_kind, attendance_status
       FROM bookings
       WHERE session_id = ? OR (class_date = ? AND class_type = ?)
       ORDER BY status ASC, attendee_name ASC`,
    )
      .bind(sessionId, parsed.classDate, parsed.classType)
      .all<BookingRow>(),
    runtimeEnv.DB.prepare(
      `SELECT COUNT(*) AS count FROM notification_outbox WHERE status = 'failed'`,
    ).first<{ count: number }>(),
  ]);

  const bookings = bookingsResult.results;
  const sessionStatus = session?.status ?? "scheduled";
  const now = new Date();
  const ended = hasSessionEnded(parsed.classDate, classTime, now);
  const [today, time] = getWarsawDateTime(now);
  const canCancelBooking = parsed.classDate > today || (parsed.classDate === today && classTime > time);
  const notice = actionMessage(locale, action);
  const calendarStatus = session?.calendar_sync_status ?? "pending";
  const calendarConfigured = isCalendarConfigured(runtimeEnv);
  const failedDeliveries = Number(failedResult?.count ?? 0);

  return (
    <main className="adminShell">
      <header className="adminHeader classSessionHeader adminHeaderWithNavigation">
        <div>
          <AdminBrand copy={copy} />
          <Link className="adminBackLink" href="/admin">{copy.allClasses}</Link>
          <h1>{messages[locale].schedule.names[parsed.classType]}</h1>
          <p className="classSessionDate">
            {formatClassDate(parsed.classDate, dateLocale[locale])} · {classTime} · Europe/Warsaw
          </p>
          <AdminNavigation copy={copy} active="schedule" failedDeliveries={failedDeliveries} />
        </div>
        <div className="adminAccount"><AdminLanguage locale={locale} label={copy.language} />
          <span>{user.email}</span>
          <a href={chatGPTSignOutPath("/")}>{copy.signOut}</a>
        </div>
      </header>

      <AdminToast message={notice} tone={actionTone(action)} />

      {!ended && <section
        className={`adminIntegration ${calendarStatus === "error" ? "attention" : "connected"}`}
      >
        <div className="adminIntegrationHead">
          <div>
            <p className="adminKicker">GOOGLE CALENDAR</p>
            <h2>{copy.calendarMeet}</h2>
          </div>
          <span className={`integrationBadge ${calendarStatus === "synced" ? "connected" : "attention"}`}>
            {calendarStatus === "synced"
              ? copy.calendarSynced
              : calendarStatus === "error"
                ? copy.error
                : copy.calendarPending}
          </span>
        </div>
        {sessionStatus === "cancelled" && calendarStatus === "synced" ? (
          <p>{copy.calendarEventRemoved}</p>
        ) : (
          <>
            {session?.meet_url && (
              <p>
                <a href={session.meet_url} target="_blank" rel="noreferrer">
                  {copy.openMeet} <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span>
                </a>
              </p>
            )}
          </>
        )}
        {session?.calendar_last_error && (
          <p className="integrationError">{formatAdminDiagnostic(session.calendar_last_error, locale)}</p>
        )}
        {calendarConfigured ? (
          <form action="/api/admin/calendar/sync" method="post">
            <input type="hidden" name="session_id" value={sessionId} />
            <button className="button secondary" type="submit">
              {calendarStatus === "error" ? copy.retrySync : copy.resync}
            </button>
          </form>
        ) : (
          <p>{copy.calendarFallback}</p>
        )}
      </section>}

      {sessionStatus === "cancelled" ? (
        <section className="adminNotice classCancelledNotice">
          <h2>{copy.classCancelled}</h2>
          {session?.cancellation_note && <p>{session.cancellation_note}</p>}
          <p>{copy.classCancelledNote}</p>
        </section>
      ) : !ended ? (
        <section className="classSessionActions">
          <div>
            <p className="adminKicker">{copy.messagingKicker}</p>
            <h2>{copy.beforeClass}</h2>
            <p>{copy.individualReminderNote}</p>
          </div>
          <details className="classCancelPanel">
            <summary>{copy.cancelClass}</summary>
            <form action="/api/admin/classes/cancel" method="post">
              <input type="hidden" name="session_id" value={sessionId} />
              <label>
                <span>{copy.cancellationReason}</span>
                <textarea
                  name="cancellation_note"
                  maxLength={500}
                  rows={4}
                  placeholder={copy.cancellationExample}
                />
              </label>
              <p>{copy.cancelClassNote}</p>
              <button className="adminDangerButton" type="submit">
                {copy.confirmClassCancellation}
              </button>
            </form>
          </details>
        </section>
      ) : null}

      <AttendanceManager copy={copy} sessionId={sessionId} bookings={bookings} ended={ended} canCancelBooking={canCancelBooking} sessionStatus={sessionStatus} />
    </main>
  );
}

export default async function ClassSessionPage({ params, searchParams }: PageProps) {
  const [{ sessionId }, query] = await Promise.all([params, searchParams]);
  return <ClassSessionContent sessionId={sessionId} action={query.action} />;
}
