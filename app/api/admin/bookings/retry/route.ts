import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { processOutbox } from "@/lib/outbox";
import { getRuntimeEnv, requireDb } from "@/lib/runtime-env";
import { isBookingId } from "@/lib/security";
import { parseSessionId } from "@/lib/class-sessions";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) {
    return new Response("Forbidden", { status: 403 });
  }
  const formData = await request.formData();
  const bookingId = formData.get("booking_id");
  const sessionId = formData.get("session_id");
  if (!isBookingId(bookingId)) {
    return new Response("Invalid booking", { status: 400 });
  }

  const env = getRuntimeEnv();
  const db = requireDb(env);
  const now = Date.now();
  await db
    .prepare(
      `UPDATE notification_outbox SET status = 'pending', next_attempt_at = ?,
       updated_at = ? WHERE booking_id = ? AND status = 'failed'`,
    )
    .bind(now, now, bookingId)
    .run();
  await processOutbox(env, 25);

  const returnTo =
    typeof sessionId === "string" && parseSessionId(sessionId)
      ? `/admin/classes/${sessionId}`
      : "/admin";
  const redirectUrl = new URL(returnTo, request.url);
  redirectUrl.searchParams.set("action", "retried");
  if (returnTo === "/admin") redirectUrl.hash = "bookings";
  return Response.redirect(redirectUrl, 303);
}
