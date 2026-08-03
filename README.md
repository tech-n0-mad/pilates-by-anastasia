# Pilates by Anastasia

Русскоязычный сайт онлайн-инструктора по Mat Pilates с записью через Telegram
или email, общей админкой и очередью уведомлений. Приложение работает на
[vinext](https://github.com/cloudflare/vinext), Cloudflare D1 и Sites.

Админка группирует записи по отдельным занятиям. Для каждого занятия можно
увидеть участников, отправить напоминание, отменить всё занятие с пояснением и
после его завершения отметить посещаемость.

## Prerequisites

- Node.js `>=22.13.0`

## Quick Start

```bash
npm install
npm run dev
npm run build
```

Скопируйте `.env.example` в `.env.local` для локальной настройки. Секреты не
должны попадать в Git.

## Основные команды

- `npm run dev` — локальный сайт
- `npm test` — сборка и проверка ключевого пользовательского пути
- `npm run db:generate` — миграции D1
- `npm run google:connect` — получение общего Gmail/Calendar refresh token
- `npm run telegram:webhook` — регистрация webhook Telegram-бота

## Уведомления

Приложение использует общий интерфейс уведомлений. Значение
`NOTIFICATION_PROVIDER=gmail` включает Gmail API; `resend` переключает отправку
на Resend без изменений в бронировании и шаблонах.

Записи сохраняются до отправки письма. Неудачные сообщения остаются в
transactional outbox и повторяются фоновым обработчиком или вручную из админки.
При отмене всего занятия участники получают отдельное уведомление через тот же
канал, которым они записывались.

## Google Calendar

Календарная интеграция односторонняя: D1 и админка остаются источником истины,
а Google Calendar получает отдельное 60-минутное событие и уникальную Meet-ссылку
для каждого занятия. Участники не добавляются гостями Google; приглашения и
напоминания по-прежнему отправляет приложение.

Безопасный порядок первого запуска:

1. Включить Google Calendar API в том же Google Cloud-проекте.
2. Создать в проектном Gmail отдельный календарь `Pilates by Anastasia` и
   скопировать его Calendar ID.
3. Выполнить `npm run google:connect`. Скрипт запросит только `gmail.send` и
   `calendar.events.owned`; новый refresh token заменяет прежний.
4. Добавить `GOOGLE_CALENDAR_ID`, оставить `CALENDAR_ENABLED=false` и выполнить
   ручную синхронизацию из админки.
5. Проверить события и уникальные Meet-ссылки, затем установить
   `CALENDAR_ENABLED=true`.

При выключенном Calendar или отсутствии ссылки конкретного занятия приложение
использует прежние `MEET_TUESDAY_URL` и `MEET_SATURDAY_URL`. Ежедневная
синхронизация поддерживает горизонт 35 дней и не переносит ручные изменения из
Google Calendar обратно на сайт.

## Workspace Auth Headers

OpenAI workspace sites can read the current user's email from
`oai-authenticated-user-email`.

SIWC-authenticated workspace sites may also receive
`oai-authenticated-user-full-name` when the user's SIWC profile has a non-empty
`name` claim. The full-name value is percent-encoded UTF-8 and is accompanied by
`oai-authenticated-user-full-name-encoding: percent-encoded-utf-8`.

Treat the full name as optional and fall back to email when it is absent:

```tsx
import { headers } from "next/headers";

export default async function Home() {
  const requestHeaders = await headers();
  const email = requestHeaders.get("oai-authenticated-user-email");
  const encodedFullName = requestHeaders.get("oai-authenticated-user-full-name");
  const fullName =
    encodedFullName &&
    requestHeaders.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
      ? decodeURIComponent(encodedFullName)
      : null;

  const displayName = fullName ?? email;
  // ...
}
```

## Optional Dispatch-Owned ChatGPT Sign-In

Import the ready-to-use helpers from `app/chatgpt-auth.ts` when the site needs
optional or required ChatGPT sign-in:

- Use `getChatGPTUser()` for optional signed-in UI.
- Use `requireChatGPTUser(returnTo)` for server-rendered pages that should send
  anonymous visitors through Sign in with ChatGPT.
- Use `chatGPTSignInPath(returnTo)` and `chatGPTSignOutPath(returnTo)` for
  browser links or actions.
- Pass a same-origin relative `returnTo` path for the destination after sign-in
  or sign-out. The helper validates and safely encodes it.
- Mark protected pages with `export const dynamic = "force-dynamic"` because
  they depend on per-request identity headers.

Dispatch owns `/signin-with-chatgpt`, `/signout-with-chatgpt`, `/callback`, the
OAuth cookies, and identity header injection. Do not implement app routes for
those reserved paths. Routes that do not import and call the helper remain
anonymous-compatible.

SIWC establishes identity only; it does not prove workspace membership. Use the
Sites hosting platform's access policy controls for workspace-wide restrictions,
or enforce explicit server-side membership or allowlist checks.

Use SIWC for account pages, user-specific dashboards, saved records, and write
actions tied to the current ChatGPT user. Leave public content anonymous.

## Useful Commands

- `npm run dev`: start local development
- `npm run build`: verify the vinext build output
- `npm test`: build the starter and verify its rendered loading skeleton
- `npm run db:generate`: generate Drizzle migrations after schema changes

## Learn More

- [vinext Documentation](https://github.com/cloudflare/vinext)
- [Drizzle D1 Guide](https://orm.drizzle.team/docs/get-started/d1-new)
