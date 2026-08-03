import { env } from "cloudflare:workers";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { type AttendanceStatus, type ClassSessionStatus } from "@/lib/class-sessions";
import {
  buildUpcomingSlots,
  formatClassDate,
  getSessionId,
  getClassTitle,
  type ClassType,
  type ScheduleSlot,
} from "@/lib/schedule";
import { getTelegramWebhookStatus } from "@/lib/telegram";
import {
  isCalendarConfigured,
  isCalendarEnabled,
  type RuntimeEnv,
} from "@/lib/runtime-env";
import type { CalendarSyncStatus } from "@/lib/calendar-sync";

export const dynamic = "force-dynamic";

type BookingRow = {
  id: string;
  source: "email" | "telegram";
  attendee_name: string;
  attendee_email: string | null;
  telegram_user_id: string | null;
  class_date: string;
  class_type: ClassType;
  class_time: string;
  status: "booked" | "cancelled";
  attendance_status: AttendanceStatus;
  created_at: number;
};

type ClassSessionRow = {
  id: string;
  status: ClassSessionStatus;
  cancellation_note: string | null;
  calendar_sync_status: CalendarSyncStatus;
  calendar_last_error: string | null;
  meet_url: string | null;
};

type DeliveryRow = {
  booking_id: string;
  channel: "email" | "telegram";
  template: string;
  status: "pending" | "processing" | "sent" | "failed";
  count: number;
};

type AdminSearchParams = {
  action?: string;
  date?: string;
  source?: string;
  telegram?: string;
  telegram_message?: string;
  view?: string;
};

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

function deliveryStates(rows: DeliveryRow[]) {
  return (["email", "telegram"] as const).flatMap((channel) => {
    const channelRows = rows.filter((row) => row.channel === channel);
    if (!channelRows.length) return [];
    const count = (status: DeliveryRow["status"]) =>
      channelRows
        .filter((row) => row.status === status)
        .reduce((sum, row) => sum + Number(row.count), 0);
    const total = channelRows.reduce((sum, row) => sum + Number(row.count), 0);
    const sent = count("sent");
    const failed = count("failed");
    const pending = count("pending") + count("processing");
    return [{
      channel,
      label: channel === "email" ? "Email" : "Telegram",
      text:
        failed > 0
          ? `${sent}/${total} доставлено · ошибок: ${failed}`
          : pending > 0
            ? `${sent}/${total} доставлено · в очереди: ${pending}`
            : `${sent}/${total} доставлено`,
      tone: failed > 0 ? "failed" : pending > 0 ? "pending" : "sent",
    }];
  });
}

function reminderState(rows: DeliveryRow[]) {
  const reminders = rows.filter((row) => row.template === "booking_reminder");
  const count = (status: DeliveryRow["status"]) =>
    reminders
      .filter((row) => row.status === status)
      .reduce((sum, row) => sum + Number(row.count), 0);
  const sent = count("sent");
  const failed = count("failed");
  const pending = count("pending") + count("processing");
  if (failed > 0) return { text: `Ошибка: ${failed}`, tone: "failed" };
  if (pending > 0) return { text: `В очереди: ${pending}`, tone: "pending" };
  if (sent > 0) return { text: sent > 1 ? `Отправлено: ${sent}` : "Отправлено", tone: "sent" };
  return { text: "Не отправлялось", tone: "empty" };
}

function actionMessage(action?: string): string | null {
  if (action === "cancelled") {
    return "Запись отменена. Уведомления участнику и администратору отправлены.";
  }
  if (action === "already_cancelled") return "Эта запись уже была отменена.";
  if (action === "retried") return "Повторная отправка выполнена.";
  if (action === "reminder_queued") return "Напоминание отправлено участнику.";
  if (action === "reminder_unavailable") {
    return "Напоминание нельзя отправить для этой записи.";
  }
  if (action === "calendar_synced") return "Google Calendar синхронизирован.";
  if (action === "calendar_pending") {
    return "События созданы. Google Meet ещё готовится для части занятий — повторите синхронизацию чуть позже.";
  }
  if (action === "calendar_error") {
    return "Часть событий не синхронизировалась. Ошибки показаны в блоке Google Calendar.";
  }
  if (action === "calendar_not_configured") {
    return "Google Calendar ещё не настроен полностью.";
  }
  return null;
}

