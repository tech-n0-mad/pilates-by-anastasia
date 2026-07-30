import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { enqueueManualReminder, processOutbox } from "@/lib/outbox";
import { getRuntimeEnv } from "@/lib/runtime-env";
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
  const result = await enqueueManualReminder(env, bookingId);
  if (result === "invalid") return new Response("Booking not found", { status: 404 });
  if (result === "queued") await processOutbox(env, 25);

  const returnTo =
    typeof sessionId === "string" && parseSessionId(sessionId)
      ? `/admin/classes/${sessionId}`
      : "/admin";
  const redirectUrl = new URL(returnTo, request.url);
  redirectUrl.searchParams.set(
    "action",
    result === "queued" ? "reminder_queued" : "reminder_unavailable",
  );
  if (returnTo === "/admin") redirectUrl.hash = "bookings";
  return Response.redirect(redirectUrl, 303);
}
