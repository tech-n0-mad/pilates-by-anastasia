import {
  cancelTelegramBooking,
  createBooking,
  getTelegramBookings,
  personalGoogleCalendarUrl,
  type TelegramBooking,
} from "@/lib/bookings";
import { getSessionOverrides } from "@/lib/class-sessions";
import { sendTelegramMessage } from "@/lib/outbox";
import { deleteTelegramMessage, editTelegramMessage } from "@/lib/telegram";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { buildUpcomingSlots, formatTelegramDate, getClassTitle, type ClassType } from "@/lib/schedule";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 5;

type TelegramUpdate = {
  message?: {
    message_id: number;
    text?: string;
    chat: { id: number };
    from?: { id: number; first_name?: string; username?: string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; first_name?: string; username?: string };
    message?: { message_id: number; chat: { id: number } };
  };
};

type TelegramEnv = ReturnType<typeof getRuntimeEnv>;

function cleanUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function linksKeyboard(env: TelegramEnv, includeBookings = true) {
  const buttons: Array<{ text: string; url?: string; callback_data?: string }> = [];
  if (includeBookings) buttons.push({ text: "Мои записи", callback_data: "my_bookings" });
  const channelUrl = cleanUrl(env.TELEGRAM_CHANNEL_URL);
  const siteUrl = cleanUrl(env.APP_BASE_URL);
  if (channelUrl) buttons.push({ text: "Telegram-канал", url: channelUrl });
  if (siteUrl) buttons.push({ text: "Сайт", url: siteUrl });
  return buttons.length ? { inline_keyboard: [buttons] } : undefined;
}

function scheduleNavigationKeyboard() {
  return {
    inline_keyboard: [[{ text: "Выбрать занятие", callback_data: "schedule" }]],
  };
}

async function answerCallback(token: string, callbackId: string, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackId, text }),
  });
}

function warsawMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}`;
}

async function scheduleKeyboard(env: TelegramEnv, requestedPage = 0) {
  const cancelled = new Set(
    (await getSessionOverrides(env))
      .filter((session) => session.status === "cancelled")
      .map((session) => session.id),
  );
  const slots = buildUpcomingSlots()
    .filter((slot) => slot.date.startsWith(warsawMonth()))
    .filter((slot) => !cancelled.has(`${slot.date}_${slot.classType}`));
  const totalPages = Math.max(1, Math.ceil(slots.length / PAGE_SIZE));
  const page = Math.min(Math.max(requestedPage, 0), totalPages - 1);
  const visibleSlots = slots.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const navigation: Array<{ text: string; callback_data: string }> = [];
  if (page > 0) navigation.push({ text: "←", callback_data: `schedule|${page - 1}` });
  if (totalPages > 1) navigation.push({ text: `${page + 1} / ${totalPages}`, callback_data: "page_info" });
  if (page < totalPages - 1) navigation.push({ text: "→", callback_data: `schedule|${page + 1}` });
  return {
    hasSlots: visibleSlots.length > 0,
    inline_keyboard: [
      ...visibleSlots.map((slot) => [{
        text: `${slot.title} · ${formatTelegramDate(slot.date)} · ${slot.time}`,
        callback_data: `book|${slot.date}|${slot.classType}`,
      }]),
      ...(navigation.length ? [navigation] : []),
      ...(linksKeyboard(env)?.inline_keyboard ?? []),
    ],
  };
}

function bookingKeyboard(booking: TelegramBooking) {
  const meetingActions: Array<{ text: string; url?: string; callback_data?: string }> = [];
  if (booking.meetUrl) meetingActions.push({ text: "Открыть Google Meet", url: booking.meetUrl });
  meetingActions.push({
    text: "Добавить в календарь",
    url: personalGoogleCalendarUrl({
      classDate: booking.classDate,
      classType: booking.classType,
      classTime: booking.classTime,
      timezone: "Europe/Warsaw",
      meetUrl: booking.meetUrl,
    }),
  });
  return {
    inline_keyboard: [
      meetingActions,
      [{ text: "Отменить запись", callback_data: `cancel|${booking.id}` }],
    ],
  };
}

function cancellationKeyboard(bookingId: string) {
  return {
    inline_keyboard: [[
      { text: "Да, отменить", callback_data: `cancel_confirm|${bookingId}` },
      { text: "Оставить запись", callback_data: `cancel_keep|${bookingId}` },
    ]],
  };
}

async function sendSchedule(env: TelegramEnv, chatId: string, page = 0, replaceMessageId?: number) {
  const keyboard = await scheduleKeyboard(env, page);
  const text = keyboard.hasSlots
    ? "Выберите ближайшее онлайн-занятие. Время указано по Кракову."
    : "В этом месяце больше нет доступных занятий. Пожалуйста, проверьте расписание на сайте.";
  const replyMarkup = keyboard.hasSlots ? { inline_keyboard: keyboard.inline_keyboard } : linksKeyboard(env);
  if (replaceMessageId) {
    await editTelegramMessage(env, chatId, replaceMessageId, text, replyMarkup);
  } else {
    await sendTelegramMessage(env, chatId, text, replyMarkup);
  }
}

async function sendAbout(env: TelegramEnv, chatId: string) {
  await sendTelegramMessage(
    env,
    chatId,
    "Онлайн-пилатес на мате в Google Meet.\n\nВторник · 19:00 — «Здоровая спина»\nСуббота · 09:00 — «Все тело»\nВремя указано по Кракову.\n\nЗанятие длится 60 минут; понадобится только коврик. Ссылку на Google Meet вы получите автоматически после записи.",
    linksKeyboard(env),
  );
}

async function sendMyBookings(env: TelegramEnv, chatId: string, userId: string) {
  const bookings = await getTelegramBookings(env, userId);
  if (!bookings.length) {
    await sendTelegramMessage(env, chatId, "У вас пока нет активных записей.", scheduleNavigationKeyboard());
    return;
  }
  await sendTelegramMessage(env, chatId, "Ваши ближайшие записи:");
  for (const booking of bookings) {
    await sendTelegramMessage(
      env,
      chatId,
      `${getClassTitle(booking.classType)}\n${formatTelegramDate(booking.classDate)} · ${booking.classTime} (Краков)`,
      bookingKeyboard(booking),
    );
  }
  await sendTelegramMessage(env, chatId, "Хотите выбрать ещё одно занятие?", scheduleNavigationKeyboard());
}

async function discardAttachment(env: TelegramEnv, chatId: string, messageId: number) {
  await deleteTelegramMessage(env, chatId, messageId).catch(() => undefined);
  await sendTelegramMessage(env, chatId, "Для записи используйте кнопки в сообщениях или Menu рядом со строкой ввода.");
}

export async function POST(request: Request): Promise<Response> {
  const env = getRuntimeEnv();
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.TELEGRAM_BOT_TOKEN) {
    return new Response("Telegram is not configured", { status: 503 });
  }
  if (request.headers.get("x-telegram-bot-api-secret-token") !== env.TELEGRAM_WEBHOOK_SECRET) {
    return new Response("Unauthorized", { status: 401 });
  }

  const update = (await request.json()) as TelegramUpdate;
  const message = update.message;
  if (message) {
    const chatId = String(message.chat.id);
    const text = message.text?.trim() ?? "";
    const command = text.split(/\s+/u)[0]?.split("@")[0];
    const userId = message.from ? String(message.from.id) : undefined;
    if (!text) {
      await discardAttachment(env, chatId, message.message_id);
      return Response.json({ ok: true });
    }
    if (command === "/start" || command === "/schedule") {
      await sendSchedule(env, chatId);
      return Response.json({ ok: true });
    }
    if (command === "/id") {
      await sendTelegramMessage(env, chatId, `Ваш Telegram chat ID: ${chatId}`);
      return Response.json({ ok: true });
    }
    if (command === "/bookings" || command === "/my") {
      if (userId) await sendMyBookings(env, chatId, userId);
      return Response.json({ ok: true });
    }
    if (command === "/about") {
      await sendAbout(env, chatId);
      return Response.json({ ok: true });
    }
    await sendTelegramMessage(env, chatId, "Для записи используйте кнопки в сообщениях или Menu рядом со строкой ввода.");
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  const chatId = callback?.message?.chat.id;
  const data = callback?.data;
  if (!callback || !chatId || !data) return Response.json({ ok: true });

  if (data === "my_bookings") {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Показываю записи");
    await sendMyBookings(env, String(chatId), String(callback.from.id));
    return Response.json({ ok: true });
  }
  if (data === "page_info") {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Выберите занятие или перейдите к другой странице");
    return Response.json({ ok: true });
  }
  if (data === "schedule" || data.startsWith("schedule|")) {
    const page = data.includes("|") ? Number(data.slice("schedule|".length)) : 0;
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Выберите занятие");
    await sendSchedule(env, String(chatId), Number.isSafeInteger(page) ? page : 0, callback.message?.message_id);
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
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, result.duplicate ? "Вы уже записаны" : "Запись подтверждена");
    } catch (error) {
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, error instanceof Error ? error.message.slice(0, 100) : "Не удалось записаться");
    }
    return Response.json({ ok: true });
  }
  if (data.startsWith("cancel_keep|")) {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Запись сохранена");
    await sendTelegramMessage(env, String(chatId), "Хорошо, ваша запись остаётся активной.");
    return Response.json({ ok: true });
  }
  if (data.startsWith("cancel_confirm|")) {
    const bookingId = data.slice("cancel_confirm|".length);
    const result = await cancelTelegramBooking(env, bookingId, String(callback.from.id));
    const text = result === "cancelled" ? "Запись отменена" : result === "already_cancelled" ? "Запись уже была отменена" : "Не удалось отменить запись";
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, text);
    if (result === "cancelled") await sendSchedule(env, String(chatId));
    return Response.json({ ok: true });
  }
  if (data.startsWith("cancel|")) {
    const bookingId = data.slice("cancel|".length);
    const booking = (await getTelegramBookings(env, String(callback.from.id))).find((item) => item.id === bookingId);
    if (!booking) {
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Запись не найдена");
      return Response.json({ ok: true });
    }
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, "Подтвердите отмену");
    await sendTelegramMessage(
      env,
      String(chatId),
      `Отменить запись на «${getClassTitle(booking.classType)}»?\n${formatTelegramDate(booking.classDate)} · ${booking.classTime} (Краков)`,
      cancellationKeyboard(bookingId),
    );
  }

  return Response.json({ ok: true });
}
