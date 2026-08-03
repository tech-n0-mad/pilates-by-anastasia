import { syncCalendarHorizon } from "@/lib/calendar-sync";
import { getRuntimeEnv, isCalendarEnabled } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  const secret = env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!isCalendarEnabled(env)) {
    return Response.json({ ok: true, skipped: true, reason: "calendar_disabled" });
  }
  const result = await syncCalendarHorizon(env);
  return Response.json({ ok: result.errors === 0, ...result }, { status: result.errors ? 207 : 200 });
}
