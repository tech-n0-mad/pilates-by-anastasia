import { formatAdminDiagnostic } from "@/lib/admin-diagnostic";
import { dateLocale } from "@/messages";
import { formatClassDate } from "@/lib/schedule";
import { formatAdminTimestamp, getAdminLocale } from "@/lib/admin-locale";
import { adminMessages, type AdminMessages } from "@/messages/admin";
import { AdminLanguage } from "@/app/admin/AdminLanguage";
import { env } from "cloudflare:workers";
import Link from "next/link";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { AdminNavigation } from "@/app/admin/AdminNavigation";
import { AdminBrand } from "@/app/admin/AdminBrand";
import { AdminToast } from "@/app/admin/AdminToast";
import { actionMessage, actionTone } from "@/lib/admin-feedback";
import type { RuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";
type DeliveryView = "pending" | "sent" | "failed" | "all";
type DeliveryStatus = Exclude<DeliveryView, "all"> | "processing";
type SearchParams = { view?: DeliveryView; action?: string };
type DeliveryRow = { id: string; booking_id: string | null; channel: "email" | "telegram"; recipient: string; template: string; status: DeliveryStatus; attempts: number; next_attempt_at: number | null; last_error: string | null; created_at: number; sent_at: number | null; session_id: string | null; class_date: string | null; class_type: string | null };

function templateLabel(template: string, copy: AdminMessages): string {
  return ({
    booking_confirmation: copy.bookingConfirmation,
    booking_reminder: copy.bookingReminder,
    booking_cancellation: copy.bookingCancellation,
    class_cancellation: copy.classCancellation,
    admin_booking: copy.adminBooking,
    admin_cancellation: copy.adminCancellation,
  } as Record<string, string>)[template] ?? template;
}

function viewHeading(view: DeliveryView, copy: AdminMessages): string {
  if (view === "failed") return copy.failedDeliveries;
  if (view === "pending") return copy.pendingNotifications;
  if (view === "sent") return copy.sentNotifications;
  return copy.allNotifications;
}

export default async function DeliveryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const view: DeliveryView = params.view === "pending" || params.view === "sent" || params.view === "failed" || params.view === "all" ? params.view : "failed";
  const locale = await getAdminLocale();
  const copy = adminMessages[locale];
  const user = await requireChatGPTUser("/admin/delivery");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) return <main className="adminShell"><section className="adminEmpty"><p className="eyebrow">{copy.protectedArea}</p><h1>{copy.accessDenied}</h1><p>{copy.deliveryDenied}</p><a href={chatGPTSignOutPath("/admin")}>{copy.signOutAccount}</a></section></main>;

  const failedResult = await runtimeEnv.DB.prepare(`SELECT COUNT(*) AS count FROM notification_outbox WHERE status = 'failed'`).first<{ count: number }>();
  const query = `SELECT o.id, o.booking_id, o.channel, o.recipient, o.template, o.status, o.attempts, o.next_attempt_at, o.last_error, o.created_at, o.sent_at, b.session_id, b.class_date, b.class_type FROM notification_outbox o LEFT JOIN bookings b ON b.id = o.booking_id ${view === "all" ? "" : "WHERE o.status = ?"} ORDER BY o.created_at DESC LIMIT 150`;
  const rowsResult = view === "all" ? await runtimeEnv.DB.prepare(query).all<DeliveryRow>() : await runtimeEnv.DB.prepare(query).bind(view).all<DeliveryRow>();
  const failedDeliveries = Number(failedResult?.count ?? 0);

  return <main className="adminShell">
    <header className="adminHeader adminHeaderWithNavigation"><div><AdminBrand copy={copy} /><h1>{copy.delivery}</h1><AdminNavigation copy={copy} active="delivery" failedDeliveries={failedDeliveries} /></div><div className="adminAccount"><AdminLanguage locale={locale} label={copy.language} /><span>{user.email}</span><a href={chatGPTSignOutPath("/")}>{copy.signOut}</a></div></header>
    <AdminToast message={actionMessage(locale, params.action)} tone={actionTone(params.action)} />
    <section className="adminBookings"><div className="adminSectionHead"><div><p className="adminKicker">{copy.deliveryChannels}</p><h2>{viewHeading(view, copy)}</h2><p className="adminSectionNote">{copy.retryNote} · Europe/Warsaw</p></div>{failedDeliveries > 0 && <form action="/api/admin/outbox/retry" method="post"><button className="button secondary" type="submit">{copy.retryAll}</button></form>}</div>
      <form className="deliveryFilters" action="/admin/delivery" method="get"><label>{copy.show} <select name="view" defaultValue={view}><option value="failed">{copy.failedOnly}</option><option value="pending">{copy.queued}</option><option value="sent">{copy.sentFilter}</option><option value="all">{copy.all}</option></select></label><button className="adminTextButton" type="submit">{copy.apply}</button></form>
      <div className="adminTableWrap"><table className="adminTable deliveryTable"><thead><tr><th>{copy.channelRecipient}</th><th>{copy.notification}</th><th>{copy.status}</th><th>{copy.attempts}</th><th>{copy.errorOrRetry}</th><th>{copy.related}</th><th aria-label={copy.actions} /></tr></thead><tbody>{rowsResult.results.length ? rowsResult.results.map((row) => <tr key={row.id}><td><span className="sourceBadge">{row.channel === "telegram" ? "Telegram" : "Email"}</span><small>{row.recipient}</small></td><td>{templateLabel(row.template, copy)}<small>{formatAdminTimestamp(row.created_at, locale)}</small></td><td><span className={`statusBadge ${row.status}`}>{row.status === "sent" ? copy.sent : row.status === "failed" ? copy.error : row.status === "processing" ? copy.processing : copy.queued}</span>{row.sent_at && <small>{formatAdminTimestamp(row.sent_at, locale)}</small>}</td><td>{row.attempts}</td><td>{row.last_error ? <small className="deliveryError">{formatAdminDiagnostic(row.last_error, locale)}</small> : row.next_attempt_at ? <small>{copy.nextRetry}{": "}{formatAdminTimestamp(row.next_attempt_at, locale)}</small> : "—"}</td><td>{row.session_id ? <Link href={`/admin/classes/${row.session_id}`}>{row.class_date && formatClassDate(row.class_date, dateLocale[locale])} · {copy.classLabel}</Link> : "—"}</td><td>{row.status === "failed" && <form action="/api/admin/outbox/retry-one" method="post"><input type="hidden" name="outbox_id" value={row.id} /><button className="adminTextButton" type="submit">{copy.retry}</button></form>}</td></tr>) : <tr><td colSpan={7} className="adminMuted">{copy.noNotifications}</td></tr>}</tbody></table></div>
    </section>
  </main>;
}
