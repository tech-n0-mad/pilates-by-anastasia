import { adminDiagnostic } from "@/lib/admin-diagnostic";
import { syncCalendarHorizon } from "@/lib/calendar-sync";
import { getRuntimeEnv, isCalendarEnabled } from "@/lib/runtime-env";
import { recordSystemJob } from "@/lib/system-jobs";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  const secret = env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!isCalendarEnabled(env)) {
    await recordSystemJob(env, "calendar_sync", "skipped", Date.now(), adminDiagnostic("calendarDisabled"));
    return Response.json({ ok: true, skipped: true, reason: "calendar_disabled" });
  }
  const startedAt = Date.now();
  try {
    const result = await syncCalendarHorizon(env);
    await recordSystemJob(
      env,
      "calendar_sync",
      result.errors ? "error" : "ok",
      startedAt,
      adminDiagnostic("calendarResult", [result.synced, result.pending, result.errors]),
    );
    return Response.json({ ok: result.errors === 0, ...result }, { status: result.errors ? 207 : 200 });
  } catch (error) {
    await recordSystemJob(env, "calendar_sync", "error", startedAt, undefined, error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
