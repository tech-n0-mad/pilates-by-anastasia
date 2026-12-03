import { dateLocale, messages, type Locale } from "@/messages";
import { getAdminLocale } from "@/lib/admin-locale";
import { adminMessages } from "@/messages/admin";
import { AdminLanguage } from "@/app/admin/AdminLanguage";
import { env } from "cloudflare:workers";
import Link from "next/link";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { AdminNavigation } from "@/app/admin/AdminNavigation";
import { AdminBrand } from "@/app/admin/AdminBrand";
import { AdminToast } from "@/app/admin/AdminToast";
import { actionMessage, actionTone } from "@/lib/admin-feedback";
import { type AttendanceStatus, type ClassSessionStatus } from "@/lib/class-sessions";
import type { CalendarSyncStatus } from "@/lib/calendar-sync";
import type { RuntimeEnv } from "@/lib/runtime-env";
import {
  buildUpcomingSlots,
  formatClassDate,
  getSessionId,
  type ClassType,
  type ScheduleSlot,
} from "@/lib/schedule";

export const dynamic = "force-dynamic";

type BookingRow = {
  identity_key: string;
  attendee_name: string;
  attendee_email: string | null;
  telegram_user_id: string | null;
  class_date: string;
  class_type: ClassType;
  status: "booked" | "cancelled";
  attendance_status: AttendanceStatus;
};

type ClassSessionRow = {
  id: string;
  status: ClassSessionStatus;
  cancellation_note: string | null;
  calendar_sync_status: CalendarSyncStatus;
  calendar_last_error: string | null;
};

type AdminSearchParams = { action?: string };

function warsawToday(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function monthLabel(date: string, locale: Locale): string {
  const [year, month] = date.split("-").map(Number);
  const label = new Intl.DateTimeFormat(dateLocale[locale], {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1))).replace(/ г\.$/u, "");
  return `${label.slice(0, 1).toLocaleUpperCase(locale)}${label.slice(1)}`;
}

