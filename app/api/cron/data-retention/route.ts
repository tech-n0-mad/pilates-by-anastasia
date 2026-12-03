import { adminDiagnostic } from "@/lib/admin-diagnostic";
import { requireDb, getRuntimeEnv } from "@/lib/runtime-env";
import { recordSystemJob } from "@/lib/system-jobs";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  if (!env.CRON_SECRET?.trim() || request.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const startedAt = Date.now();
  try {
    const db = requireDb(env);
    const cutoff = Date.now() - 365 * 24 * 60 * 60 * 1000;
    const oldDate = new Date(cutoff).toISOString().slice(0, 10);
    const results = await db.batch([
      db.prepare("DELETE FROM notification_outbox WHERE created_at < ?").bind(cutoff),
      db.prepare("DELETE FROM bookings WHERE created_at < ?").bind(cutoff),
      db.prepare("DELETE FROM class_sessions WHERE class_date < ?").bind(oldDate),
      db.prepare("DELETE FROM booking_rate_limits WHERE updated_at < ?").bind(Date.now() - 2 * 24 * 60 * 60 * 1000),
    ]);
    const removed = results.reduce((total, result) => total + Number(result.meta.changes ?? 0), 0);
    await recordSystemJob(env, "data_retention", "ok", startedAt, adminDiagnostic("retentionResult", [removed]));
    return Response.json({ ok: true, removed });
  } catch (error) {
    await recordSystemJob(env, "data_retention", "error", startedAt, undefined, error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