function actionTone(action?: string): "success" | "error" {
  return action === "calendar_error" || action === "calendar_not_configured"
    ? "error"
    : "success";
}

async function AdminContent({ params }: { params: AdminSearchParams }) {
  const user = await requireChatGPTUser("/admin");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell">
        <section className="adminEmpty">
          <p className="eyebrow">ЗАЩИЩЁННЫЙ РАЗДЕЛ</p>
          <h1>Нет доступа</h1>
          <p>Администратор сайта ещё не настроен или этот аккаунт не входит в список доступа.</p>
          <a href={chatGPTSignOutPath("/admin")}>Выйти из аккаунта</a>
        </section>
      </main>
    );
  }

  const [bookingRows, deliveryRows, sessionRows, telegram] = await Promise.all([
    runtimeEnv.DB.prepare(
      `SELECT id, source, attendee_name, attendee_email, telegram_user_id,
       class_date, class_type, class_time, status, attendance_status, created_at
       FROM bookings ORDER BY class_date ASC, class_time ASC, created_at DESC LIMIT 300`,
    ).all<BookingRow>(),
    runtimeEnv.DB.prepare(
      `SELECT booking_id, channel, template, status, COUNT(*) AS count
       FROM notification_outbox WHERE booking_id IS NOT NULL
       GROUP BY booking_id, channel, template, status`,
    ).all<DeliveryRow>(),
    runtimeEnv.DB.prepare(
      `SELECT id, status, cancellation_note, calendar_sync_status,
       calendar_last_error, meet_url FROM class_sessions`,
    ).all<ClassSessionRow>(),
    getTelegramWebhookStatus(runtimeEnv),
  ]);

  const today = warsawToday();
  const allBookings = bookingRows.results;
  const sessionOverrides = new Map(sessionRows.results.map((row) => [row.id, row]));
  const slotsById = new Map<string, ScheduleSlot>();
  for (const slot of buildUpcomingSlots()) {
    slotsById.set(getSessionId(slot.date, slot.classType), slot);
  }
  for (const booking of allBookings) {
    const id = getSessionId(booking.class_date, booking.class_type);
    if (!slotsById.has(id)) {
      slotsById.set(id, {
        date: booking.class_date,
        day: booking.class_type === "beginner" ? "ВТ" : "СБ",
        time: booking.class_type === "beginner" ? "19:00" : "09:00",
        classType: booking.class_type,
        level:
          booking.class_type === "beginner"
            ? "Для начинающих"
            : "Для продолжающих",
        title: getClassTitle(booking.class_type),
      });
    }
  }
  const deliveryByBooking = new Map<string, DeliveryRow[]>();
  for (const row of deliveryRows.results) {
    const current = deliveryByBooking.get(row.booking_id) ?? [];
    current.push(row);
    deliveryByBooking.set(row.booking_id, current);
  }

  const view =
    params.view === "cancelled" || params.view === "past" || params.view === "all"
      ? params.view
      : "upcoming";
  const source =
    params.source === "email" || params.source === "telegram" ? params.source : "all";
  const date = /^\d{4}-\d{2}-\d{2}$/u.test(params.date ?? "") ? params.date : "";
  const visibleBookings = allBookings.filter((booking) => {
    if (source !== "all" && booking.source !== source) return false;
    if (date && booking.class_date !== date) return false;
    if (view === "cancelled") return booking.status === "cancelled";
    if (view === "past") return booking.status === "booked" && booking.class_date < today;
    if (view === "all") return true;
    return booking.status === "booked" && booking.class_date >= today;
  });

  const upcomingCount = allBookings.filter(
    (booking) => booking.status === "booked" && booking.class_date >= today,
  ).length;
  const pastCount = allBookings.filter(
    (booking) => booking.status === "booked" && booking.class_date < today,
  ).length;
  const cancelledCount = allBookings.filter(
    (booking) => booking.status === "cancelled",
  ).length;
  const failedCount = deliveryRows.results
    .filter((row) => row.status === "failed")
    .reduce((sum, row) => sum + Number(row.count), 0);
  const notice = actionMessage(params.action);
  const sessionSummary = [...slotsById.entries()].map(([id, slot]) => {
    const bookings = allBookings.filter(
      (booking) =>
        booking.class_date === slot.date && booking.class_type === slot.classType,
    );
    const active = bookings.filter((booking) => booking.status === "booked");
    return {
      id,
      slot,
      status: sessionOverrides.get(id)?.status ?? "scheduled",
      calendarSyncStatus: sessionOverrides.get(id)?.calendar_sync_status ?? "pending",
      calendarError: sessionOverrides.get(id)?.calendar_last_error ?? null,
      meetUrl: sessionOverrides.get(id)?.meet_url ?? null,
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

  const gmailReady = Boolean(
    runtimeEnv.GOOGLE_CLIENT_ID &&
      runtimeEnv.GOOGLE_CLIENT_SECRET &&
      runtimeEnv.GOOGLE_REFRESH_TOKEN &&
      runtimeEnv.NOTIFICATION_FROM_EMAIL,
  );
  const meetReady = Boolean(runtimeEnv.MEET_TUESDAY_URL && runtimeEnv.MEET_SATURDAY_URL);
  const calendarConfigured = isCalendarConfigured(runtimeEnv);
  const calendarEnabled = isCalendarEnabled(runtimeEnv);
  const calendarCounts = upcomingSessions.reduce(
    (counts, session) => {
      counts[session.calendarSyncStatus] += 1;
      return counts;
    },
    { synced: 0, pending: 0, error: 0 } as Record<CalendarSyncStatus, number>,
  );

  return (
    <main className="adminShell">
      <header className="adminHeader">
        <div>
          <p className="eyebrow">PILATES BY ANASTASIA</p>
          <h1>Занятия</h1>
        </div>
        <div className="adminAccount">
          <span>{user.email}</span>
          <a href={chatGPTSignOutPath("/")}>Выйти</a>
        </div>
      </header>

      <section className="adminStats" aria-label="Сводка записей">
        <article>
          <span>Предстоящие</span>
          <strong>{upcomingCount}</strong>
        </article>
        <article>
          <span>Отменённые</span>
          <strong>{cancelledCount}</strong>
        </article>
        <article>
          <span>Прошедшие</span>
          <strong>{pastCount}</strong>
        </article>
        <article className={failedCount ? "hasError" : undefined}>
          <span>Ошибки доставки</span>
          <strong>{failedCount}</strong>
        </article>
      </section>

      {notice && (
        <p className={`adminToast ${actionTone(params.action)}`} role="status" aria-live="polite">
          {notice}
        </p>
      )}

      <section className="adminClasses" id="classes">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">РАСПИСАНИЕ</p>
            <h2>Ближайшие занятия</h2>
          </div>
          <span>{upcomingSessions.length}</span>
        </div>
        <div className="adminClassGrid">
          {upcomingSessions.map((session) => (
            <a
              className={`adminClassCard ${session.status}`}
              href={`/admin/classes/${session.id}`}
              key={session.id}
            >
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
            </a>
          ))}
        </div>
      </section>

      {recentPastSessions.length > 0 && (
        <section className="adminClasses pastClasses">
          <div className="adminSectionHead">
            <div>
              <p className="adminKicker">ПОСЕЩАЕМОСТЬ</p>
              <h2>Прошедшие занятия</h2>
            </div>
          </div>
          <div className="adminClassGrid">
            {recentPastSessions.map((session) => (
              <a
                className="adminClassCard"
                href={`/admin/classes/${session.id}`}
                key={session.id}
              >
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
              </a>
            ))}
          </div>
        </section>
      )}

      {(!gmailReady || !meetReady) && (
        <section className="adminNotice" id="gmail-setup">
          <h2>Нужно завершить настройку</h2>
          {!gmailReady && <p>Gmail ещё не подключён. Записи сохраняются, а письма остаются в очереди.</p>}
          {!meetReady && <p>Добавьте две Google Meet-ссылки для вторника и субботы.</p>}
          <form action="/api/admin/outbox/retry" method="post">
            <button className="button primary" type="submit">Повторить отправку</button>
          </form>
        </section>
      )}

      <section
        className={`adminIntegration ${calendarConfigured ? "connected" : "attention"}`}
        id="calendar-setup"
      >
        <div className="adminIntegrationHead">
          <div>
            <p className="adminKicker">ИНТЕГРАЦИЯ</p>
            <h2>Google Calendar</h2>
          </div>
          <span className={`integrationBadge ${calendarConfigured ? "connected" : "attention"}`}>
            {!calendarConfigured
              ? "Нужно настроить"
              : calendarEnabled
                ? "Включён"
                : "Тестовый режим"}
          </span>
        </div>
        {calendarConfigured ? (
          <>
            <p>
              Синхронизировано: {calendarCounts.synced} · ожидает: {calendarCounts.pending} ·
              ошибок: {calendarCounts.error}.
            </p>
            {!calendarEnabled && (
              <p>
                Новые Meet-ссылки пока не отправляются клиентам. Сначала создайте и проверьте события,
                затем включите интеграцию.
              </p>
            )}
            {upcomingSessions.some((session) => session.calendarError) && (
              <p className="integrationError">
                Есть ошибки синхронизации. Откройте занятие, чтобы увидеть причину и повторить попытку.
              </p>
            )}
            <form action="/api/admin/calendar/sync" method="post">
              <button className="button primary" type="submit">
                Синхронизировать 35 дней
              </button>
            </form>
          </>
        ) : (
          <p>
            Добавьте ID календаря и заново подключите Google с разрешением на события. До этого
            продолжают работать две резервные Meet-ссылки.
          </p>
        )}
      </section>

      <section
        className={`adminIntegration ${telegram.connected ? "connected" : "attention"}`}
        id="telegram-setup"
      >
        <div className="adminIntegrationHead">
          <div>
            <p className="adminKicker">ИНТЕГРАЦИЯ</p>
            <h2>Telegram-бот</h2>
          </div>
          <span className={`integrationBadge ${telegram.connected ? "connected" : "attention"}`}>
            {telegram.connected ? "Подключён" : "Требует внимания"}
          </span>
        </div>

        {telegram.botUsername && <p className="integrationName">@{telegram.botUsername}</p>}
        {telegram.connected ? (
          <p>Webhook работает и принимает команды пользователей.</p>
        ) : telegram.configured ? (
          <p>Webhook отсутствует или указывает на другой адрес.</p>
        ) : (
          <p>Добавьте токен, имя бота и служебный секрет в настройках сайта.</p>
        )}
        {telegram.pendingUpdates > 0 && (
          <p>Ожидают обработки события: {telegram.pendingUpdates}.</p>
        )}
        {telegram.lastErrorMessage && (
          <p className="integrationError">Последняя ошибка Telegram: {telegram.lastErrorMessage}</p>
        )}
        {telegram.checkError && (
          <p className="integrationError">Проверка недоступна: {telegram.checkError}</p>
        )}
        {params.telegram === "error" && (
          <p className="integrationError">
            Не удалось переподключить: {params.telegram_message ?? "неизвестная ошибка"}.
          </p>
        )}
        {telegram.configured && (
          <form action="/api/admin/telegram/webhook" method="post">
            <button
              className={`button ${telegram.connected ? "secondary" : "primary"}`}
              type="submit"
            >
              {telegram.connected ? "Переподключить" : "Подключить Telegram"}
            </button>
          </form>
        )}
      </section>

      {failedCount > 0 && (
        <section className="adminNotice">
          <h2>Есть ошибки доставки</h2>
          <p>Можно повторить все неудачные отправки или открыть конкретную запись ниже.</p>
          <form action="/api/admin/outbox/retry" method="post">
            <button className="button primary" type="submit">Повторить все</button>
          </form>
        </section>
      )}

      <section className="adminBookings" id="bookings">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">УЧАСТНИКИ</p>
            <h2>Список записей</h2>
          </div>
          <span>{visibleBookings.length} из {allBookings.length}</span>
        </div>

        <form className="adminFilters" method="get" action="/admin#bookings">
          <label>
            <span>Состояние</span>
            <select name="view" defaultValue={view}>
              <option value="upcoming">Предстоящие</option>
              <option value="cancelled">Отменённые</option>
              <option value="past">Прошедшие</option>
              <option value="all">Все</option>
            </select>
          </label>
          <label>
            <span>Источник</span>
            <select name="source" defaultValue={source}>
              <option value="all">Все</option>
              <option value="email">Email</option>
              <option value="telegram">Telegram</option>
            </select>
          </label>
          <label>
            <span>Дата занятия</span>
            <input type="date" name="date" defaultValue={date} />
          </label>
          <div className="adminFilterActions">
            <button className="button secondary" type="submit">Применить</button>
            <a href="/admin#bookings">Сбросить</a>
          </div>
        </form>

        <div className="adminTableWrap">
          <table className="adminTable">
            <thead>
              <tr>
                <th>Участник</th>
                <th>Занятие</th>
                <th>Источник</th>
                <th>Доставка</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {visibleBookings.map((booking) => {
                const bookingDeliveries = deliveryByBooking.get(booking.id) ?? [];
                const states = deliveryStates(bookingDeliveries);
                const reminder = reminderState(bookingDeliveries);
                const hasFailed = states.some((state) => state.tone === "failed");
                const isPast = booking.status === "booked" && booking.class_date < today;
                const canCancel = booking.status === "booked" && !isPast;
                return (
                  <tr key={booking.id}>
                    <td>
                      <strong>{booking.attendee_name}</strong>
                      <small>
                        {booking.attendee_email ?? `Telegram ID ${booking.telegram_user_id}`}
                      </small>
                    </td>
                    <td>
                      {getClassTitle(booking.class_type)}
                      <small>{formatClassDate(booking.class_date)} · {booking.class_time}</small>
                    </td>
                    <td>
                      <span className="sourceBadge">
                        {booking.source === "telegram" ? "Telegram" : "Email"}
                      </span>
                    </td>
                    <td>
                      <div className="deliveryList">
                        {states.map((state) => (
                          <span className={`deliveryState ${state.tone}`} key={state.channel}>
                            <b>{state.label}</b>
                            <small>{state.text}</small>
                          </span>
                        ))}
                        {!states.length && <small>Уведомлений нет</small>}
                      </div>
                    </td>
                    <td>
                      <span className={`statusBadge ${booking.status} ${isPast ? "past" : ""}`}>
                        {booking.status === "cancelled"
                          ? "Отменено"
                          : isPast
                            ? "Прошло"
                            : "Записан"}
                      </span>
                    </td>
                    <td>
                      <div className="adminRowActions">
                        <span className={`reminderState ${reminder.tone}`}>
                          <b>Напоминание</b>
                          <small>{reminder.text}</small>
                        </span>
                        {canCancel && (
                          <form action="/api/admin/bookings/remind" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <button className="adminTextButton" type="submit">
                              Отправить сейчас
                            </button>
                          </form>
                        )}
                        {hasFailed && (
                          <form action="/api/admin/bookings/retry" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <button className="adminTextButton" type="submit">
                              Повторить отправку
                            </button>
                          </form>
                        )}
                        {canCancel && (
                          <details className="adminCancel">
                            <summary>Отменить</summary>
                            <div>
                              <p>Участник получит уведомление об отмене.</p>
                              <form action="/api/admin/bookings/cancel" method="post">
                                <input type="hidden" name="booking_id" value={booking.id} />
                                <button className="adminDangerButton" type="submit">
                                  Подтвердить отмену
                                </button>
                              </form>
                            </div>
                          </details>
                        )}
                        {!hasFailed && !canCancel && <span className="adminMuted">—</span>}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!visibleBookings.length && (
                <tr>
                  <td colSpan={6}>По выбранным фильтрам записей нет.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<AdminSearchParams>;
}) {
  return <AdminContent params={await searchParams} />;
}
