import { env } from "cloudflare:workers";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { AdminNavigation } from "@/app/admin/AdminNavigation";
import { AdminToast } from "@/app/admin/AdminToast";
import { actionMessage, actionTone } from "@/lib/admin-feedback";
import type { CalendarSyncStatus } from "@/lib/calendar-sync";
import { isCalendarConfigured, isCalendarEnabled, type RuntimeEnv } from "@/lib/runtime-env";
import { buildUpcomingSlots } from "@/lib/schedule";
import { getTelegramWebhookStatus } from "@/lib/telegram";

export const dynamic = "force-dynamic";

type SearchParams = { action?: string };

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const user = await requireChatGPTUser("/admin/settings");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell"><section className="adminEmpty"><p className="eyebrow">ЗАЩИЩЁННЫЙ РАЗДЕЛ</p><h1>Нет доступа</h1><p>Этот аккаунт не имеет доступа к настройкам.</p><a href={chatGPTSignOutPath("/admin")}>Выйти из аккаунта</a></section></main>
    );
  }

  const slots = buildUpcomingSlots(new Date(), 35);
  const [failedResult, calendarResult, telegram] = await Promise.all([
    runtimeEnv.DB.prepare(`SELECT COUNT(*) AS count FROM notification_outbox WHERE status = 'failed'`).first<{ count: number }>(),
    slots.length
      ? runtimeEnv.DB.prepare(
          `SELECT calendar_sync_status FROM class_sessions WHERE class_date >= ? AND class_date <= ?`,
        ).bind(slots[0].date, slots.at(-1)?.date).all<{ calendar_sync_status: CalendarSyncStatus }>()
      : Promise.resolve({ results: [] as { calendar_sync_status: CalendarSyncStatus }[] }),
    getTelegramWebhookStatus(runtimeEnv),
  ]);
  const calendarCounts = calendarResult.results.reduce(
    (counts, row) => ({ ...counts, [row.calendar_sync_status]: counts[row.calendar_sync_status] + 1 }),
    { pending: 0, synced: 0, error: 0 } as Record<CalendarSyncStatus, number>,
  );
  const calendarConfigured = isCalendarConfigured(runtimeEnv);
  const gmailReady = Boolean(
    runtimeEnv.GOOGLE_CLIENT_ID?.trim() && runtimeEnv.GOOGLE_CLIENT_SECRET?.trim() &&
      runtimeEnv.GOOGLE_REFRESH_TOKEN?.trim() && runtimeEnv.NOTIFICATION_FROM_EMAIL?.trim(),
  );
  const failedDeliveries = Number(failedResult?.count ?? 0);

  return (
    <main className="adminShell">
      <header className="adminHeader adminHeaderWithNavigation">
        <div><p className="eyebrow">PILATES BY ANASTASIA</p><h1>Настройки</h1><AdminNavigation active="settings" failedDeliveries={failedDeliveries} /></div>
        <div className="adminAccount"><span>{user.email}</span><a href={chatGPTSignOutPath("/")}>Выйти</a></div>
      </header>
      <AdminToast message={actionMessage(params.action)} tone={actionTone(params.action)} />

      <section className={`adminIntegration ${calendarCounts.error > 0 ? "attention" : "connected"}`} id="calendar">
        <div className="adminIntegrationHead"><div><p className="adminKicker">GOOGLE CALENDAR</p><h2>Google Calendar и Meet</h2></div><span className={`integrationBadge ${calendarConfigured ? "connected" : "attention"}`}>{calendarConfigured ? (isCalendarEnabled(runtimeEnv) ? "Активен" : "Тестовый режим") : "Не настроен"}</span></div>
        {calendarConfigured ? <><p>Синхронизировано: {calendarCounts.synced} · ожидает: {calendarCounts.pending} · ошибок: {calendarCounts.error}.</p><p>Сайт остаётся источником истины. Calendar хранит отдельные события и Meet-ссылки для занятий.</p><form action="/api/admin/calendar/sync" method="post"><button className="button secondary" type="submit">Синхронизировать 35 дней</button></form>{calendarCounts.error > 0 && <p className="integrationError">Есть ошибки синхронизации. Откройте нужное занятие в расписании, чтобы увидеть причину и повторить попытку.</p>}</> : <p>Добавьте OAuth-данные и ID календаря в переменные Sites, затем выполните синхронизацию.</p>}
      </section>

      <section className={`adminIntegration ${telegram.configured && telegram.connected ? "connected" : "attention"}`} id="telegram">
        <div className="adminIntegrationHead"><div><p className="adminKicker">TELEGRAM</p><h2>Telegram-бот</h2></div><span className={`integrationBadge ${telegram.configured && telegram.connected ? "connected" : "attention"}`}>{telegram.configured && telegram.connected ? "Подключён" : "Требует проверки"}</span></div>
        {telegram.configured ? <><p>{telegram.connected ? "Webhook подключён и принимает команды бота." : "Настройки бота сохранены. Подключите или обновите webhook после изменения токена, адреса сайта или служебного секрета."}</p>{telegram.lastErrorMessage && <p className="integrationError">{telegram.lastErrorMessage}</p>}{telegram.checkError && <p className="integrationError">{telegram.checkError}</p>}<form action="/api/admin/telegram/webhook" method="post"><button className="button secondary" type="submit">{telegram.connected ? "Переподключить Telegram" : "Подключить Telegram"}</button></form></> : <p>Добавьте токен бота и служебный секрет webhook в переменные Sites.</p>}
      </section>

      <section className={`adminIntegration ${gmailReady ? "connected" : "attention"}`}>
        <div className="adminIntegrationHead"><div><p className="adminKicker">УВЕДОМЛЕНИЯ</p><h2>Gmail и доставка</h2></div><span className={`integrationBadge ${gmailReady ? "connected" : "attention"}`}>{gmailReady ? "Готово" : "Не настроено"}</span></div>
        <p>{gmailReady ? "Подтверждения, отмены и напоминания отправляются от проектного Gmail. Секреты не отображаются в админке." : "Для email-уведомлений нужны OAuth-данные Gmail и адрес отправителя."}</p>
        <a className="button secondary" href="/admin/delivery">{failedDeliveries > 0 ? `Открыть журнал: ошибок ${failedDeliveries}` : "Открыть журнал доставки"}</a>
      </section>
    </main>
  );
}
