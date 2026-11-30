import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(path) {
  return (await readFile(new URL(path, root), "utf8")).replaceAll("\r\n", "\n");
}

test("landing page exposes Telegram and email booking paths", async () => {
  const [page, booking, layout] = await Promise.all([
    source("app/Home.tsx"),
    source("app/BookingSection.tsx"),
    source("messages/ru.ts"),
  ]);
  const content = `${page}\n${booking}\n${layout}`;
  assert.match(content, /Google Meet/);
  assert.match(content, /Записаться в Telegram/);
  assert.match(content, /Запишитесь прямо на сайте или через бота в Telegram\.\s+Ссылка/);
  assert.match(booking, /WARSAW_TIMEZONE/);
  assert.match(content, /обработку имени и электронной почты/);
  assert.match(booking, /placeholder=\{booking\.form\.namePlaceholder\}/);
  assert.match(booking, /placeholder=\{booking\.form\.emailPlaceholder\}/);
  assert.match(layout, /Как к вам обращаться/);
  assert.match(layout, /На этот адрес придет ссылка на занятие/);
  assert.doesNotMatch(content, /Zoom|демо-форма|hello@example\.com/i);
  assert.doesNotMatch(booking, /Часовой пояс: Europe\/Warsaw/);
  assert.match(page, /href="#about"[\s\S]*href="#method"[\s\S]*href="#classes"/);
  assert.match(layout, /Расписание и цены/);
  assert.match(layout, /ПИЛАТЕС НА МАТЕ · ОНЛАЙН/);
  assert.doesNotMatch(page, /ОНЛАЙН И В КРАКОВЕ/);
  assert.match(page, /buymeacoffee\.com\/pilates_by_anastasia/);
  assert.match(layout, /Если занятия вам нравятся, вы можете поддержать меня и угостить кофе через Buy Me a Coffee\./);
  assert.doesNotMatch(page, /coffee-pilates-support-transparent\.png/);
  assert.match(page, /className="classesLead"/);
  assert.match(layout, /Мягкая сила/);
  assert.match(layout, /Политика конфиденциальности/);
});

