import {
  cancelTelegramBooking,
  createBooking,
  getTelegramBookings,
  getTelegramCancellation,
  personalGoogleCalendarUrl,
  type TelegramBooking,
} from "@/lib/bookings";
import { getSessionOverrides } from "@/lib/class-sessions";
import { attemptOutboxDelivery, sendTelegramMessage } from "@/lib/outbox";
import { deleteTelegramMessage, editTelegramMessage, setTelegramChatCommands } from "@/lib/telegram";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { buildUpcomingSlots, CLASS_SCHEDULE, WARSAW_TIMEZONE } from "@/lib/schedule";
import { getTelegramLocale, setTelegramLocale, telegramClassTime, telegramClassTitle, telegramText } from "@/lib/telegram-language";
import { BookingError } from "@/lib/booking-error";
import type { Locale } from "@/messages";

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

function linksKeyboard(env: TelegramEnv, locale: Locale) {
  const buttons: Array<{ text: string; url?: string; callback_data?: string }> = [];
  buttons.push({ text: telegramText[locale].bookings, callback_data: "my_bookings" });
  const channelUrl = cleanUrl(env.TELEGRAM_CHANNEL_URL);
  const siteUrl = cleanUrl(env.APP_BASE_URL);
  if (channelUrl) buttons.push({ text: telegramText[locale].channel, url: channelUrl });
  if (siteUrl) buttons.push({ text: telegramText[locale].website, url: siteUrl });
  return { inline_keyboard: [
    buttons,
    [{ text: telegramText[locale].language, callback_data: "language" }],
  ] };
}

function languageKeyboard() {
  return { inline_keyboard: [[
    { text: "English", callback_data: "language|en" },
    { text: "Русский", callback_data: "language|ru" },
  ]] };
}

function scheduleNavigationKeyboard(locale: Locale) {
  return {
    inline_keyboard: [[{ text: telegramText[locale].choose, callback_data: "schedule" }]],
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

async function scheduleKeyboard(env: TelegramEnv, locale: Locale, requestedPage = 0) {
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
        text: `${telegramClassTitle(locale, slot.classType)} · ${telegramClassTime(locale, slot.classType, slot.time, slot.date)}`,
        callback_data: `book|${slot.date}|${slot.classType}`,
      }]),
      ...(navigation.length ? [navigation] : []),
      ...linksKeyboard(env, locale).inline_keyboard,
    ],
  };
}

function bookingKeyboard(booking: TelegramBooking, locale: Locale) {
  const meetingActions: Array<{ text: string; url?: string; callback_data?: string }> = [];
  if (booking.meetUrl) meetingActions.push({ text: telegramText[locale].meet, url: booking.meetUrl });
  meetingActions.push({
    text: telegramText[locale].calendar,
    url: personalGoogleCalendarUrl({
      classDate: booking.classDate,
      classType: booking.classType,
      classTime: booking.classTime,
      timezone: WARSAW_TIMEZONE,
      meetUrl: booking.meetUrl,
    }, locale),
  });
  return {
    inline_keyboard: [
      meetingActions,
      [{ text: telegramText[locale].cancel, callback_data: `cancel|${booking.id}` }],
    ],
  };
}

function cancellationKeyboard(bookingId: string, locale: Locale) {
  return {
    inline_keyboard: [[
      { text: telegramText[locale].yesCancel, callback_data: `cancel_confirm|${bookingId}` },
      { text: telegramText[locale].keep, callback_data: `cancel_keep|${bookingId}` },
    ]],
  };
}

async function sendSchedule(env: TelegramEnv, chatId: string, locale: Locale, page = 0, replaceMessageId?: number) {
  const keyboard = await scheduleKeyboard(env, locale, page);
  const text = keyboard.hasSlots
    ? telegramText[locale].schedule
    : telegramText[locale].noSlots;
  const replyMarkup = keyboard.hasSlots ? { inline_keyboard: keyboard.inline_keyboard } : linksKeyboard(env, locale);
  if (replaceMessageId) {
    await editTelegramMessage(env, chatId, replaceMessageId, text, replyMarkup);
  } else {
    await sendTelegramMessage(env, chatId, text, replyMarkup);
  }
}

async function sendAbout(env: TelegramEnv, chatId: string, locale: Locale) {
  await sendTelegramMessage(
    env,
    chatId,
    [
      telegramText[locale].aboutIntro,
      Object.values(CLASS_SCHEDULE).map(({ classType, time, weekday }) =>
        `${new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 7 + weekday)))} · ${telegramClassTitle(locale, classType)} · ${telegramClassTime(locale, classType, time)}`
      ).join("\n"),
      telegramText[locale].aboutDetails,
    ].join("\n\n"),
    linksKeyboard(env, locale),
  );
}

async function sendMyBookings(env: TelegramEnv, chatId: string, userId: string, locale: Locale) {
  const bookings = await getTelegramBookings(env, userId, new Date());
  if (!bookings.length) {
    await sendTelegramMessage(env, chatId, telegramText[locale].noBookings, scheduleNavigationKeyboard(locale));
    return;
  }
  await sendTelegramMessage(env, chatId, telegramText[locale].upcoming);
  for (const booking of bookings) {
    await sendTelegramMessage(
      env,
      chatId,
      `${telegramClassTitle(locale, booking.classType)}\n${telegramClassTime(locale, booking.classType, booking.classTime, booking.classDate)}`,
      bookingKeyboard(booking, locale),
    );
  }
  await sendTelegramMessage(env, chatId, telegramText[locale].another, scheduleNavigationKeyboard(locale));
}

