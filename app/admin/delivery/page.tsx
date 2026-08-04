import { env } from "cloudflare:workers";
import Link from "next/link";
import { chatGPTSignOutPath, requireChatGPTUser } from "@/app/chatgpt-auth";
import { AdminNavigation } from "@/app/admin/AdminNavigation";
import { AdminBrand } from "@/app/admin/AdminBrand";
import { AdminToast } from "@/app/admin/AdminToast";
import { actionMessage, actionTone } from "@/lib/admin-feedback";
import type { RuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";
type DeliveryStatus = "pending" | "sent" | "failed";
type DeliveryView = DeliveryStatus | "all";
type SearchParams = { view?: DeliveryView; action?: string };
type DeliveryRow = { id: string; booking_id: string | null; channel: "email" | "telegram"; recipient: string; template: string; status: DeliveryStatus; attempts: number; next_attempt_at: number | null; last_error: string | null; created_at: number; sent_at: number | null; session_id: string | null; class_date: string | null; class_type: string | null };

function dateTime(value: number | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Warsaw" }).format(value);
}
function templateLabel(template: string): string {
  return ({
    booking_confirmation: "Подтверждение записи",
    booking_reminder: "Напоминание",
    booking_cancellation: "Отмена записи",
    class_cancellation: "Отмена занятия",
    admin_booking: "Новая запись (администратору)",
    admin_cancellation: "Отмена записи (администратору)",
  } as Record<string, string>)[template] ?? template;
}

function viewHeading(view: DeliveryView): string {
  if (view === "failed") return "Неудачные отправки";
  if (view === "pending") return "Уведомления в очереди";
  if (view === "sent") return "Отправленные уведомления";
  return "Все уведомления";
}

export default async function DeliveryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const view: DeliveryView = params.view === "pending" || params.view === "sent" || params.view === "failed" || params.view === "all" ? params.view : "failed";
  const user = await requireChatGPTUser("/admin/delivery");
  const runtimeEnv = env as RuntimeEnv;
  const configuredAdmin = runtimeEnv.ADMIN_EMAIL?.trim().toLocaleLowerCase("en-US");
  if (!configuredAdmin || user.email.toLocaleLowerCase("en-US") !== configuredAdmin) return <main className="adminShell"><section className="adminEmpty"><p className="eyebrow">ЗАЩИЩЁННЫЙ РАЗДЕЛ</p><h1>Нет доступа</h1><p>Этот аккаунт не имеет доступа к журналу.</p><a href={chatGPTSignOutPath("/admin")}>Выйти из аккаунта</a></section></main>;

  const failedResult = await runtimeEnv.DB.prepare(`SELECT COUNT(*) AS count FROM notification_outbox WHERE status = 'failed'`).first<{ count: number }>();
  const query = `SELECT o.id, o.booking_id, o.channel, o.recipient, o.template, o.status, o.attempts, o.next_attempt_at, o.last_error, o.created_at, o.sent_at, b.session_id, b.class_date, b.class_type FROM notification_outbox o LEFT JOIN bookings b ON b.id = o.booking_id ${view === "all" ? "" : "WHERE o.status = ?"} ORDER BY o.created_at DESC LIMIT 150`;
  const rowsResult = view === "all" ? await runtimeEnv.DB.prepare(query).all<DeliveryRow>() : await runtimeEnv.DB.prepare(query).bind(view).all<DeliveryRow>();
  const failedDeliveries = Number(failedResult?.count ?? 0);

  return <main className="adminShell">
    <header className="adminHeader adminHeaderWithNavigation"><div><AdminBrand /><h1>Журнал доставки</h1><AdminNavigation active="delivery" failedDeliveries={failedDeliveries} /></div><div className="adminAccount"><span>{user.email}</span><a href={chatGPTSignOutPath("/")}>Выйти</a></div></header>
    <AdminToast message={actionMessage(params.action)} tone={actionTone(params.action)} />
    <section className="adminBookings"><div className="adminSectionHead"><div><p className="adminKicker">EMAIL И TELEGRAM</p><h2>{viewHeading(view)}</h2><p className="adminSectionNote">Автоматические попытки продолжаются в фоне. Здесь можно запустить их вручную.</p></div>{failedDeliveries > 0 && <form action="/api/admin/outbox/retry" method="post"><button className="button secondary" type="submit">Повторить все ошибки</button></form>}</div>
      <form className="deliveryFilters" action="/admin/delivery" method="get"><label>Показывать <select name="view" defaultValue={view}><option value="failed">Только ошибки</option><option value="pending">В очереди</option><option value="sent">Отправленные</option><option value="all">Все</option></select></label><button className="adminTextButton" type="submit">Применить</button></form>
      <div className="adminTableWrap"><table className="adminTable deliveryTable"><thead><tr><th>Канал и получатель</th><th>Уведомление</th><th>Состояние</th><th>Попытки</th><th>Ошибка / следующая попытка</th><th>Связано</th><th /></tr></thead><tbody>{rowsResult.results.length ? rowsResult.results.map((row) => <tr key={row.id}><td><span className="sourceBadge">{row.channel === "telegram" ? "Telegram" : "Email"}</span><small>{row.recipient}</small></td><td>{templateLabel(row.template)}<small>{dateTime(row.created_at)}</small></td><td><span className={`statusBadge ${row.status}`}>{row.status === "sent" ? "Отправлено" : row.status === "failed" ? "Ошибка" : "В очереди"}</span>{row.sent_at && <small>{dateTime(row.sent_at)}</small>}</td><td>{row.attempts}</td><td>{row.last_error ? <small className="deliveryError">{row.last_error}</small> : row.next_attempt_at ? <small>Следующая: {dateTime(row.next_attempt_at)}</small> : "—"}</td><td>{row.session_id ? <Link href={`/admin/classes/${row.session_id}`}>{row.class_date} · занятие</Link> : "—"}</td><td>{row.status === "failed" && <form action="/api/admin/outbox/retry-one" method="post"><input type="hidden" name="outbox_id" value={row.id} /><button className="adminTextButton" type="submit">Повторить</button></form>}</td></tr>) : <tr><td colSpan={7} className="adminMuted">Подходящих уведомлений пока нет.</td></tr>}</tbody></table></div>
    </section>
  </main>;
}
