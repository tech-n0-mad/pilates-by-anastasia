import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { processOutbox } from "@/lib/outbox";
import { getRuntimeEnv, requireDb } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) return new Response("Forbidden", { status: 403 });
  const env = getRuntimeEnv();
  const db = requireDb(env);
  await db
    .prepare(
      `UPDATE notification_outbox SET status = 'pending', next_attempt_at = ?,
       updated_at = ? WHERE status = 'failed'`,
    )
    .bind(Date.now(), Date.now())
    .run();
  await processOutbox(env, 25);
  return Response.redirect(new URL("/admin/delivery?action=retried", request.url), 303);
}
