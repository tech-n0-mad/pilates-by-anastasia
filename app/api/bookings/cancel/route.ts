import { cancelBooking } from "@/lib/bookings";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { verifyCancellationToken } from "@/lib/security";
import { sitePath } from "@/messages";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const form = await request.formData();
  const token = form.get("token");
  const path = sitePath(form.get("locale") === "ru" ? "ru" : "en", "/booking/cancel");
  const env = getRuntimeEnv();
  if (typeof token !== "string" || !env.CANCEL_TOKEN_SECRET) {
    return Response.redirect(new URL(path, request.url), 303);
  }
  const verified = await verifyCancellationToken(token, env.CANCEL_TOKEN_SECRET);
  if (!verified) return Response.redirect(new URL(path, request.url), 303);

  const state = await cancelBooking(env, verified.bookingId, verified.nonce);
  const queryState = state === "cancelled" || state === "already_cancelled" ? state : "";
  return Response.redirect(
    new URL(`${path}${queryState ? `?state=${queryState}` : ""}`, request.url),
    303,
  );
}