async function discardAttachment(env: TelegramEnv, chatId: string, messageId: number, locale: Locale) {
  await deleteTelegramMessage(env, chatId, messageId).catch(() => undefined);
  await sendTelegramMessage(env, chatId, telegramText[locale].guidance);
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
    const locale = await getTelegramLocale(env, userId);
    if (command === "/language") {
      await sendTelegramMessage(env, chatId, telegramText[locale].chooseLanguage, languageKeyboard());
      return Response.json({ ok: true });
    }
    if (!text) {
      await discardAttachment(env, chatId, message.message_id, locale);
      return Response.json({ ok: true });
    }
    if (command === "/start" || command === "/schedule") {
      if (command === "/start" && chatId === userId) {
        await setTelegramChatCommands(env, chatId, locale);
      }
      await sendSchedule(env, chatId, locale);
      return Response.json({ ok: true });
    }
    if (command === "/id") {
      await sendTelegramMessage(env, chatId, `${telegramText[locale].chatId} ${chatId}`);
      return Response.json({ ok: true });
    }
    if (command === "/bookings" || command === "/my") {
      if (userId) await sendMyBookings(env, chatId, userId, locale);
      return Response.json({ ok: true });
    }
    if (command === "/about") {
      await sendAbout(env, chatId, locale);
      return Response.json({ ok: true });
    }
    await sendTelegramMessage(env, chatId, telegramText[locale].guidance);
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  const chatId = callback?.message?.chat.id;
  const data = callback?.data;
  if (!callback || !chatId || !data) return Response.json({ ok: true });

  const userId = String(callback.from.id);
  const locale = await getTelegramLocale(env, userId);
  if (data === "language") {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].chooseLanguage);
    await sendTelegramMessage(env, String(chatId), telegramText[locale].chooseLanguage, languageKeyboard());
    return Response.json({ ok: true });
  }
  if (data === "language|en" || data === "language|ru") {
    const selected = data === "language|en" ? "en" : "ru";
    await setTelegramLocale(env, userId, selected);
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[selected].languageSaved);
    if (String(chatId) === userId) await setTelegramChatCommands(env, String(chatId), selected);
    await sendSchedule(env, String(chatId), selected);
    return Response.json({ ok: true });
  }
  if (data === "my_bookings") {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].showing);
    await sendMyBookings(env, String(chatId), userId, locale);
    return Response.json({ ok: true });
  }
  if (data === "page_info") {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].page);
    return Response.json({ ok: true });
  }
  if (data === "schedule" || data.startsWith("schedule|")) {
    const page = data.includes("|") ? Number(data.slice("schedule|".length)) : 0;
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].choose);
    await sendSchedule(env, String(chatId), locale, Number.isSafeInteger(page) ? page : 0, callback.message?.message_id);
    return Response.json({ ok: true });
  }
  if (data.startsWith("book|")) {
    const [, classDate, classType] = data.split("|");
    if (classType !== "beginner" && classType !== "experienced") {
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].unavailable);
      return Response.json({ ok: true });
    }
    try {
      const origin = env.APP_BASE_URL?.replace(/\/$/u, "") ?? new URL(request.url).origin;
      const result = await createBooking(env, {
        source: "telegram",
        name: callback.from.first_name ?? callback.from.username ?? telegramText[locale].participant,
        telegramUserId: String(callback.from.id),
        telegramChatId: String(chatId),
        classDate,
        classType,
        locale,
        origin,
      }, (ids) => attemptOutboxDelivery(env, ids));
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, result.duplicate ? telegramText[locale].duplicate : telegramText[locale].confirmed);
    } catch (error) {
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, error instanceof BookingError
        ? error.code === "invalidName" ? telegramText[locale].invalidName
          : error.code === "unavailable" || error.code === "cancelled" ? telegramText[locale].unavailable
          : telegramText[locale].bookingFailed
        : telegramText[locale].bookingFailed);
    }
    return Response.json({ ok: true });
  }
  if (data.startsWith("cancel_keep|")) {
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].kept);
    await sendTelegramMessage(env, String(chatId), telegramText[locale].stillActive);
    return Response.json({ ok: true });
  }
  if (data.startsWith("cancel_confirm|")) {
    const bookingId = data.slice("cancel_confirm|".length);
    const result = await cancelTelegramBooking(env, bookingId, String(callback.from.id));
    const text = result === "cancelled" ? telegramText[locale].cancelled
      : result === "already_cancelled" ? telegramText[locale].alreadyCancelled
      : result === "closed" ? telegramText[locale].cancellationClosed
      : telegramText[locale].cancelFailed;
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, text);
    if (result === "cancelled") await sendSchedule(env, String(chatId), locale);
    return Response.json({ ok: true });
  }
  if (data.startsWith("cancel|")) {
    const bookingId = data.slice("cancel|".length);
    const userId = String(callback.from.id);
    const booking = await getTelegramCancellation(env, bookingId, userId);
    if (booking.state !== "eligible") {
      const text = booking.state === "closed" ? telegramText[locale].cancellationClosed
        : booking.state === "already_cancelled" ? telegramText[locale].alreadyCancelled
        : telegramText[locale].notFound;
      await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, text);
      return Response.json({ ok: true });
    }
    await answerCallback(env.TELEGRAM_BOT_TOKEN, callback.id, telegramText[locale].confirmCancel);
    await sendTelegramMessage(
      env,
      String(chatId),
      `${telegramText[locale].cancelQuestion} «${telegramClassTitle(locale, booking.classType)}»?\n${telegramClassTime(locale, booking.classType, booking.classTime, booking.classDate)}`,
      cancellationKeyboard(bookingId, locale),
    );
  }

  return Response.json({ ok: true });
}