test("landing header, hero, about copy, and favicon use the Pilates brand", async () => {
  const [page, css, layout, copy] = await Promise.all([
    source("app/Home.tsx"),
    source("app/globals.css"),
    source("app/SiteLayout.tsx"),
    source("messages/ru.ts"),
  ]);
  assert.match(copy, /approach: "Подход"/);
  assert.match(copy, /Расписание и цены/);
  assert.match(copy, /помогает чувствовать/);
  assert.doesNotMatch(page, /className="heroFoot"/);
  assert.match(copy, /Я работаю в IT/);
  assert.match(copy, /Обучение по программе Mat Pilates, 2026/);
  assert.doesNotMatch(page, /Краков · онлайн по всему миру/);
  assert.match(css, /\.navCta[\s\S]*border-radius: 12px/);
  assert.match(css, /\.nav \{[\s\S]*position: fixed/);
  assert.match(css, /\.nav nav a \{ font-size: 14px/);
  assert.match(css, /\.navCta[^}]*font-size: 14px/);
  assert.match(css, /\.heroActions \.textLink \{ font-size: 16px/);
  assert.match(css, /\.supportButton[^}]*color: var\(--ink\); font-size: inherit/);
  assert.match(css, /grid-template-columns: 1fr 1fr;\n  gap: 0;/);
  assert.match(css, /\.heroVisual \{[\s\S]*position: relative;[\s\S]*width: min\(100%, 650px\);[\s\S]*aspect-ratio: 1 \/ 1;[\s\S]*overflow: hidden;/);
  assert.match(css, /object-position: center 45%/);
  assert.match(css, /\.portraitShape \{[\s\S]*border-radius: 32px/);
  assert.match(css, /\.portraitShape \{[\s\S]*width: min\(100%, 520px\);[\s\S]*aspect-ratio: 4 \/ 5;/);
  assert.match(css, /\.portraitShape img \{[^}]*position: absolute;[^}]*object-position: center center;/);
  assert.match(layout, /shoulder-bridge-logo\.png/);
  assert.doesNotMatch(layout, /favicon\.svg/);
  assert.match(page, /hero-anastasia-cat\.png/);
  assert.match(page, /about-mat1-manual\.png/);
  assert.doesNotMatch(page, /hero-shoulder-bridge\.png/);
});

test("editorial header mark and updated approach copy are present", async () => {
  const [page, css, copy] = await Promise.all([
    source("app/Home.tsx"),
    source("app/globals.css"),
    source("messages/ru.ts"),
  ]);
  assert.match(page, /className="brandWord">Pilates/);
  assert.match(page, /className="brandBy">by Anastasia/);
  assert.match(css, /\.brandWord/);
  assert.match(css, /\.brandBy::before/);
  assert.match(copy, /Мой подход — плавные занятия с понятной структурой/);
  assert.match(copy, /Упражнения сгруппированы так, чтобы занятие проходило эффективно/);
  assert.match(copy, /Под ваш уровень/);
  assert.match(copy, /Внимание к технике/);
  assert.match(copy, /Плавный флоу/);
  assert.match(copy, /title: "Обо мне"/);
  assert.match(copy, /Привет, я Настя/);
  assert.doesNotMatch(page, /теперь веду занятия — онлайн и в Кракове/);
  assert.doesNotMatch(page, /Упражнения сгруппированы так,<br \/>/);
  assert.doesNotMatch(css, /\.benefit h3 \{ text-align: center/);
  assert.match(css, /\.benefit p \{[^}]*font-size: 16px/);
  assert.match(copy, /Здоровая спина/);
  assert.match(copy, /Все тело/);
});

test("notification providers share the same contract", async () => {
  const [types, gmail, resend, outbox] = await Promise.all([
    source("lib/notifications/types.ts"),
    source("lib/notifications/gmail.ts"),
    source("lib/notifications/resend.ts"),
    source("lib/outbox.ts"),
  ]);
  for (const operation of [
    "sendBookingConfirmation",
    "sendReminder",
    "sendCancellation",
    "sendClassCancellation",
    "sendAdminBooking",
    "sendAdminCancellation",
  ]) {
    assert.match(types, new RegExp(operation));
    assert.match(gmail, new RegExp(operation));
    assert.match(resend, new RegExp(operation));
  }
  assert.match(outbox, /status IN \('pending', 'failed'\)/);
  assert.match(outbox, /enqueueUpcomingReminders/);
  assert.match(outbox, /reminder-\$\{booking\.id\}/);
  assert.match(outbox, /admin_cancellation/);
});

test("class sessions support cancellation and attendance", async () => {
  const [schema, sessions, detailPage, attendanceManager, cancelRoute, attendanceRoute, scheduleApi, booking] =
    await Promise.all([
      source("db/schema.ts"),
      source("lib/class-sessions.ts"),
      source("app/admin/classes/[sessionId]/page.tsx"),
      source("app/admin/classes/[sessionId]/AttendanceManager.tsx"),
      source("app/api/admin/classes/cancel/route.ts"),
      source("app/api/admin/classes/attendance/route.ts"),
      source("app/api/schedule/route.ts"),
      source("app/BookingSection.tsx"),
    ]);
  assert.match(schema, /classSessions/);
  assert.match(schema, /attendanceStatus/);
  assert.match(sessions, /cancelClassSession/);
  assert.match(sessions, /class_cancellation/);
  assert.match(sessions, /markAllAttended/);
  assert.match(detailPage, /AttendanceManager/);
  assert.match(attendanceManager, /Отметить всех пришедшими/);
  assert.match(attendanceManager, /fetch\("\/api\/admin\/classes\/attendance"/);
  assert.match(attendanceRoute, /application\/json/);
  assert.match(detailPage, /Причина или пояснение/);
  assert.match(booking, /schedule\.slot\.cancelled/);
  assert.match(scheduleApi, /getSessionOverrides/);
  for (const route of [cancelRoute, attendanceRoute]) {
    assert.match(route, /getAuthorizedAdmin/);
    assert.match(route, /export async function POST/);
  }
});

test("cancellation is signed and only mutates through POST", async () => {
  const [security, page, route] = await Promise.all([
    source("lib/security.ts"),
    source("app/CancelBookingPage.tsx"),
    source("app/api/bookings/cancel/route.ts"),
  ]);
  assert.match(security, /HMAC/);
  assert.match(security, /\[A-Za-z0-9_-\]\{40\}/);
  assert.match(page, /method="post"/);
  assert.doesNotMatch(page, /cancelBooking/);
  assert.match(route, /export async function POST/);
  assert.match(route, /verifyCancellationToken/);
});

test("booking confirmation offers secure personal calendar options", async () => {
  const [templates, booking, calendarRoute] = await Promise.all([
    source("lib/notifications/templates.ts"),
    source("lib/bookings.ts"),
    source("app/api/bookings/calendar/route.ts"),
  ]);
  assert.match(templates, /Добавить в Google Calendar/);
  assert.match(templates, /Скачать приглашение \.ics/);
  assert.match(booking, /calendar\.google\.com\/calendar\/render/);
  assert.match(booking, /calendarUrl/);
  assert.match(booking, /personalGoogleCalendarUrl/);
  assert.match(calendarRoute, /verifyCancellationToken/);
  assert.match(calendarRoute, /b\.status = 'booked'/);
  assert.match(calendarRoute, /text\/calendar/);
  assert.match(calendarRoute, /Europe\/Warsaw/);
});

test("admin workspace separates schedule, integrations, and delivery", async () => {
  const [page, settings, delivery, toast, cancelRoute, retryRoute, retryOneRoute, telegramRoute, telegram, booking] = await Promise.all([
    source("app/admin/page.tsx"),
    source("app/admin/settings/page.tsx"),
    source("app/admin/delivery/page.tsx"),
    source("app/admin/AdminToast.tsx"),
    source("app/api/admin/bookings/cancel/route.ts"),
    source("app/api/admin/bookings/retry/route.ts"),
    source("app/api/admin/outbox/retry-one/route.ts"),
    source("app/api/admin/telegram/webhook/route.ts"),
    source("lib/telegram.ts"),
    source("app/BookingSection.tsx"),
  ]);
  assert.match(page, /Расписание/);
  assert.match(page, /adminMonthGroup/);
  assert.match(page, /Опыт проекта/);
  assert.match(page, /completedSessionIds/);
  assert.match(settings, /еженедельной очистки устаревших данных/);
  assert.match(booking, /href="https:\/\/t\.me\/PilatesByAnastasiaBot\?start=booking"/);
  assert.match(settings, /Google Calendar/);
  assert.match(settings, /Telegram-бот/);
  assert.match(settings, /Gmail и доставка/);
  assert.match(delivery, /Журнал доставки/);
  assert.match(delivery, /booking_reminder/);
  assert.match(delivery, /class_cancellation/);
  assert.match(delivery, /params\.view === "all"/);
  assert.match(delivery, /Все уведомления/);
  assert.match(delivery, /last_error/);
  assert.match(delivery, /retry-one/);
  assert.match(toast, /history\.replaceState/);
  assert.match(toast, /searchParams\.delete\("action"\)/);
  for (const route of [cancelRoute, retryRoute, retryOneRoute, telegramRoute]) {
    assert.match(route, /getAuthorizedAdmin/);
    assert.match(route, /export async function POST/);
  }
  assert.match(telegram, /getWebhookInfo/);
  assert.match(telegram, /setWebhook/);
  assert.match(telegram, /drop_pending_updates: false/);
});

test("reminders have protected automatic and manual triggers", async () => {
  const [cronRoute, adminRoute, workflow, attendanceManager] = await Promise.all([
    source("app/api/cron/reminders/route.ts"),
    source("app/api/admin/bookings/remind/route.ts"),
    source(".github/workflows/send-reminders.yml"),
    source("app/admin/classes/[sessionId]/AttendanceManager.tsx"),
  ]);
  assert.match(cronRoute, /CRON_SECRET/);
  assert.match(cronRoute, /authorization/);
  assert.match(cronRoute, /enqueueUpcomingReminders/);
  assert.match(adminRoute, /getAuthorizedAdmin/);
  assert.match(adminRoute, /enqueueManualReminder/);
  assert.match(workflow, /cron: "0 19 \* \* 1"/);
  assert.match(workflow, /cron: "0 9 \* \* 5"/);
  assert.match(workflow, /timezone: "Europe\/Warsaw"/);
  assert.match(workflow, /REMINDER_CRON_SECRET/);
  assert.match(attendanceManager, /Отправить напоминание/);
});

test("Google Calendar uses an adapter, unique Meet events, and one-way sync", async () => {
  const [
    schema,
    types,
    google,
    sync,
    adminRoute,
    cronRoute,
    workflow,
    oauth,
    bookings,
    outbox,
  ] = await Promise.all([
    source("db/schema.ts"),
    source("lib/calendar/types.ts"),
    source("lib/calendar/google.ts"),
    source("lib/calendar-sync.ts"),
    source("app/api/admin/calendar/sync/route.ts"),
    source("app/api/cron/calendar-sync/route.ts"),
    source(".github/workflows/sync-calendar.yml"),
    source("scripts/gmail-oauth.mjs"),
    source("lib/bookings.ts"),
    source("lib/outbox.ts"),
  ]);

  for (const field of [
    "googleCalendarEventId",
    "googleCalendarHtmlLink",
    "meetUrl",
    "calendarSyncStatus",
    "calendarLastError",
    "calendarSyncedAt",
  ]) {
    assert.match(schema, new RegExp(field));
  }
  assert.match(types, /interface CalendarProvider/);
  assert.match(types, /createEvent/);
  assert.match(types, /updateEvent/);
  assert.match(types, /deleteEvent/);
  assert.match(google, /conferenceDataVersion=1/);
  assert.match(google, /createRequest/);
  assert.match(google, /base32Hex/);
  assert.match(google, /Europe\/Warsaw/);
  assert.match(google, /sendUpdates=none/);
  assert.doesNotMatch(google, /attendees/);
  assert.match(sync, /buildUpcomingSlots\(new Date\(\), 35\)/);
  assert.match(sync, /google_calendar_event_id/);
  assert.match(sync, /calendar_sync_status = 'error'/);
  assert.match(adminRoute, /getAuthorizedAdmin/);
  assert.match(cronRoute, /CRON_SECRET/);
  assert.match(cronRoute, /isCalendarEnabled/);
  assert.match(workflow, /timezone: "Europe\/Warsaw"/);
  assert.match(oauth, /calendar\.events\.owned/);
  assert.match(oauth, /gmail\.send/);
  assert.match(bookings, /isCalendarEnabled/);
  assert.match(outbox, /LEFT JOIN class_sessions/);
});

test("launch safeguards protect the form and expose automation health", async () => {
  const [protection, bookingRoute, settings, reminders, calendar, retention, workflow, privacy] = await Promise.all([
    source("lib/booking-protection.ts"),
    source("app/api/bookings/route.ts"),
    source("app/admin/settings/page.tsx"),
    source("app/api/cron/reminders/route.ts"),
    source("app/api/cron/calendar-sync/route.ts"),
    source("app/api/cron/data-retention/route.ts"),
    source(".github/workflows/data-retention.yml"),
    source("messages/ru.ts"),
  ]);
  assert.match(protection, /MAX_ATTEMPTS = 6/);
  assert.match(protection, /turnstile\/v0\/siteverify/);
  assert.match(bookingRoute, /allowBookingAttempt/);
  assert.match(bookingRoute, /verifyTurnstile/);
  assert.match(settings, /Фоновые задачи/);
  assert.match(reminders, /recordSystemJob/);
  assert.match(calendar, /recordSystemJob/);
  assert.match(retention, /365 \* 24/);
  assert.match(workflow, /data-retention/);
  assert.match(privacy, /12 месяцев/);
});

test("Telegram uses a compact schedule flow and safe bot menu", async () => {
  const [webhook, bookings, outbox, telegram] = await Promise.all([
    source("app/api/telegram/webhook/route.ts"),
    source("lib/bookings.ts"),
    source("lib/outbox.ts"),
    source("lib/telegram.ts"),
  ]);
  assert.match(webhook, /Мои записи/);
  assert.match(webhook, /Выбрать занятие/);
  assert.match(webhook, /PAGE_SIZE = 5/);
  assert.match(webhook, /warsawMonth/);
  assert.match(webhook, /schedule\|\$\{page/);
  assert.match(webhook, /editTelegramMessage/);
  assert.match(webhook, /formatTelegramDate/);
  assert.match(webhook, /Telegram-канал/);
  assert.match(webhook, /discardAttachment/);
  assert.match(webhook, /deleteTelegramMessage/);
  assert.doesNotMatch(webhook, /is_persistent: true/);
  assert.doesNotMatch(webhook, /Главное меню/);
  assert.match(webhook, /getTelegramBookings/);
  assert.doesNotMatch(webhook, /Повторить подтверждение/);
  assert.match(webhook, /Открыть Google Meet/);
  assert.match(webhook, /Добавить в календарь/);
  assert.match(webhook, /cancel_confirm\|/);
  assert.match(webhook, /Оставить запись/);
  assert.match(webhook, /formatTelegramDate\(booking\.classDate\).*Краков/s);
  assert.match(telegram, /О занятиях/);
  assert.match(telegram, /setMyCommands/);
  assert.match(telegram, /setChatMenuButton/);
  assert.match(telegram, /editMessageText/);
  assert.doesNotMatch(telegram, /command: "start"/);
  assert.match(bookings, /telegram_user_id = \?/);
  assert.match(webhook, /result\.duplicate \? "Вы уже записаны" : "Запись подтверждена"/);
  assert.match(outbox, /Мои записи/);
  assert.match(outbox, /Добавить в календарь/);
  assert.doesNotMatch(outbox, /Telegram-канал/);
  assert.doesNotMatch(outbox, /Сайт/);
  assert.match(bookings, /personalGoogleCalendarUrl/);
});
