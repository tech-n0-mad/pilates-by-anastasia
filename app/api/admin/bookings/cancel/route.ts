import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { cancelBookingByAdmin } from "@/lib/bookings";
import { processOutbox } from "@/lib/outbox";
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
  const result = await cancelBookingByAdmin(env, bookingId);
  if (result === "invalid") {
    return new Response("Booking not found", { status: 404 });
  }
  if (result === "cancelled") {
    await processOutbox(env, 25);
  }

  const returnTo =
    typeof sessionId === "string" && parseSessionId(sessionId)
      ? `/admin/classes/${sessionId}`
      : "/admin";
  const redirectUrl = new URL(returnTo, request.url);
  redirectUrl.searchParams.set(
    "action",
    result === "cancelled" ? "cancelled" : "already_cancelled",
  );
  if (returnTo === "/admin") redirectUrl.hash = "bookings";
  return Response.redirect(redirectUrl, 303);
}
