import { cancelTelegramBooking, createBooking } from "@/lib/bookings";
import { sendTelegramMessage } from "@/lib/outbox";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { buildUpcomingSlots, formatClassDate, type ClassType } from "@/lib/schedule";
import { getSessionOverrides } from "@/lib/class-sessions";

export const dynamic = "force-dynamic";

type TelegramUpdate = {
  message?: {
    text?: string;
    chat: { id: number };
    from?: { id: number; first_name?: string; username?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; first_name?: string; username?: string };
    message?: { chat: { id: number } };
  };
};

async function answerCallback(token: string, callbackId: string, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  });
}

async function scheduleKeyboard(env: ReturnType<typeof getRuntimeEnv>) {
  const cancelled = new Set(
    (await getSessionOverrides(env))
      .filter((session) => session.status === "cancelled")
      .map((session) => session.id),
  );
  return {
    inline_keyboard: buildUpcomingSlots()
      .filter((slot) => !cancelled.has(`${slot.date}_${slot.classType}`))
      .slice(0, 8)
      .map((slot) => [
        {
          text: `${slot.title} · ${formatClassDate(slot.date)} · ${slot.time}`,
          callback_data: `book|${slot.date}|${slot.classType}`,
        },
      ]),
  };
}

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_BOT_TOKEN) {
    return new Response("Telegram is not configured", { status: 503 });
  }
  if (
    request.headers.get("x-telegram-bot-api-secret-token") !==
    env.TELEGRAM_WEBHOOK_SECRET
  ) {
    return new Response("Unauthorized", { status: 401 });
  }

  const update = (await request.json()) as TelegramUpdate;
  const message = update.message;
  if (message?.text?.startsWith("/start")) {
    const keyboard = await scheduleKeyboard(env);
    const hasAvailableClasses = keyboard.inline_keyboard.length > 0;
    await sendTelegramMessage(
      env,
      String(message.chat.id),
      hasAvailableClasses
        ? "Выберите ближайшее онлайн-занятие. Время указано по Кракову."
        : "Сейчас нет доступных занятий для записи. Пожалуйста, проверьте расписание позже.",
      hasAvailableClasses ? keyboard : undefined,
    );
    return Response.json({ ok: true });
  }
  if (message?.text?.startsWith("/id")) {
    await sendTelegramMessage(
      env,
      String(message.chat.id),
      `Ваш Telegram chat ID: ${message.chat.id}`,
    );
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  const chatId = callback?.message?.chat.id;
  const data = callback?.data;
  if (!callback || !chatId || !data) return Response.json({ ok: true });

  if (data.startsWith("book|")) {
    const [, classDate, classType] = data.split("|");
    if (classType !== "beginner" && classType !== "experienced") {
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Это занятие недоступно");
      return Response.json({ ok: true });
    }
    try {
      const origin = env.APP_BASE_URL?.replace(/\/$/u, "") ?? new URL(request.url).origin;
      const result = await createBooking(env, {
        source: "telegram",
        name: callback.from.first_name ?? callback.from.username ?? "Участник",
        telegramUserId: String(callback.from.id),
        telegramChatId: String(chatId),
        classDate,
        classType: classType as ClassType,
        origin,
      });
      await answerCallback(
        env.TELEGRAM_BOT_TOKEN,
        callback.id,
        result.duplicate ? "Вы уже записаны" : "Запись подтверждена",
      );
    } catch (error) {
      await answerCallback(
        env.TELEGRAM_BOT_TOKEN,
        callback.id,
        error instanceof Error ? error.message.slice(0, 100) : "Не удалось записаться",
      );
    }
    return Response.json({ ok: true });
  }

  if (data.startsWith("cancel|")) {
    const bookingId = data.slice("cancel|".length);
    const result = await cancelTelegramBooking(env, bookingId, String(callback.from.id));
    const text =
      result === "cancelled"
        ? "Запись отменена"
        : result === "already_cancelled"
          ? "Запись уже была отменена"
          : "Не удалось отменить запись";
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, text);
    if (result === "cancelled") {
      await sendTelegramMessage(env, String(chatId), "Запись отменена. Будем рады видеть вас в другой раз.");
    }
  }

  return Response.json({ ok: true });
}