async function AdminContent({ params }: { params: AdminSearchParams }) {
  const locale = await getAdminLocale();
  const copy = adminMessages[locale];
  const user = await requireChatGPTUser("/admin");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <p className="eyebrow">{copy.protectedArea}</p>
          <h1>{copy.accessDenied}</h1>
          <p>{copy.scheduleDenied}</p>
          <a href={chatGPTSignOutPath("/admin")}>{copy.signOutAccount}</a>
        </section>
      </main>
    );
  }

  const [bookingResult, sessionResult, failedResult] = await Promise.all([
    runtimeEnv.DB.prepare(
      `SELECT identity_key, attendee_name, attendee_email, telegram_user_id,
       class_date, class_type, status, attendance_status
       FROM bookings ORDER BY class_date ASC`,
    ).all<BookingRow>(),
    runtimeEnv.DB.prepare(
      `SELECT id, status, cancellation_note, calendar_sync_status, calendar_last_error
       FROM class_sessions`,
    ).all<ClassSessionRow>(),
    runtimeEnv.DB.prepare(
      `SELECT COUNT(*) AS count FROM notification_outbox WHERE status = 'failed'`,
    ).first<{ count: number }>(),
  ]);

  const today = warsawToday();
  const allBookings = bookingResult.results;
  const sessionOverrides = new Map(sessionResult.results.map((row) => [row.id, row]));
  const slotsById = new Map<string, Pick<ScheduleSlot, "date" | "time" | "classType">>();
  for (const slot of buildUpcomingSlots()) slotsById.set(getSessionId(slot.date, slot.classType), slot);
  for (const booking of allBookings) {
    const id = getSessionId(booking.class_date, booking.class_type);
    if (!slotsById.has(id)) slotsById.set(id, {
      date: booking.class_date,
      time: booking.class_type === "beginner" ? "19:00" : "09:00",
      classType: booking.class_type,
    });
  }

  const sessionSummary = [...slotsById.entries()].map(([id, slot]) => {
    const bookings = allBookings.filter(
      (booking) => booking.class_date === slot.date && booking.class_type === slot.classType,
    );
    const active = bookings.filter((booking) => booking.status === "booked");
    return {
      id,
      slot,
      status: sessionOverrides.get(id)?.status ?? "scheduled",
      calendarSyncStatus: sessionOverrides.get(id)?.calendar_sync_status ?? "pending",
      booked: active.length,
      cancelled: bookings.length - active.length,
      attended: active.filter((booking) => booking.attendance_status === "attended").length,
      noShow: active.filter((booking) => booking.attendance_status === "no_show").length,
      unmarked: active.filter((booking) => booking.attendance_status === "unmarked").length,
    };
  });
  const upcomingSessions = sessionSummary
    .filter((session) => session.slot.date >= today)
    .sort((a, b) => a.slot.date.localeCompare(b.slot.date));
  const recentPastSessions = sessionSummary
    .filter((session) => session.slot.date < today && session.booked + session.cancelled > 0)
    .sort((a, b) => b.slot.date.localeCompare(a.slot.date))
    .slice(0, 16);
  const monthGroups = new Map<string, typeof upcomingSessions>();
  for (const session of upcomingSessions) {
    const key = session.slot.date.slice(0, 7);
    monthGroups.set(key, [...(monthGroups.get(key) ?? []), session]);
  }

  const completedSessionIds = new Set(
    allBookings
      .filter(
        (booking) =>
          booking.class_date < today &&
          booking.status === "booked" &&
          booking.attendance_status !== "unmarked",
      )
      .map((booking) => getSessionId(booking.class_date, booking.class_type)),
  );
  const totalBookings = allBookings.length;
  const cancelledBookings = allBookings.filter((booking) => booking.status === "cancelled").length;
  const participantAttendance = [...allBookings
    .filter(
      (booking) =>
        booking.class_date < today &&
        booking.status === "booked" &&
        booking.attendance_status !== "unmarked",
    )
    .reduce((participants, booking) => {
      const current = participants.get(booking.identity_key) ?? {
        name: booking.attendee_name,
        contact: booking.attendee_email ?? `Telegram ID ${booking.telegram_user_id}`,
        attended: 0,
        noShow: 0,
      };
      if (booking.attendance_status === "attended") current.attended += 1;
      if (booking.attendance_status === "no_show") current.noShow += 1;
      participants.set(booking.identity_key, current);
      return participants;
    }, new Map<string, { name: string; contact: string; attended: number; noShow: number }>())
    .values()]
    .sort((left, right) => right.noShow - left.noShow || right.attended - left.attended || left.name.localeCompare(right.name, locale));
  const failedDeliveries = Number(failedResult?.count ?? 0);
  const notice = actionMessage(locale, params.action);

  return (
    <main className="adminShell">
      <header className="adminHeader adminHeaderWithNavigation">
        <div>
          <AdminBrand copy={copy} />
          <h1>{copy.schedule}</h1>
          <AdminNavigation copy={copy} active="schedule" failedDeliveries={failedDeliveries} />
        </div>
        <div className="adminAccount"><AdminLanguage locale={locale} label={copy.language} />
          <span>{user.email}</span>
          <a href={chatGPTSignOutPath("/")}>{copy.signOut}</a>
        </div>
      </header>

      <AdminToast message={notice} tone={actionTone(params.action)} />

      <section className="adminClasses" id="classes">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">{copy.next30Days}</p>
            <h2>{copy.upcomingClasses}</h2>
            <p className="adminSectionNote">{copy.scheduleWindow}</p>
          </div>
        </div>

        {[...monthGroups.entries()].map(([month, sessions]) => (
          <section className="adminMonthGroup" key={month} aria-labelledby={`month-${month}`}>
            <h3 id={`month-${month}`}>{monthLabel(`${month}-01`, locale)}</h3>
            <div className="adminClassGrid">
              {sessions.map((session) => (
                <Link className={`adminClassCard ${session.status}`} href={`/admin/classes/${session.id}`} key={session.id}>
                  <div>
                    <span>{formatClassDate(session.slot.date, dateLocale[locale])}</span>
                    <strong>{messages[locale].schedule.names[session.slot.classType]}</strong>
                    <small>{session.slot.time} · Europe/Warsaw</small>
                    <small className={`calendarState ${session.calendarSyncStatus}`}>
                      Calendar: {session.calendarSyncStatus === "synced"
                        ? copy.calendarSynced
                        : session.calendarSyncStatus === "error"
                          ? copy.error
                          : copy.calendarPending}
                    </small>
                  </div>
                  <div className="adminClassCounts">
                    <span><b>{session.booked}</b> {copy.bookedCount}</span>
                    <span><b>{session.cancelled}</b> {copy.cancelledCount}</span>
                  </div>
                  <span className={`statusBadge ${session.status}`}>
                    {session.status === "cancelled" ? copy.classCancelled : copy.openClass}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </section>

      {recentPastSessions.length > 0 && (
        <section className="adminClasses pastClasses">
          <div className="adminSectionHead">
            <div>
              <p className="adminKicker">{copy.attendanceKicker}</p>
              <h2>{copy.recentClasses}</h2>
            </div>
          </div>
          <div className="adminClassGrid">
            {recentPastSessions.map((session) => (
              <Link className="adminClassCard" href={`/admin/classes/${session.id}`} key={session.id}>
                <div>
                  <span>{formatClassDate(session.slot.date, dateLocale[locale])}</span>
                  <strong>{messages[locale].schedule.names[session.slot.classType]}</strong>
                  <small>{session.slot.time} · Europe/Warsaw</small>
                </div>
                <div className="adminClassCounts">
                  <span><b>{session.attended}</b> {copy.attendedCount}</span>
                  <span><b>{session.noShow}</b> {copy.noShowCount}</span>
                  <span><b>{session.unmarked}</b> {copy.unmarkedCount}</span>
                </div>
                <span className="statusBadge past">{copy.openAttendance}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="adminBookings participantAttendance">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">{copy.historyKicker}</p>
            <h2>{copy.participantAttendance}</h2>
            <p className="adminSectionNote">{copy.historyNote}</p>
          </div>
        </div>
        {participantAttendance.length ? (
          <div className="adminTableWrap">
            <table className="adminTable participantAttendanceTable">
              <thead><tr><th>{copy.participant}</th><th>{copy.contact}</th><th>{copy.attended}</th><th>{copy.noShow}</th></tr></thead>
              <tbody>
                {participantAttendance.map((participant) => (
                  <tr key={participant.contact}>
                    <td><strong>{participant.name}</strong></td>
                    <td>{participant.contact}</td>
                    <td><span className="attendanceBadge attended">{participant.attended}</span></td>
                    <td><span className="attendanceBadge no_show">{participant.noShow}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="adminMuted">{copy.noHistory}</p>}
      </section>

      <details className="adminSummary">
        <summary>{copy.projectSummary}</summary>
        <div>
          <span>{copy.totalBookings} <b>{totalBookings}</b></span>
          <span>{copy.cancelledBookings} <b>{cancelledBookings}</b></span>
          <span>{copy.classesWithAttendance} <b>{completedSessionIds.size}</b></span>
        </div>
      </details>
    </main>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  return <AdminContent params={await searchParams} />;
}
