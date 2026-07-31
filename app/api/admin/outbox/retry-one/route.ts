import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { processOutbox } from "@/lib/outbox";
import { getRuntimeEnv, requireDb } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) return new Response("Forbidden", { status: 403 });
  const rawId = (await request.formData()).get("outbox_id");
  if (typeof rawId !== "string" || !/^[A-Za-z0-9_-]{1,180}$/.test(rawId)) {
    return new Response("Invalid outbox item", { status: 400 });
  }

  const runtimeEnv = getRuntimeEnv();
  await requireDb(runtimeEnv)
    .prepare(
      `UPDATE notification_outbox SET status = 'pending', next_attempt_at = ?,
       updated_at = ? WHERE id = ? AND status = 'failed'`,
    )
    .bind(Date.now(), Date.now(), rawId)
    .run();
  await processOutbox(runtimeEnv, 25);
  return Response.redirect(new URL("/admin/delivery?action=retried", request.url), 303);
}
