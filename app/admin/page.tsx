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
  getClassTitle,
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

function slotFromBooking(booking: BookingRow): ScheduleSlot {
  return {
    date: booking.class_date,
    day: booking.class_type === "beginner" ? "ВТ" : "СБ",
    time: booking.class_type === "beginner" ? "19:00" : "09:00",
    classType: booking.class_type,
    level: booking.class_type === "beginner" ? "Для начинающих" : "Для продолжающих",
    title: getClassTitle(booking.class_type),
  };
}

function monthLabel(date: string): string {
  const [year, month] = date.split("-").map(Number);
  const label = new Intl.DateTimeFormat("ru-RU", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, 1))).replace(/ г\.$/u, "");
  return `${label.slice(0, 1).toLocaleUpperCase("ru-RU")}${label.slice(1)}`;
}

async function AdminContent({ params }: { params: AdminSearchParams }) {
  const user = await requireChatGPTUser("/admin");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <p className="eyebrow">ЗАЩИЩЁННЫЙ РАЗДЕЛ</p>
          <h1>Нет доступа</h1>
          <p>Этот аккаунт не имеет доступа к админке.</p>
          <a href={chatGPTSignOutPath("/admin")}>Выйти из аккаунта</a>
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
  const slotsById = new Map<string, ScheduleSlot>();
  for (const slot of buildUpcomingSlots()) slotsById.set(getSessionId(slot.date, slot.classType), slot);
  for (const booking of allBookings) {
    const id = getSessionId(booking.class_date, booking.class_type);
    if (!slotsById.has(id)) slotsById.set(id, slotFromBooking(booking));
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
    .sort((left, right) => right.noShow - left.noShow || right.attended - left.attended || left.name.localeCompare(right.name, "ru"));
  const failedDeliveries = Number(failedResult?.count ?? 0);
  const notice = actionMessage(params.action);

  return (
    <main className="adminShell">
      <header className="adminHeader adminHeaderWithNavigation">
        <div>
          <AdminBrand />
          <h1>Расписание</h1>
          <AdminNavigation active="schedule" failedDeliveries={failedDeliveries} />
        </div>
        <div className="adminAccount">
          <span>{user.email}</span>
          <a href={chatGPTSignOutPath("/")}>Выйти</a>
        </div>
      </header>

      <AdminToast message={notice} tone={actionTone(params.action)} />

      <section className="adminClasses" id="classes">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">СЛЕДУЮЩИЕ 30 ДНЕЙ</p>
            <h2>Ближайшие занятия</h2>
            <p className="adminSectionNote">Окно расписания обновляется автоматически по времени Europe/Warsaw.</p>
          </div>
        </div>

        {[...monthGroups.entries()].map(([month, sessions]) => (
          <section className="adminMonthGroup" key={month} aria-labelledby={`month-${month}`}>
            <h3 id={`month-${month}`}>{monthLabel(`${month}-01`)}</h3>
            <div className="adminClassGrid">
              {sessions.map((session) => (
                <Link className={`adminClassCard ${session.status}`} href={`/admin/classes/${session.id}`} key={session.id}>
                  <div>
                    <span>{formatClassDate(session.slot.date)}</span>
                    <strong>{getClassTitle(session.slot.classType)}</strong>
                    <small>{session.slot.time} · Europe/Warsaw</small>
                    <small className={`calendarState ${session.calendarSyncStatus}`}>
                      Calendar: {session.calendarSyncStatus === "synced"
                        ? "синхронизировано"
                        : session.calendarSyncStatus === "error"
                          ? "ошибка"
                          : "ожидает"}
                    </small>
                  </div>
                  <div className="adminClassCounts">
                    <span><b>{session.booked}</b> записано</span>
                    <span><b>{session.cancelled}</b> отменено</span>
                  </div>
                  <span className={`statusBadge ${session.status}`}>
                    {session.status === "cancelled" ? "Занятие отменено" : "Открыть →"}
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
              <p className="adminKicker">ПОСЕЩАЕМОСТЬ</p>
              <h2>Недавние занятия</h2>
            </div>
          </div>
          <div className="adminClassGrid">
            {recentPastSessions.map((session) => (
              <Link className="adminClassCard" href={`/admin/classes/${session.id}`} key={session.id}>
                <div>
                  <span>{formatClassDate(session.slot.date)}</span>
                  <strong>{getClassTitle(session.slot.classType)}</strong>
                  <small>{session.slot.time}</small>
                </div>
                <div className="adminClassCounts">
                  <span><b>{session.attended}</b> пришло</span>
                  <span><b>{session.noShow}</b> не пришло</span>
                  <span><b>{session.unmarked}</b> не отмечено</span>
                </div>
                <span className="statusBadge past">Посещаемость →</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="adminBookings participantAttendance">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">ИСТОРИЯ ПОСЕЩАЕМОСТИ</p>
            <h2>Посещаемость участников</h2>
            <p className="adminSectionNote">Учитываются только вручную отмеченные записи прошедших занятий.</p>
          </div>
        </div>
        {participantAttendance.length ? (
          <div className="adminTableWrap">
            <table className="adminTable participantAttendanceTable">
              <thead><tr><th>Участник</th><th>Контакт / ID</th><th>Пришёл</th><th>Не пришёл</th></tr></thead>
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
        ) : <p className="adminMuted">Здесь появится история после первой вручную отмеченной посещаемости.</p>}
      </section>

      <details className="adminSummary">
        <summary>Опыт проекта</summary>
        <div>
          <span>Всего записей <b>{totalBookings}</b></span>
          <span>Отменённые записи <b>{cancelledBookings}</b></span>
          <span>Занятия с посещаемостью <b>{completedSessionIds.size}</b></span>
        </div>
      </details>
    </main>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<AdminSearchParams> }) {
  return <AdminContent params={await searchParams} />;
}
