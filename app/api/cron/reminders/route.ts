import { enqueueUpcomingReminders, processOutbox } from "@/lib/outbox";
import { getRuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  const secret = env.CRON_SECRET?.trim();
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const queued = await enqueueUpcomingReminders(env);
  const sent = await processOutbox(env, 50);
  return Response.json({ ok: true, queued, sent });
}
