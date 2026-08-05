import type { RuntimeEnv } from "@/lib/runtime-env";

type TelegramApiResponse<T> = {
  ok?: boolean;
  description?: string;
  result?: T;
};

async function telegramRequest<T>(
  token: string,
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as TelegramApiResponse<T>;
  if (!response.ok || !payload.ok || payload.result === undefined) {
    throw new Error(payload.description ?? `Telegram отклонил ${method}`);
  }
  return payload.result;
}

type TelegramWebhookInfo = {
  url?: string;
  pending_update_count?: number;
  last_error_date?: number;
  last_error_message?: string;
};

export type TelegramWebhookStatus = {
  configured: boolean;
  connected: boolean;
  botUsername?: string;
  expectedUrl?: string;
  currentUrl?: string;
  pendingUpdates: number;
  lastErrorMessage?: string;
  checkError?: string;
};

function settings(env: RuntimeEnv) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const baseUrl = env.APP_BASE_URL?.trim().replace(/\/$/u, "");
  const botUsername = env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/u, "");
  return {
    token,
    secret,
    botUsername,
    expectedUrl: baseUrl ? `${baseUrl}/api/telegram/webhook` : undefined,
  };
}

export async function getTelegramWebhookStatus(
  env: RuntimeEnv,
): Promise<TelegramWebhookStatus> {
  const config = settings(env);
  const configured = Boolean(
    config.token && config.secret && config.botUsername && config.expectedUrl,
  );
  const fallback: TelegramWebhookStatus = {
    configured,
    connected: false,
    botUsername: config.botUsername,
    expectedUrl: config.expectedUrl,
    pendingUpdates: 0,
  };
  if (!configured || !config.token) return fallback;

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${config.token}/getWebhookInfo`,
    );
    const payload = (await response.json()) as TelegramApiResponse<TelegramWebhookInfo>;
    if (!response.ok || !payload.ok || !payload.result) {
      return {
        ...fallback,
        checkError: payload.description ?? "Telegram не вернул состояние webhook",
      };
    }
    return {
      ...fallback,
      connected: payload.result.url === config.expectedUrl,
      currentUrl: payload.result.url,
      pendingUpdates: payload.result.pending_update_count ?? 0,
      lastErrorMessage: payload.result.last_error_message,
    };
  } catch {
    return {
      ...fallback,
      checkError: "Не удалось связаться с Telegram",
    };
  }
}

export async function registerTelegramWebhook(env: RuntimeEnv): Promise<void> {
  const config = settings(env);
  if (!config.token || !config.secret || !config.expectedUrl) {
    throw new Error("Telegram настроен не полностью");
  }

  await telegramRequest<true>(config.token, "setWebhook", {
    url: config.expectedUrl,
    secret_token: config.secret,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false,
  });
  await telegramRequest<true>(config.token, "setMyCommands", {
    commands: [
      { command: "schedule", description: "Выбрать занятие" },
      { command: "bookings", description: "Мои записи" },
      { command: "about", description: "О занятиях" },
    ],
  });
  await telegramRequest<true>(config.token, "setChatMenuButton", {
    menu_button: { type: "commands" },
  });
}

export async function deleteTelegramMessage(
  env: RuntimeEnv,
  chatId: string,
  messageId: number,
): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return;
  await telegramRequest<true>(token, "deleteMessage", {
    chat_id: chatId,
    message_id: messageId,
  });
}

export async function editTelegramMessage(
  env: RuntimeEnv,
  chatId: string,
  messageId: number,
  text: string,
  replyMarkup?: unknown,
): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error("Telegram is not configured: missing TELEGRAM_BOT_TOKEN");
  await telegramRequest<unknown>(token, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}
