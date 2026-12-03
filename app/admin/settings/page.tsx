import { adminDiagnostic, formatAdminDiagnostic } from "@/lib/admin-diagnostic";
import { formatAdminTimestamp, getAdminLocale } from "@/lib/admin-locale";
import { adminMessages, type AdminMessages } from "@/messages/admin";
import { AdminLanguage } from "@/app/admin/AdminLanguage";
import { env } from "cloudflare:workers";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { AdminNavigation } from "@/app/admin/AdminNavigation";
import { AdminBrand } from "@/app/admin/AdminBrand";
import { AdminToast } from "@/app/admin/AdminToast";
import { actionMessage, actionTone } from "@/lib/admin-feedback";
import type { CalendarSyncStatus } from "@/lib/calendar-sync";
import { isCalendarConfigured, isCalendarEnabled, type RuntimeEnv } from "@/lib/runtime-env";
import { buildUpcomingSlots } from "@/lib/schedule";
import { getTelegramWebhookStatus } from "@/lib/telegram";
import type { SystemJobName, SystemJobStatus } from "@/lib/system-jobs";

export const dynamic = "force-dynamic";

type SearchParams = { action?: string };
type SystemJobRow = { name: SystemJobName; status: SystemJobStatus; last_run_at: number; duration_ms: number; summary: string | null; last_error: string | null };

function jobLabel(name: SystemJobName, copy: AdminMessages): string {
  if (name === "calendar_sync") return copy.calendarJob;
  if (name === "data_retention") return copy.retentionJob;
  return copy.remindersJob;
}

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const locale = await getAdminLocale();
  const copy = adminMessages[locale];
  const user = await requireChatGPTUser("/admin/settings");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) {
    return (
      <main className="adminShell"><section className="adminEmpty"><p className="eyebrow">{copy.protectedArea}</p><h1>{copy.accessDenied}</h1><p>{copy.settingsDenied}</p><a href={chatGPTSignOutPath("/admin")}>{copy.signOutAccount}</a></section></main>
    );
  }

  const slots = buildUpcomingSlots(new Date(), 35);
  const [failedResult, calendarResult, telegram, jobsResult] = await Promise.all([
    runtimeEnv.DB.prepare(`SELECT COUNT(*) AS count FROM notification_outbox WHERE status = 'failed'`).first<{ count: number }>(),
    slots.length
      ? runtimeEnv.DB.prepare(
          `SELECT calendar_sync_status FROM class_sessions WHERE class_date >= ? AND class_date <= ?`,
        ).bind(slots[0].date, slots.at(-1)?.date).all<{ calendar_sync_status: CalendarSyncStatus }>()
      : Promise.resolve({ results: [] as { calendar_sync_status: CalendarSyncStatus }[] }),
    getTelegramWebhookStatus(runtimeEnv),
    runtimeEnv.DB.prepare("SELECT name, status, last_run_at, duration_ms, summary, last_error FROM system_jobs ORDER BY name").all<SystemJobRow>(),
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
        <div><AdminBrand copy={copy} /><h1>{copy.settings}</h1><AdminNavigation copy={copy} active="settings" failedDeliveries={failedDeliveries} /></div>
        <div className="adminAccount"><AdminLanguage locale={locale} label={copy.language} /><span>{user.email}</span><a href={chatGPTSignOutPath("/")}>{copy.signOut}</a></div>
      </header>
      <AdminToast message={actionMessage(locale, params.action)} tone={actionTone(params.action)} />

      <section className={`adminIntegration ${calendarCounts.error > 0 ? "attention" : "connected"}`} id="calendar">
        <div className="adminIntegrationHead"><div><p className="adminKicker">GOOGLE CALENDAR</p><h2>{copy.calendarMeet}</h2></div><span className={`integrationBadge ${calendarConfigured ? "connected" : "attention"}`}>{calendarConfigured ? (isCalendarEnabled(runtimeEnv) ? copy.active : copy.testMode) : copy.calendarNotConfigured}</span></div>
        {calendarConfigured ? <><p>{copy.calendarSynced}: {calendarCounts.synced} · {copy.calendarPending}: {calendarCounts.pending} · {copy.error}: {calendarCounts.error}</p><p>{copy.calendarDescription}</p><form action="/api/admin/calendar/sync" method="post"><button className="button secondary" type="submit">{copy.syncHorizon}</button></form>{calendarCounts.error > 0 && <p className="integrationError">{copy.syncErrors}</p>}</> : <p>{copy.calendarSetup}</p>}
      </section>

      <section className={`adminIntegration ${telegram.configured && telegram.connected ? "connected" : "attention"}`} id="telegram">
        <div className="adminIntegrationHead"><div><p className="adminKicker">TELEGRAM</p><h2>{copy.telegramBot}</h2></div><span className={`integrationBadge ${telegram.configured && telegram.connected ? "connected" : "attention"}`}>{telegram.configured && telegram.connected ? copy.connected : copy.needsCheck}</span></div>
        {telegram.configured ? <><p>{telegram.connected ? copy.webhookConnected : copy.webhookSetup}</p>{telegram.lastErrorMessage && <p className="integrationError">{telegram.lastErrorMessage}</p>}{telegram.checkError && <p className="integrationError">{telegram.checkError}</p>}{telegram.checkErrorCode && <p className="integrationError">{formatAdminDiagnostic(adminDiagnostic(telegram.checkErrorCode), locale)}</p>}<form action="/api/admin/telegram/webhook" method="post"><button className="button secondary" type="submit">{telegram.connected ? copy.telegramReconnect : copy.telegramConnect}</button></form></> : <p>{copy.telegramSetup}</p>}
      </section>

      <section className={`adminIntegration ${gmailReady ? "connected" : "attention"}`}>
        <div className="adminIntegrationHead"><div><p className="adminKicker">{copy.notificationsKicker}</p><h2>{copy.gmailDelivery}</h2></div><span className={`integrationBadge ${gmailReady ? "connected" : "attention"}`}>{gmailReady ? copy.ready : copy.gmailNotConfigured}</span></div>
        <p>{gmailReady ? copy.gmailConfiguredNote : copy.gmailSetup}</p>
        <a className="button secondary" href="/admin/delivery">{copy.openDeliveryLog}{failedDeliveries > 0 && ` (${failedDeliveries})`}</a>
      </section>

      <section className="adminIntegration" id="automation">
        <div className="adminIntegrationHead"><div><p className="adminKicker">{copy.automationKicker}</p><h2>{copy.backgroundJobs}</h2></div></div>
        <p>{copy.backgroundJobsNote}</p>
        <div className="jobStatusList">
          {jobsResult.results.length ? jobsResult.results.map((job) => (
            <div className={`jobStatus ${job.status}`} key={job.name}>
              <div><strong>{jobLabel(job.name, copy)}</strong><small>{formatAdminTimestamp(job.last_run_at, locale)} · Europe/Warsaw · {job.duration_ms} {copy.milliseconds}</small></div>
              <div><span className="integrationBadge">{job.status === "ok" ? copy.jobSucceeded : job.status === "skipped" ? copy.jobSkipped : copy.error}</span>{job.last_error ? <small className="integrationError">{formatAdminDiagnostic(job.last_error, locale)}</small> : job.summary ? <small>{formatAdminDiagnostic(job.summary, locale)}</small> : null}</div>
            </div>
          )) : <p className="adminMuted">{copy.noJobs}</p>}
        </div>
      </section>
    </main>
  );
}
