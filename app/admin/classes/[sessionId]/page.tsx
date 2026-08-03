import { env } from "cloudflare:workers";
import Link from "next/link";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import {
  hasSessionEnded,
  parseSessionId,
  type AttendanceStatus,
  type ClassSessionStatus,
} from "@/lib/class-sessions";
import { isCalendarConfigured, type RuntimeEnv } from "@/lib/runtime-env";
import type { CalendarSyncStatus } from "@/lib/calendar-sync";
import { formatClassDate, getClassTitle } from "@/lib/schedule";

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

function actionMessage(action?: string): string | null {
  if (action === "class_cancelled") {
    return "Занятие отменено, участники получили уведомления.";
  }
  if (action === "class_already_cancelled") return "Занятие уже было отменено.";
  if (action === "attendance_updated") return "Посещаемость сохранена.";
  if (action === "attendance_too_early") {
    return "Посещаемость можно отметить после завершения занятия.";
  }
  if (action === "reminder_queued") return "Напоминание отправлено.";
  if (action === "cancelled") return "Запись участника отменена.";
  if (action === "retried") return "Повторная отправка выполнена.";
  if (action === "calendar_synced") return "Занятие синхронизировано с Google Calendar.";
  if (action === "calendar_pending") {
    return "Событие создано. Google Meet ещё готовится — повторите синхронизацию чуть позже.";
  }
  if (action === "calendar_error") return "Синхронизация не удалась. Причина указана ниже.";
  if (action === "calendar_not_configured") return "Google Calendar ещё не настроен полностью.";
  return null;
}

function actionTone(action?: string): "success" | "error" {
  return action === "calendar_error" || action === "calendar_not_configured"
    ? "error"
    : "success";
}

function attendanceLabel(value: AttendanceStatus): string {
  if (value === "attended") return "Пришёл";
  if (value === "no_show") return "Не пришёл";
  return "Не отмечено";
}

