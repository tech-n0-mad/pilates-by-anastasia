import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { enqueueManualReminder, processOutbox } from "@/lib/outbox";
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
  const result = await enqueueManualReminder(env, bookingId);
  if (result === "invalid") return new Response("Booking not found", { status: 404 });
  if (result === "queued") await processOutbox(env, 25);

  const redirectUrl = new URL("/admin", request.url);
  redirectUrl.searchParams.set(
    "action",
    result === "queued" ? "reminder_queued" : "reminder_unavailable",
  );
  redirectUrl.hash = "bookings";
  return Response.redirect(redirectUrl, 303);
}
