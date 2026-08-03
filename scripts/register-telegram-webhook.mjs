const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const baseUrl = process.env.APP_BASE_URL?.replace(/\/$/u, "");

if (!token || !secret || !baseUrl) {
  console.error(
    "Добавьте TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET и APP_BASE_URL в .env.local.",
  );
  process.exit(1);
}

const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    url: `${baseUrl}/api/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false,
  }),
});
const payload = await response.json();
if (!response.ok || !payload.ok) {
  console.error(payload);
  process.exit(1);
}
console.log("Telegram webhook зарегистрирован.");
