import { adminDiagnostic } from "@/lib/admin-diagnostic";
import { attemptOutboxDelivery, enqueueUpcomingReminders } from "@/lib/outbox";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { recordSystemJob } from "@/lib/system-jobs";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  const secret = env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const startedAt = Date.now();
  try {
    let sent = 0;
    const queued = await enqueueUpcomingReminders(env, new Date(), async (ids) => {
      sent = await attemptOutboxDelivery(env, ids);
    });
    await recordSystemJob(env, "reminders", "ok", startedAt, adminDiagnostic("remindersResult", [queued, sent]));
    return Response.json({ ok: true, queued, sent });
  } catch (error) {
    await recordSystemJob(env, "reminders", "error", startedAt, undefined, error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
