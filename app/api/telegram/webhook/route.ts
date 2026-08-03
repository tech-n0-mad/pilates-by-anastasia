import { cancelTelegramBooking, createBooking, getTelegramBookings, type TelegramBooking } from "@/lib/bookings";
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
  const slots = buildUpcomingSlots()
      .filter((slot) => !cancelled.has(`${slot.date}_${slot.classType}`))
      .slice(0, 8)
      .map((slot) => [
        {
          text: `${slot.title} · ${formatClassDate(slot.date)} · ${slot.time}`,
          callback_data: `book|${slot.date}|${slot.classType}`,
        },
      ]);
  return { inline_keyboard: [...slots, [{ text: "Мои записи", callback_data: "my_bookings" }]] };
}

function menuKeyboard() {
  return {
    inline_keyboard: [[
      { text: "Выбрать занятие", callback_data: "schedule" },
      { text: "Мои записи", callback_data: "my_bookings" },
    ]],
  };
}

function bookingKeyboard(booking: TelegramBooking) {
  const buttons: Array<{ text: string; url?: string; callback_data?: string }> = [];
  if (booking.meetUrl) buttons.push({ text: "Открыть Google Meet", url: booking.meetUrl });
  buttons.push({ text: "Отменить запись", callback_data: `cancel|${booking.id}` });
  return {
    inline_keyboard: [
      buttons,
      [{ text: "Повторить подтверждение", callback_data: `repeat|${booking.id}` }],
      [{ text: "Выбрать другое занятие", callback_data: "schedule" }],
    ],
  };
}

async function sendMyBookings(env: ReturnType<typeof getRuntimeEnv>, chatId: string, userId: string) {
  const bookings = await getTelegramBookings(env, userId);
  if (!bookings.length) {
    await sendTelegramMessage(env, chatId, "У вас пока нет активных записей.", menuKeyboard());
    return;
  }
  await sendTelegramMessage(env, chatId, "Ваши ближайшие записи:");
  for (const booking of bookings) {
    await sendTelegramMessage(
      env,
      chatId,
      `${booking.classType === "beginner" ? "Мягкий старт" : "Всё тело"}\n${formatClassDate(booking.classDate)} · ${booking.classTime} (Краков)`,
      bookingKeyboard(booking),
    );
  }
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
      hasAvailableClasses ? keyboard : menuKeyboard(),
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
  if (message?.text?.startsWith("/my")) {
    if (message.from) await sendMyBookings(env, String(message.chat.id), String(message.from.id));
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  const chatId = callback?.message?.chat.id;
  const data = callback?.data;
  if (!callback || !chatId || !data) return Response.json({ ok: true });

  if (data === "schedule") {
    const keyboard = await scheduleKeyboard(env);
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Выберите занятие");
    await sendTelegramMessage(
      env,
      String(chatId),
      keyboard.inline_keyboard.length ? "Выберите ближайшее занятие:" : "Сейчас нет доступных занятий.",
      keyboard.inline_keyboard.length ? keyboard : menuKeyboard(),
    );
    return Response.json({ ok: true });
  }
  if (data === "my_bookings") {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Показываю записи");
    await sendMyBookings(env, String(chatId), String(callback.from.id));
    return Response.json({ ok: true });
  }

  if (data.startsWith("repeat|")) {
    const bookingId = data.slice("repeat|".length);
    const booking = (await getTelegramBookings(env, String(callback.from.id))).find(
      (item) => item.id === bookingId,
    );
    if (!booking) {
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Запись не найдена");
      return Response.json({ ok: true });
    }
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Подтверждение отправлено");
    await sendTelegramMessage(
      env,
      String(chatId),
      `Запись подтверждена 🌿\n\n${booking.classType === "beginner" ? "Мягкий старт" : "Всё тело"}\n${formatClassDate(booking.classDate)} · ${booking.classTime} (Europe/Warsaw)${booking.meetUrl ? `\nGoogle Meet: ${booking.meetUrl}` : ""}`,
      bookingKeyboard(booking),
    );
    return Response.json({ ok: true });
  }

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
      await sendTelegramMessage(
        env,
        String(chatId),
        "Запись отменена. Будем рады видеть вас в другой раз.",
        { inline_keyboard: [[{ text: "Выбрать другое занятие", callback_data: "schedule" }]] },
      );
    }
  }

  return Response.json({ ok: true });
}
