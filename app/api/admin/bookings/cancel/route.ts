import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { cancelBookingByAdmin } from "@/lib/bookings";
import { processOutbox } from "@/lib/outbox";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { isBookingId } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) {
    return new Response("Forbidden", { status: 403 });
  }
  const formData = await request.formData();
  const bookingId = formData.get("booking_id");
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

  const redirectUrl = new URL("/admin", request.url);
  redirectUrl.searchParams.set(
    "action",
    result === "cancelled" ? "cancelled" : "already_cancelled",
  );
  redirectUrl.hash = "bookings";
  return Response.redirect(redirectUrl, 303);
}
