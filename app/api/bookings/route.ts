import { createBooking } from "@/lib/bookings";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { allowBookingAttempt, verifyTurnstile } from "@/lib/booking-protection";
import type { ClassType } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as {
      name?: unknown;
      email?: unknown;
      classDate?: unknown;
      classType?: unknown;
      consent?: unknown;
      website?: unknown;
      turnstileToken?: unknown;
    };

    if (body.website) return Response.json({ ok: true }, { status: 201 });
    const env = getRuntimeEnv();
    if (!(await allowBookingAttempt(env, request))) {
      return Response.json(
        { ok: false, error: "Слишком много попыток. Подождите немного и попробуйте снова." },
        { status: 429 },
      );
    }
    if (!(await verifyTurnstile(env, body.turnstileToken, request))) {
      return Response.json(
        { ok: false, error: "Пожалуйста, подтвердите, что вы не робот, и попробуйте снова." },
        { status: 400 },
      );
    }
    if (body.consent !== true) {
      return Response.json(
        { ok: false, error: "Нужно согласие на обработку данных для записи" },
        { status: 400 },
      );
    }
    if (
      typeof body.name !== "string" ||
      typeof body.email !== "string" ||
      typeof body.classDate !== "string" ||
      (body.classType !== "beginner" && body.classType !== "experienced")
    ) {
      return Response.json({ ok: false, error: "Проверьте данные формы" }, { status: 400 });
    }

    const requestUrl = new URL(request.url);
    const origin = env.APP_BASE_URL?.replace(/\/$/u, "") ?? requestUrl.origin;
    const result = await createBooking(env, {
      source: "email",
      name: body.name,
      email: body.email,
      classDate: body.classDate,
      classType: body.classType as ClassType,
      origin,
    });

    return Response.json(
      {
        ok: true,
        duplicate: result.duplicate,
        bookingId: result.id,
        message: result.duplicate
          ? "Запись уже была создана. Мы повторно отправим подтверждение."
          : "Запись подтверждена. Письмо с деталями скоро придёт на ваш email.",
      },
      { status: result.duplicate ? 200 : 201 },
    );
  } catch (error) {
    return Response.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Не удалось создать запись",
      },
      { status: 400 },
    );
  }
}
