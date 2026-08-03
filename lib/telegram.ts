import type { RuntimeEnv } from "@/lib/runtime-env";

type TelegramApiResponse<T> = {
  ok?: boolean;
  description?: string;
  result?: T;
};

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

  const response = await fetch(
    `https://api.telegram.org/bot${config.token}/setWebhook`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: config.expectedUrl,
        secret_token: config.secret,
        allowed_updates: ["message", "callback_query"],
        drop_pending_updates: false,
      }),
    },
  );
  const payload = (await response.json()) as TelegramApiResponse<true>;
  if (!response.ok || !payload.ok) {
    throw new Error(payload.description ?? "Telegram отклонил webhook");
  }
}
