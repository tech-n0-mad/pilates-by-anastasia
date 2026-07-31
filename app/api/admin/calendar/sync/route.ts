import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { syncCalendarHorizon, syncCalendarSession } from "@/lib/calendar-sync";
import { parseSessionId } from "@/lib/class-sessions";
import { getRuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) return new Response("Forbidden", { status: 403 });

  const formData = await request.formData();
  const rawSessionId = formData.get("session_id");
  const sessionId = typeof rawSessionId === "string" ? rawSessionId : undefined;
  if (sessionId && !parseSessionId(sessionId)) {
    return new Response("Invalid class session", { status: 400 });
  }

  const redirectUrl = new URL(
    sessionId ? `/admin/classes/${sessionId}` : "/admin/settings#calendar",
    request.url,
  );
  try {
    const result = sessionId
      ? await syncCalendarSession(getRuntimeEnv(), sessionId)
      : await syncCalendarHorizon(getRuntimeEnv());
    redirectUrl.searchParams.set(
      "action",
      result.errors > 0
        ? "calendar_error"
        : result.pending > 0
          ? "calendar_pending"
          : "calendar_synced",
    );
  } catch {
    redirectUrl.searchParams.set("action", "calendar_not_configured");
  }
  return Response.redirect(redirectUrl, 303);
}
