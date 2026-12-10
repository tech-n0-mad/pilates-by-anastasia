import { attemptOutboxDelivery } from "@/lib/outbox";
import { createBooking } from "@/lib/bookings";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { allowBookingAttempt, verifyTurnstile } from "@/lib/booking-protection";
import { BookingError } from "@/lib/booking-error";
import { messages, type Locale } from "@/messages";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  let locale: Locale = "ru";
  try {
    const body = (await request.json()) as {
      name?: unknown;
      email?: unknown;
      classDate?: unknown;
      classType?: unknown;
      consent?: unknown;
      website?: unknown;
      turnstileToken?: unknown;
      locale?: unknown;
    } | null;

    const requestedLocale = body?.locale === "en" || body?.locale === "ru" ? body.locale : undefined;
    locale = requestedLocale ?? "ru";
    const { errors, results } = messages[locale].booking;
    if (!body || typeof body !== "object") {
      return Response.json({ ok: false, error: errors.invalidForm }, { status: 400 });
    }

    if (body.website) return Response.json({ ok: true }, { status: 201 });
    const env = getRuntimeEnv();
    if (!(await allowBookingAttempt(env, request))) {
      return Response.json(
        { ok: false, error: errors.rateLimited },
        { status: 429 },
      );
    }
    if (!(await verifyTurnstile(env, body.turnstileToken, request))) {
      return Response.json(
        { ok: false, error: errors.captcha },
        { status: 400 },
      );
    }
    if (body.consent !== true) {
      return Response.json(
        { ok: false, error: errors.consent },
        { status: 400 },
      );
    }
    if (
      typeof body.name !== "string" ||
      typeof body.email !== "string" ||
      typeof body.classDate !== "string" ||
      (body.classType !== "beginner" && body.classType !== "experienced")
    ) {
      return Response.json({ ok: false, error: errors.invalidForm }, { status: 400 });
    }

    const requestUrl = new URL(request.url);
    const origin = env.APP_BASE_URL?.replace(/\/$/u, "") ?? requestUrl.origin;
    const result = await createBooking(env, {
      source: "email",
      locale: requestedLocale,
      name: body.name,
      email: body.email,
      classDate: body.classDate,
      classType: body.classType,
      origin,
    }, (ids) => attemptOutboxDelivery(env, ids));

    return Response.json(
      {
        ok: true,
        duplicate: result.duplicate,
        bookingId: result.id,
        message: result.duplicate ? results.duplicate : results.confirmed,
      },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: messages[locale].booking.errors[error instanceof BookingError ? error.code : "failed"],
      },
      { status: 400 },
    );
  }
}
