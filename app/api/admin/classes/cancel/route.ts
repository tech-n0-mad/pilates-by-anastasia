import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { cancelClassSession, parseSessionId } from "@/lib/class-sessions";
import { attemptOutboxDelivery } from "@/lib/outbox";
import { getRuntimeEnv, isCalendarConfigured } from "@/lib/runtime-env";
import { syncCalendarSession } from "@/lib/calendar-sync";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) {
    return new Response("Forbidden", { status: 403 });
  }
  const formData = await request.formData();
  const sessionId = formData.get("session_id");
  const note = formData.get("cancellation_note");
  if (
    typeof sessionId !== "string" ||
    !parseSessionId(sessionId) ||
    (typeof note === "string" && note.length > 500)
  ) {
    return new Response("Invalid class session", { status: 400 });
  }

  const env = getRuntimeEnv();
  const result = await cancelClassSession(
    env,
    sessionId,
    typeof note === "string" ? note : "",
    (ids) => attemptOutboxDelivery(env, ids),
  );
  if (result === "invalid") {
    return new Response("Class session not found", { status: 404 });
  }
  if (result === "cancelled") {
    if (isCalendarConfigured(env)) {
      try {
        await syncCalendarSession(env, sessionId);
      } catch {
        // The D1 cancellation is authoritative. Calendar can be retried from admin.
      }
    }
  }

  const redirectUrl = new URL(`/admin/classes/${sessionId}`, request.url);
  redirectUrl.searchParams.set(
    "action",
    result === "cancelled" ? "class_cancelled" : "class_already_cancelled",
  );
  return Response.redirect(redirectUrl, 303);
}
