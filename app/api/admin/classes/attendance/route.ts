import { getAuthorizedAdmin } from "@/lib/admin-auth";
import {
  markAllAttended,
  markBookingAttendance,
  parseSessionId,
} from "@/lib/class-sessions";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { isBookingId } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const wantsJson = request.headers.get("accept")?.includes("application/json");
  if (!(await getAuthorizedAdmin())) {
    return new Response("Forbidden", { status: 403 });
  }
  const formData = await request.formData();
  const sessionId = formData.get("session_id");
  const mode = formData.get("mode");
  if (typeof sessionId !== "string" || !parseSessionId(sessionId)) {
    return new Response("Invalid class session", { status: 400 });
  }

  const env = getRuntimeEnv();
  let result: "updated" | "too_early" | "invalid";
  if (mode === "all_attended") {
    result = await markAllAttended(env, sessionId);
  } else {
    const bookingId = formData.get("booking_id");
    const attendance = formData.get("attendance");
    if (
      !isBookingId(bookingId) ||
      (attendance !== "attended" && attendance !== "no_show")
    ) {
      return new Response("Invalid attendance update", { status: 400 });
    }
    result = await markBookingAttendance(env, sessionId, bookingId, attendance);
  }

  if (result === "invalid") {
    return wantsJson
      ? Response.json({ ok: false, error: "Запись не найдена" }, { status: 404 })
      : new Response("Booking not found", { status: 404 });
  }
  if (wantsJson) {
    return Response.json(
      result === "updated"
        ? { ok: true }
        : { ok: false, error: "Занятие ещё не закончилось" },
      { status: result === "updated" ? 200 : 409 },
    );
  }
  const redirectUrl = new URL(`/admin/classes/${sessionId}`, request.url);
  redirectUrl.searchParams.set(
    "action",
    result === "updated" ? "attendance_updated" : "attendance_too_early",
  );
  return Response.redirect(redirectUrl, 303);
}