async function ClassSessionContent({
  sessionId,
  action,
}: {
  sessionId: string;
  action?: string;
}) {
  const user = await requireChatGPTUser(`/admin/classes/${sessionId}`);
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <p className="eyebrow">ЗАЩИЩЁННЫЙ РАЗДЕЛ</p>
          <h1>Нет доступа</h1>
          <p>Этот аккаунт не имеет доступа к управлению занятиями.</p>
          <a href={chatGPTSignOutPath("/")}>Выйти из аккаунта</a>
        </section>
      </main>
    );
  }

  const parsed = parseSessionId(sessionId);
  if (!parsed) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <h1>Занятие не найдено</h1>
          <Link href="/admin">Вернуться в админку</Link>
        </section>
      </main>
    );
  }
  const classTime = parsed.classType === "beginner" ? "19:00" : "09:00";
  const [session, bookingsResult] = await Promise.all([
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
  ]);

  const bookings = bookingsResult.results;
  const active = bookings.filter((booking) => booking.status === "booked");
  const cancelled = bookings.filter((booking) => booking.status === "cancelled");
  const attended = active.filter(
    (booking) => booking.attendance_status === "attended",
  ).length;
  const noShow = active.filter(
    (booking) => booking.attendance_status === "no_show",
  ).length;
  const unmarked = active.filter(
    (booking) => booking.attendance_status === "unmarked",
  ).length;
  const sessionStatus = session?.status ?? "scheduled";
  const ended = hasSessionEnded(parsed.classDate, classTime);
  const notice = actionMessage(action);
  const calendarStatus = session?.calendar_sync_status ?? "pending";
  const calendarConfigured = isCalendarConfigured(runtimeEnv);

  return (
    <main className="adminShell">
      <header className="adminHeader classSessionHeader">
        <div>
          <Link className="adminBackLink" href="/admin">← Все занятия</Link>
          <p className="eyebrow">УПРАВЛЕНИЕ ЗАНЯТИЕМ</p>
          <h1>{getClassTitle(parsed.classType)}</h1>
          <p className="classSessionDate">
            {formatClassDate(parsed.classDate)} · {classTime} · Europe/Warsaw
          </p>
        </div>
        <div className="adminAccount">
          <span>{user.email}</span>
          <a href={chatGPTSignOutPath("/")}>Выйти</a>
        </div>
      </header>

      {notice && (
        <p className={`adminToast ${actionTone(action)}`} role="status" aria-live="polite">
          {notice}
        </p>
      )}

      <section className="adminStats" aria-label="Сводка занятия">
        <article><span>Записано</span><strong>{active.length}</strong></article>
        <article><span>Пришло</span><strong>{attended}</strong></article>
        <article><span>Не пришло</span><strong>{noShow}</strong></article>
        <article><span>Отменено</span><strong>{cancelled.length}</strong></article>
        <article><span>Не отмечено</span><strong>{unmarked}</strong></article>
      </section>

      <section
        className={`adminIntegration ${calendarStatus === "error" ? "attention" : "connected"}`}
      >
        <div className="adminIntegrationHead">
          <div>
            <p className="adminKicker">GOOGLE CALENDAR</p>
            <h2>Google Calendar и Meet</h2>
          </div>
          <span className={`integrationBadge ${calendarStatus === "synced" ? "connected" : "attention"}`}>
            {calendarStatus === "synced"
              ? "Синхронизировано"
              : calendarStatus === "error"
                ? "Ошибка"
                : "Ожидает"}
          </span>
        </div>
        {sessionStatus === "cancelled" && calendarStatus === "synced" ? (
          <p>Событие удалено из календаря.</p>
        ) : (
          <>
            {session?.meet_url && (
              <p>
                <a href={session.meet_url} target="_blank" rel="noreferrer">
                  Открыть Google Meet ↗
                </a>
              </p>
            )}
          </>
        )}
        {session?.calendar_last_error && (
          <p className="integrationError">{session.calendar_last_error}</p>
        )}
        {calendarConfigured ? (
          <form action="/api/admin/calendar/sync" method="post">
            <input type="hidden" name="session_id" value={sessionId} />
            <button className="button secondary" type="submit">
              {calendarStatus === "error" ? "Повторить синхронизацию" : "Синхронизировать заново"}
            </button>
          </form>
        ) : (
          <p>Интеграция ещё не настроена; используется резервная Meet-ссылка.</p>
        )}
      </section>

      {sessionStatus === "cancelled" ? (
        <section className="adminNotice classCancelledNotice">
          <h2>Занятие отменено</h2>
          {session?.cancellation_note && <p>{session.cancellation_note}</p>}
          <p>Новые записи закрыты, активные участники уведомлены.</p>
        </section>
      ) : !ended ? (
        <section className="classSessionActions">
          <div>
            <p className="adminKicker">РАССЫЛКА</p>
            <h2>Действия до занятия</h2>
            <p>Можно отправить напоминания отдельным участникам в таблице ниже.</p>
          </div>
          <details className="classCancelPanel">
            <summary>Отменить всё занятие</summary>
            <form action="/api/admin/classes/cancel" method="post">
              <input type="hidden" name="session_id" value={sessionId} />
              <label>
                <span>Причина или пояснение — необязательно</span>
                <textarea
                  name="cancellation_note"
                  maxLength={500}
                  rows={4}
                  placeholder="Например: занятие отменено по личным обстоятельствам."
                />
              </label>
              <p>Все активные записи будут отменены, участники получат уведомления.</p>
              <button className="adminDangerButton" type="submit">
                Подтвердить отмену занятия
              </button>
            </form>
          </details>
        </section>
      ) : (
        <section className="classSessionActions">
          <div>
            <p className="adminKicker">ПОСЕЩАЕМОСТЬ</p>
            <h2>Отметить участников</h2>
            <p>Сначала можно отметить всех, затем изменить отсутствующих.</p>
          </div>
          <form action="/api/admin/classes/attendance" method="post">
            <input type="hidden" name="session_id" value={sessionId} />
            <input type="hidden" name="mode" value="all_attended" />
            <button className="button primary" type="submit">
              Отметить всех пришедшими
            </button>
          </form>
        </section>
      )}

      <section className="adminBookings">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">УЧАСТНИКИ</p>
            <h2>Список занятия</h2>
          </div>
          <span>{bookings.length}</span>
        </div>
        <div className="adminTableWrap">
          <table className="adminTable classSessionTable">
            <thead>
              <tr>
                <th>Участник</th>
                <th>Источник</th>
                <th>Запись</th>
                <th>Посещаемость</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td>
                    <strong>{booking.attendee_name}</strong>
                    <small>
                      {booking.attendee_email ?? `Telegram ID ${booking.telegram_user_id}`}
                    </small>
                  </td>
                  <td>
                    <span className="sourceBadge">
                      {booking.source === "telegram" ? "Telegram" : "Email"}
                    </span>
                  </td>
                  <td>
                    <span className={`statusBadge ${booking.status}`}>
                      {booking.status === "booked" ? "Записан" : "Отменено"}
                    </span>
                    {booking.cancellation_kind && (
                      <small>
                        {booking.cancellation_kind === "class"
                          ? "Отмена занятия"
                          : booking.cancellation_kind === "admin"
                            ? "Администратором"
                            : "Участником"}
                      </small>
                    )}
                  </td>
                  <td>
                    {booking.status === "cancelled" ? (
                      <span className="adminMuted">Не учитывается</span>
                    ) : (
                      <span className={`attendanceBadge ${booking.attendance_status}`}>
                        {attendanceLabel(booking.attendance_status)}
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="adminRowActions">
                      {booking.status === "booked" && !ended && (
                        <>
                          <form action="/api/admin/bookings/remind" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <input type="hidden" name="session_id" value={sessionId} />
                            <button className="adminTextButton" type="submit">
                              Отправить напоминание
                            </button>
                          </form>
                          <form action="/api/admin/bookings/cancel" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <input type="hidden" name="session_id" value={sessionId} />
                            <button className="adminTextButton" type="submit">
                              Отменить запись
                            </button>
                          </form>
                        </>
                      )}
                      {booking.status === "booked" && ended && (
                        <form
                          className="attendanceActions"
                          action="/api/admin/classes/attendance"
                          method="post"
                        >
                          <input type="hidden" name="session_id" value={sessionId} />
                          <input type="hidden" name="booking_id" value={booking.id} />
                          <button
                            className="adminTextButton"
                            name="attendance"
                            value="attended"
                            type="submit"
                          >
                            Пришёл
                          </button>
                          <button
                            className="adminTextButton"
                            name="attendance"
                            value="no_show"
                            type="submit"
                          >
                            Не пришёл
                          </button>
                        </form>
                      )}
                      {booking.status === "cancelled" && <span className="adminMuted">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {!bookings.length && (
                <tr>
                  <td colSpan={5}>
                    <p className="adminMuted">На это занятие пока никто не записан.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export default async function ClassSessionPage({ params, searchParams }: PageProps) {
  const [{ sessionId }, query] = await Promise.all([params, searchParams]);
  return <ClassSessionContent sessionId={sessionId} action={query.action} />;
}
