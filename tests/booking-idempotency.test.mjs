import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { Miniflare } from "miniflare";
import ts from "typescript";
import React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToReadableStream } from "react-dom/server";

function loadBookingModules(env, fetch = () => { throw new Error("External delivery is disabled"); }, adminRequest, clock = Date) {
  const modules = new Map();
  const root = new URL("../", import.meta.url);
  function load(path, parent = root) {
    if (path === "cloudflare:workers") return { env };
    if (path === "vinext/server/image-optimization") return {};
    if (path === "vinext/server/app-router-entry") return {
      default: {
        fetch(request) {
          const route = load(`@/app${new URL(request.url).pathname}/route`);
          return route[request.method](request);
        },
      },
    };
    if (adminRequest) {
      if (path === "react") return React;
      if (path === "react/jsx-runtime") return jsxRuntime;
      if (path.endsWith(".css")) return {};
      if (path === "next/link") return { default: (props) => React.createElement("a", props) };
      if (path === "next/headers") return {
        headers: async () => new Headers(adminRequest.email ? { "oai-authenticated-user-email": adminRequest.email } : {}),
        cookies: async () => ({ get: () => ({ value: adminRequest.locale }) }),
      };
      if (path === "next/navigation") return { redirect: (url) => { throw new Error(url); } };
    }
    assert.ok(path.startsWith("@/") || path.startsWith("."), path);
    const base = path.startsWith("@/") ? new URL(path.slice(2), root) : new URL(path, parent);
    const sibling = new URL(`${base.href}.ts`);
    const component = new URL(`${base.href}.tsx`);
    const file = existsSync(sibling) ? sibling : existsSync(component) ? component : new URL(`${base.href}/index.ts`);
    if (modules.has(file.href)) return modules.get(file.href).exports;
    const loaded = { exports: {} };
    modules.set(file.href, loaded);
    const source = readFileSync(file, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    vm.runInNewContext(outputText, {
      module: loaded, exports: loaded.exports, require: (id) => load(id, file),
      Date: clock, Error, crypto, TextEncoder, btoa, atob, URL, URLSearchParams,
      Request, Response, fetch,
      document: adminRequest?.document, window: adminRequest?.window,
    }, { filename: path });
    return loaded.exports;
  }
  return load;
}

test("Instructor Calendar creates and updates events in English for both classes", async () => {
  const env = {
    GOOGLE_CALENDAR_ID: "instructor@example.test",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    GOOGLE_REFRESH_TOKEN: "test-refresh-token",
  };
  const eventsUrl = "https://www.googleapis.com/calendar/v3/calendars/instructor%40example.test/events";
  const events = new Map();
  const requests = [];
  const load = loadBookingModules(env, async (url, options) => {
    if (url === "https://oauth2.googleapis.com/token") {
      return Response.json({ access_token: "test-token" });
    }

    const body = JSON.parse(options.body);
    const eventUrl = url.split("?")[0];
    requests.push({ ...body, method: options.method });
    if (options.method === "POST") {
      assert.equal(eventUrl, eventsUrl);
      assert.ok(body.conferenceData.createRequest);
      assert.ok(!events.has(body.id));
      const event = { ...body, hangoutLink: `https://meet.example.test/${body.id}` };
      events.set(body.id, event);
      return Response.json(event);
    }

    assert.equal(options.method, "PATCH");
    const id = eventUrl.split("/").at(-1);
    assert.equal(eventUrl, `${eventsUrl}/${id}`);
    const event = events.get(id);
    assert.ok(event);
    assert.ok(!Object.hasOwn(body, "id"));
    assert.ok(!Object.hasOwn(body, "conferenceData"));
    Object.assign(event, body);
    return Response.json(event);
  });
  const { GoogleCalendarProvider } = load("@/lib/calendar/google");
  const { buildUpcomingSlots, getSessionId } = load("@/lib/schedule");
  const provider = new GoogleCalendarProvider(env);
  const slots = buildUpcomingSlots(new Date("2026-12-07T12:00:00Z"), 5);
  const cases = [
    ["2026-12-08", "Healthy Back", "19:00", "20:00"],
    ["2026-12-12", "Full Body", "09:00", "10:00"],
  ];

  for (const [date, title, start, end] of cases) {
    const slot = slots.find((entry) => entry.date === date);
    assert.ok(slot);
    const sessionId = getSessionId(date, slot.classType);
    const created = await provider.createEvent(sessionId, slot);
    assert.ok(created.meetUrl);
    Object.assign(events.get(created.id), { summary: "Old title", description: "Old description" });
    const updated = await provider.updateEvent(created.id, sessionId, slot);
    assert.equal(updated.id, created.id);
    assert.equal(updated.meetUrl, created.meetUrl);

    for (const request of requests.splice(0)) {
      assert.equal(request.summary, `${title} — Pilates by Anastasia`);
      assert.equal(request.description, "Online Mat Pilates class with Anastasia. Duration: 60 minutes. Equipment: a mat.");
      assert.deepEqual(request.start, { dateTime: `${date}T${start}:00`, timeZone: "Europe/Warsaw" });
      assert.deepEqual(request.end, { dateTime: `${date}T${end}:00`, timeZone: "Europe/Warsaw" });
    }
  }
  assert.equal(events.size, cases.length);
});

function concurrentDb(db) {
  // Both requests must reach the write before either batch is submitted to D1.
  const barrier = Promise.withResolvers();
  let waiting = 0;
  return {
    prepare: db.prepare.bind(db),
    async batch(statements) {
      if (++waiting === 2) barrier.resolve();
      await barrier.promise;
      return db.batch(statements);
    },
  };
}

test("Telegram Schedule follows the Warsaw booking window across months and years", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = { DB: db, TELEGRAM_BOT_TOKEN: "schedule-test", TELEGRAM_WEBHOOK_SECRET: "schedule-secret" };
  let now = "2026-11-27T12:00:00Z";
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return Date.parse(now); }
  }
  const calls = [];
  const load = loadBookingModules(env, async (url, options) => {
    assert.match(url, /^https:\/\/api\.telegram\.org\/botschedule-test\/(sendMessage|editMessageText|answerCallbackQuery)$/u);
    calls.push({ method: url.split("/").at(-1), ...JSON.parse(options.body) });
    return Response.json({ ok: true, result: true });
  }, undefined, Clock);
  const { POST } = load("@/app/api/telegram/webhook/route");
  const { buildUpcomingSlots } = load("@/lib/schedule");
  const { telegramText } = load("@/lib/telegram-language");
  const action = ({ date, classType }) => `book|${date}|${classType}`;
  const expected = () => Array.from(buildUpcomingSlots(), action);

  async function schedule(data) {
    calls.length = 0;
    const from = { id: 42 };
    const message = { chat: { id: 42 }, message_id: 1 };
    const response = await POST(new Request("https://example.test/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify(data
        ? { callback_query: { message, from, data, id: "schedule-callback" } }
        : { message: { ...message, from, text: "/schedule" } }),
    }));
    assert.equal(response.status, 200);
    const { text, reply_markup } = calls.find(({ method }) => method === (data ? "editMessageText" : "sendMessage"));
    const buttons = reply_markup.inline_keyboard.flat();
    return {
      text,
      bookings: buttons.map(({ callback_data }) => callback_data).filter((value) => value?.startsWith("book|")),
      navigation: buttons.filter(({ callback_data }) => callback_data === "page_info" || callback_data?.startsWith("schedule|")),
    };
  }

  const first = await schedule();
  assert.deepEqual(first.bookings.slice(0, 2), ["book|2026-11-28|experienced", "book|2026-12-01|beginner"]);
  assert.deepEqual(first.bookings, expected().slice(0, 5));
  assert.deepEqual(first.navigation.map(({ callback_data }) => callback_data), ["page_info", "schedule|1"]);
  const second = await schedule("schedule|1");
  assert.deepEqual(second.bookings, expected().slice(5));
  assert.deepEqual(second.navigation.map(({ callback_data }) => callback_data), ["schedule|0", "page_info"]);
  assert.deepEqual(await schedule("schedule|0"), first);

  now = "2026-12-02T23:00:00Z"; // December 3 in Warsaw, January 2 is day 30.
  const yearBoundary = [...(await schedule()).bookings, ...(await schedule("schedule|1")).bookings];
  assert.deepEqual(yearBoundary, expected());
  assert.equal(yearBoundary.at(-1), "book|2027-01-02|experienced");

  now = "2026-11-28T06:59:59Z";
  assert.equal((await schedule()).bookings[0], "book|2026-11-28|experienced");
  now = "2026-11-28T07:00:00Z";
  assert.equal((await schedule()).bookings[0], "book|2026-12-01|beginner");

  async function cancel(slots) {
    await db.batch(Array.from(slots, ({ date, classType, time }) =>
      db.prepare(`INSERT INTO class_sessions
        (id, class_date, class_type, class_time, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'cancelled', 0, 0)`)
        .bind(`${date}_${classType}`, date, classType, time)));
  }
  const [next, ...remaining] = buildUpcomingSlots();
  await cancel([next]);
  assert.deepEqual((await schedule()).bookings, expected().slice(1, 6));
  await cancel(remaining);
  assert.deepEqual(await schedule(), { text: telegramText.en.noSlots, bookings: [], navigation: [] });
});

test("Telegram localizes menus, bookings, cancellation and reminders by account", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: db,
    TELEGRAM_BOT_TOKEN: "isolated-bot-token",
    TELEGRAM_WEBHOOK_SECRET: "isolated-webhook-secret",
    CANCEL_TOKEN_SECRET: "isolated-cancellation-secret-not-for-production",
    MEET_TUESDAY_URL: "https://meet.example.test/tuesday",
    MEET_SATURDAY_URL: "https://meet.example.test/saturday",
  };
  const calls = [];
  const load = loadBookingModules(env, async (url, options) => {
    assert.ok(url.startsWith("https://api.telegram.org/botisolated-bot-token/"), url);
    calls.push({ method: url.split("/").at(-1), ...JSON.parse(options.body) });
    return Response.json({ ok: true, result: true });
  });
  const { POST } = load("@/app/api/telegram/webhook/route");
  const { buildUpcomingSlots } = load("@/lib/schedule");
  const { messages } = load("@/messages");
  const { enqueueManualReminder, processOutbox } = load("@/lib/outbox");
  const [slot] = buildUpcomingSlots();
  const bookingData = `book|${slot.date}|${slot.classType}`;

  async function send({ text, data, id = 42 }) {
    calls.length = 0;
    const from = { id, first_name: "Test Participant", language_code: "ru" };
    const message = { chat: { id }, message_id: 1 };
    const update = text
      ? { message: { ...message, text, from } }
      : { callback_query: { message, from, data, id: "local-callback" } };
    const response = await POST(new Request("https://example.test/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify(update),
    }));
    assert.equal(response.status, 200);
    return [...calls];
  }

  const start = await send({ text: "/start" });
  assert.ok(start.some(({ method, commands }) =>
    method === "setMyCommands" && commands.some(({ description }) => description === "My Bookings")));
  assert.ok(start.some(({ reply_markup }) => reply_markup?.inline_keyboard.flat()
    .some(({ text, callback_data }) => text === "Language" && callback_data === "language")));
  assert.match((await send({ text: "/about" }))[0].text, /19:00 \(Europe\/Warsaw\) · English.*\n.*09:00 \(Europe\/Warsaw\) · Russian/u);
  assert.match((await send({ text: "/help" }))[0].text, /^To book/u);
  const chooser = (await send({ text: "/language" }))[0];
  assert.deepEqual(chooser.reply_markup.inline_keyboard[0].map(({ text }) => text), ["English", "Русский"]);

  assert.equal((await send({ data: bookingData })).find(({ method }) => method === "answerCallbackQuery").text, "Booking confirmed");
  const confirmation = calls.find(({ method }) => method === "sendMessage");
  assert.match(confirmation.text, /^Booking confirmed.*\n[\s\S]*Europe\/Warsaw/u);
  assert.ok(confirmation.reply_markup.inline_keyboard.flat().some(({ text }) => text === "Add to calendar"));
  const booking = await db.prepare("SELECT id, status FROM bookings").first();
  function calendarFromBookings(calls) {
    const button = calls[1].reply_markup.inline_keyboard.flat()
      .find(({ url }) => url?.startsWith("https://calendar.google.com/"));
    return new URL(button.url).searchParams;
  }
  const englishCalendar = calendarFromBookings(await send({ text: "/bookings" }));
  assert.equal(englishCalendar.get("text"), "Pilates by Anastasia — " + messages.en.schedule.names[slot.classType]);
  assert.match(englishCalendar.get("details"), /Join 5 minutes before class\.$/u);
  const cancel = `cancel|${booking.id}`;
  assert.equal((await send({ data: cancel }))[0].text, "Confirm cancellation");
  assert.equal((await db.prepare("SELECT status FROM bookings").first()).status, "booked");

  assert.equal(await enqueueManualReminder(env, booking.id), "queued");
  const switchToRussian = await send({ data: "language|ru" });
  assert.equal(switchToRussian[0].text, "Язык изменён.");
  assert.equal(switchToRussian[1].commands.find(({ command }) => command === "bookings").description, "Мои записи");
  assert.equal(await db.prepare("SELECT locale FROM telegram_language_preferences WHERE user_id = '42'").first("locale"), "ru");
  calls.length = 0;
  await processOutbox(env);
  assert.match(calls.find(({ method }) => method === "sendMessage").text, /^Напоминание о занятии/u);
  assert.match((await send({ text: "/about" }))[0].text, /19:00 \(Europe\/Warsaw\) · Английский.*\n.*09:00 \(Europe\/Warsaw\) · Русский/u);
  const russianBookings = await send({ text: "/bookings" });
  assert.equal(russianBookings[0].text, "Ваши ближайшие записи:");
  const russianCalendar = calendarFromBookings(russianBookings);
  assert.equal(russianCalendar.get("text"), "Pilates by Anastasia — " + messages.ru.schedule.names[slot.classType]);
  assert.match(russianCalendar.get("details"), /Подключитесь за 5 минут до начала\.$/u);
  assert.equal(russianCalendar.get("dates"), englishCalendar.get("dates"));
  assert.equal((await send({ text: "/bookings", id: 43 }))[0].text, "You have no active bookings yet.");
  assert.equal((await send({ data: `cancel_keep|${booking.id}` }))[0].text, "Запись сохранена");
  assert.equal((await send({ data: cancel }))[1].reply_markup.inline_keyboard[0][0].text, "Да, отменить");
  assert.equal((await send({ data: `cancel_confirm|${booking.id}` }))[0].text, "Запись отменена");
  assert.equal((await db.prepare("SELECT status FROM bookings").first()).status, "cancelled");
  assert.equal((await send({ data: bookingData })).find(({ method }) => method === "answerCallbackQuery").text, "Запись подтверждена");
  assert.equal((await send({ data: "language|en" }))[0].text, "Language updated.");
  assert.match((await send({ text: "/help" }))[0].text, /^To book/u);
});

async function localDb(t, beforeLocaleMigration) {
  const runtime = new Miniflare({
    modules: true,
    script: "export default { fetch() { return new Response(null); } };",
    d1Databases: ["DB"],
    d1Persist: false,
  });
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database("DB");
  const directory = new URL("../drizzle/", import.meta.url);
  const migrations = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  for (const file of migrations) {
    if (file.startsWith("0004_")) await beforeLocaleMigration?.(db);
    const sql = await readFile(new URL(file, directory), "utf8");
    await db.batch(sql.split("--> statement-breakpoint").map((part) => db.prepare(part.trim())));
  }
  return db;
}

test("Telegram My Bookings filters before the limit and enforces the cancellation cutoff", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: db,
    CALENDAR_ENABLED: "true",
    TELEGRAM_WEBHOOK_SECRET: "isolated-webhook",
    TELEGRAM_BOT_TOKEN: "isolated-bot",
  };
  let now = Date.parse("2026-07-14T16:59:59.999Z");
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const messages = [];
  let callbackText;
  const load = loadBookingModules(env, async (url, options) => {
    assert.match(url, /^https:\/\/api\.telegram\.org\/botisolated-bot\/(answerCallbackQuery|sendMessage)$/u);
    if (url.endsWith("/sendMessage")) messages.push(JSON.parse(options.body));
    if (url.endsWith("/answerCallbackQuery")) callbackText = JSON.parse(options.body).text;
    return Response.json({ ok: true });
  }, undefined, Clock);
  const { POST: webhook } = load("@/app/api/telegram/webhook/route");
  const { telegramText } = load("@/lib/telegram-language");
  const meetUrl = "https://meet.example.test/upcoming";
  await db.batch([["later", "2026-07-21", "scheduled"], ["closed", "2026-07-28", "cancelled"]]
    .map(([id, date, status]) => db.prepare(`INSERT INTO class_sessions
      (id, class_date, class_type, class_time, timezone, status, meet_url, created_at, updated_at)
      VALUES (?, ?, 'beginner', '19:00', 'Europe/Warsaw', ?, ?, 0, 0)`)
      .bind(id, date, status, meetUrl)));

  const history = Array.from({ length: 12 }, (_, index) =>
    [`past-${index}`, new Date(Date.UTC(2026, 6, 7 - 7 * index)).toISOString().slice(0, 10)]);
  const fixtures = [
    ["future", "2026-07-21", "booked", "later"],
    ...history,
    ["boundary", "2026-07-14"],
    ["cancelled-session", "2026-07-28", "booked", "closed"],
    ["cancelled-booking", "2026-08-04", "cancelled"],
  ];
  await db.batch(fixtures.map(([id, date, status = "booked", sessionId = null]) =>
    db.prepare(`INSERT INTO bookings
      (id, identity_key, source, attendee_name, telegram_user_id, class_date, class_type,
       class_time, status, session_id, attendance_status, cancellation_nonce_hash, created_at, updated_at)
      VALUES (?, 'telegram:42', 'telegram', 'Isolated Participant', '42', ?, 'beginner',
              '19:00', ?, ?, ?, 'isolated-hash', 0, 0)`)
      .bind(id, date, status, sessionId, id === "past-0" ? "attended" : "unmarked")));

  async function press(data, userId = 42) {
    messages.length = 0;
    const response = await webhook(new Request("https://example.test/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({
        callback_query: { id: data, data, from: { id: userId }, message: { chat: { id: userId } } },
      }),
    }));
    assert.equal(response.status, 200);
    return messages.flatMap(({ reply_markup }) => reply_markup?.inline_keyboard.flat() ?? []);
  }

  const cancelActions = (buttons) => buttons.map(({ callback_data }) => callback_data)
    .filter((action) => action?.startsWith("cancel|"));
  const buttons = await press("my_bookings");
  assert.deepEqual(cancelActions(buttons), ["cancel|boundary", "cancel|future"]);
  assert.ok(buttons.some(({ url }) => url === meetUrl));
  assert.ok(buttons.some(({ url }) => url?.startsWith("https://calendar.google.com/")));

  now += 1;
  assert.deepEqual(cancelActions(await press("my_bookings")), ["cancel|future"]);
  assert.deepEqual(await press("cancel|past-0"), []);
  assert.equal(callbackText, telegramText.en.cancellationClosed);
  assert.deepEqual(await press("cancel|future", 99), []);
  assert.equal(callbackText, telegramText.en.notFound);
  await press("cancel_confirm|future", 99);
  assert.equal(callbackText, telegramText.en.cancelFailed);

  now = Date.parse("2026-07-21T15:59:59.999Z");
  assert.deepEqual((await press("cancel|future")).map(({ callback_data }) => callback_data),
    ["cancel_confirm|future", "cancel_keep|future"]);
  now += 1;
  const finalHourButtons = await press("my_bookings");
  assert.deepEqual(cancelActions(finalHourButtons), ["cancel|future"]);
  assert.ok(finalHourButtons.some(({ url }) => url === meetUrl));
  assert.ok(finalHourButtons.some(({ url }) => url?.startsWith("https://calendar.google.com/")));
  assert.deepEqual(await press("cancel|future"), []);
  assert.equal(callbackText, telegramText.en.cancellationClosed);
  await press("cancel_confirm|future");
  assert.equal(callbackText, telegramText.en.cancellationClosed);
  assert.equal(await db.prepare("SELECT status FROM bookings WHERE id = 'future'").first("status"), "booked");

  now = Date.parse("2026-07-21T17:00:00Z");
  await press("my_bookings");
  assert.deepEqual(messages.map(({ text }) => text), [telegramText.en.noBookings]);
  const { results } = await db.prepare("SELECT status, attendance_status FROM bookings WHERE id = 'past-0'").all();
  assert.deepEqual(results, [{ status: "booked", attendance_status: "attended" }]);
});

test("Email and admin cancellation enforce their Warsaw deadlines at confirmation", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: db,
    ADMIN_EMAIL: "admin@example.test",
    CANCEL_TOKEN_SECRET: "isolated-cancellation-secret-not-for-production",
  };
  let now = Date.parse("2026-07-21T15:59:59.999Z");
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const load = loadBookingModules(env, undefined, { email: env.ADMIN_EMAIL, locale: "en" }, Clock);
  const { POST: cancelByLink } = load("@/app/api/bookings/cancel/route");
  const { POST: cancelByAdmin } = load("@/app/api/admin/bookings/cancel/route");
  const { default: CancelPage } = load("@/app/CancelBookingPage");
  const { default: ClassPage } = load("@/app/admin/classes/[sessionId]/page");
  const { createCancellationToken, sha256 } = load("@/lib/security");
  const bookingIds = ["a".repeat(40), "b".repeat(40)];
  const nonce = "isolated-cancellation-nonce";
  const nonceHash = await sha256(nonce);
  const sessionId = "2026-07-21_beginner";
  await db.batch(bookingIds.map((id) => db.prepare(`INSERT INTO bookings (
    id, identity_key, source, attendee_name, attendee_email, class_date, class_type, class_time,
    cancellation_nonce_hash, created_at, updated_at
  ) VALUES (?, ?, 'email', 'Test Participant', ?, '2026-07-21', 'beginner', '19:00', ?, 0, 0)`)
    .bind(id, id, `${id}@example.test`, nonceHash)));
  const token = await createCancellationToken(bookingIds[0], nonce, env.CANCEL_TOKEN_SECRET);
  const origin = "https://example.test";
  const render = async (page) => new Response(await renderToReadableStream(await page)).text();
  const emailPage = () => render(CancelPage({ locale: "en", searchParams: Promise.resolve({ token }) }));
  const adminPage = () => render(ClassPage({ params: Promise.resolve({ sessionId }), searchParams: Promise.resolve({}) }));
  const adminPost = (id) => cancelByAdmin(new Request(origin + "/api/admin/bookings/cancel", {
    method: "POST",
    body: new URLSearchParams({ booking_id: id, session_id: sessionId }),
  }));
  const outboxCount = () => db.prepare("SELECT count(*) AS count FROM notification_outbox").first("count");

  assert.match(await emailPage(), /Confirm cancellation/u);
  now += 1;
  assert.match(await emailPage(), /Self-service cancellation is closed/u);
  assert.doesNotMatch(await emailPage(), /Confirm cancellation/u);
  const emailResponse = await cancelByLink(new Request(origin + "/api/bookings/cancel", {
    method: "POST", body: new URLSearchParams({ token }),
  }));
  assert.match(emailResponse.headers.get("location"), /state=closed$/u);
  assert.equal(await outboxCount(), 0);

  assert.match(await adminPage(), /action="\/api\/admin\/bookings\/cancel"/u);
  env.DB = concurrentDb(db);
  const adminResponses = await Promise.all([adminPost(bookingIds[0]), adminPost(bookingIds[0])]);
  env.DB = db;
  assert.deepEqual(adminResponses.map((response) =>
    new URL(response.headers.get("location")).searchParams.get("action")).sort(),
  ["already_cancelled", "cancelled"]);
  assert.equal(await outboxCount(), 2);
  now = Date.parse("2026-07-21T17:00:00Z");
  assert.doesNotMatch(await adminPage(), /action="\/api\/admin\/bookings\/cancel"/u);
  assert.match((await adminPost(bookingIds[1])).headers.get("location"), /action=cancellation_closed$/u);
  assert.equal(await outboxCount(), 2);
  const { results } = await db.prepare("SELECT status, attendance_status FROM bookings ORDER BY id").all();
  assert.deepEqual(results, [
    { status: "cancelled", attendance_status: "unmarked" },
    { status: "booked", attendance_status: "unmarked" },
  ]);
});

test("Worker reads leave delivery untouched and the authenticated outbox job honors backoff", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: db,
    CRON_SECRET: "isolated-cron-secret",
    CANCEL_TOKEN_SECRET: "isolated-cancellation-secret-not-for-production",
    NOTIFICATION_PROVIDER: "resend",
    RESEND_API_KEY: "isolated",
    NOTIFICATION_FROM_EMAIL: "instructor@example.test",
  };
  let now = Date.now();
  class Clock extends Date {
    constructor(...args) {
      if (args.length) super(...args);
      else super(now);
    }
    static now() { return now; }
  }
  const deliveries = [];
  const adminRequest = {};
  const load = loadBookingModules(env, async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    deliveries.push(JSON.parse(options.body).to[0]);
    return deliveries.length === 1 ? new Response("Try again", { status: 503 }) : Response.json({ id: "sent" });
  }, adminRequest, Clock);
  const worker = load("@/worker").default;
  const { buildUpcomingSlots, getSessionId } = load("@/lib/schedule");
  const { createBooking } = load("@/lib/bookings");
  const { date: classDate, classType } = buildUpcomingSlots()[0];

  async function request(path, init) {
    const pending = [];
    const response = await worker.fetch(new Request(`https://example.test/api/${path}`, init), env, {
      waitUntil: (promise) => pending.push(promise),
    });
    await Promise.all(pending);
    return response;
  }
  async function outbox() {
    return (await db.prepare("SELECT * FROM notification_outbox ORDER BY id").all()).results;
  }
  function retry(secret) {
    return request("cron/outbox", {
      method: "POST",
      headers: secret ? { Authorization: `Bearer ${secret}` } : {},
    });
  }

  await createBooking(env, {
    source: "email", name: "Older booking", email: "older@example.test", classDate, classType,
    origin: "https://example.test",
  });
  const [older] = await outbox();
  assert.equal((await request("schedule")).status, 200);
  assert.equal((await request("public-config")).status, 200);
  assert.deepEqual(await outbox(), [older]);
  assert.deepEqual(deliveries, []);

  const created = await request("bookings", {
    method: "POST",
    body: JSON.stringify({ name: "New booking", email: "new@example.test", classDate, classType, consent: true }),
  });
  assert.equal(created.status, 201);
  const { bookingId } = await created.json();
  assert.deepEqual(deliveries, ["new@example.test"]);
  const before = await outbox();
  const failed = before.find((row) => row.booking_id === bookingId);
  assert.equal(failed.status, "failed");
  assert.equal(failed.attempts, 1);
  assert.ok(failed.next_attempt_at > now);
  assert.equal(await db.prepare("SELECT status FROM bookings WHERE id = ?").bind(bookingId).first("status"), "booked");

  assert.equal((await retry()).status, 401);
  assert.equal((await retry("wrong")).status, 401);
  const secret = env.CRON_SECRET;
  delete env.CRON_SECRET;
  assert.equal((await retry(secret)).status, 401);
  env.CRON_SECRET = secret;
  for (const [path, fields] of [
    ["admin/outbox/retry", {}],
    ["admin/outbox/retry-one", { outbox_id: failed.id }],
    ["admin/bookings/retry", { booking_id: bookingId }],
  ]) {
    const response = await request(path, { method: "POST", body: new URLSearchParams(fields) });
    assert.equal(response.status, 403);
  }
  assert.deepEqual(await outbox(), before);
  assert.deepEqual(deliveries, ["new@example.test"]);

  now = failed.next_attempt_at - 1;
  assert.deepEqual(await (await retry(env.CRON_SECRET)).json(), { ok: true, sent: 1 });
  assert.deepEqual(deliveries, ["new@example.test", "older@example.test"]);
  assert.deepEqual((await outbox()).find((row) => row.id === failed.id), failed);
  assert.equal((await outbox()).find((row) => row.id === older.id).status, "sent");

  now = failed.next_attempt_at;
  assert.deepEqual(await (await retry(env.CRON_SECRET)).json(), { ok: true, sent: 1 });
  assert.deepEqual(deliveries, ["new@example.test", "older@example.test", "new@example.test"]);
  const sent = (await outbox()).find((row) => row.id === failed.id);
  assert.equal(sent.status, "sent");
  assert.equal(sent.attempts, 2);

  // Place both bookings within the reminder window and queue unrelated due work.
  now = Math.max(now, Date.parse(`${classDate}T00:00:00Z`));
  await db.prepare("UPDATE notification_outbox SET status = 'pending', next_attempt_at = ? WHERE id = ?")
    .bind(now, older.id).run();
  const reminders = await request("cron/reminders", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
  });
  assert.deepEqual(await reminders.json(), { ok: true, queued: 2, sent: 2 });
  const afterReminders = await outbox();
  assert.equal(afterReminders.find((row) => row.id === older.id).status, "pending");
  assert.equal(afterReminders.filter((row) => row.template === "booking_reminder" && row.status === "sent").length, 2);

  async function runWorkerSchedule() {
    const scheduled = [];
    await worker.scheduled(null, env, { waitUntil: (promise) => scheduled.push(promise) });
    await Promise.all(scheduled);
  }
  const workerReminder = afterReminders.find((row) => row.booking_id === bookingId && row.template === "booking_reminder");
  await db.prepare("DELETE FROM notification_outbox WHERE id = ?").bind(workerReminder.id).run();
  const beforeWorkerSchedule = deliveries.length;
  await runWorkerSchedule();
  assert.deepEqual(deliveries.slice(beforeWorkerSchedule), ["new@example.test"]);
  const afterWorkerSchedule = await outbox();
  assert.equal(afterWorkerSchedule.find((row) => row.id === workerReminder.id).status, "sent");
  assert.deepEqual(
    afterWorkerSchedule.filter((row) => row.id !== workerReminder.id),
    afterReminders.filter((row) => row.id !== workerReminder.id),
  );
  await runWorkerSchedule();
  assert.deepEqual(await outbox(), afterWorkerSchedule);

  env.ADMIN_EMAIL = "admin@example.test";
  adminRequest.email = env.ADMIN_EMAIL;
  const sessionId = getSessionId(classDate, classType);
  const actions = [
    ["admin/bookings/remind", { booking_id: bookingId }, ["booking_reminder"], bookingId],
    ["admin/bookings/cancel", { booking_id: bookingId }, ["admin_cancellation", "booking_cancellation"], bookingId],
    ["admin/classes/cancel", { session_id: sessionId }, ["class_cancellation"], older.booking_id],
  ];
  for (const [path, fields, templates, recipientBooking] of actions) {
    const previousIds = new Set((await outbox()).map((row) => row.id));
    const response = await request(path, { method: "POST", body: new URLSearchParams(fields) });
    assert.equal(response.status, 303);
    const rows = await outbox();
    const created = rows.filter((row) => !previousIds.has(row.id));
    assert.deepEqual(created.map((row) => row.template).sort(), templates);
    assert.ok(created.every((row) => row.booking_id === recipientBooking && row.status === "sent"));
    assert.equal(rows.find((row) => row.id === older.id).status, "pending");
  }

  await db.prepare("UPDATE notification_outbox SET status = 'failed', next_attempt_at = ? WHERE id = ?")
    .bind(now + 600_000, older.id).run();
  const manual = await request("admin/outbox/retry-one", {
    method: "POST",
    body: new URLSearchParams({ outbox_id: older.id }),
  });
  assert.equal(manual.status, 303);
  assert.equal((await outbox()).find((row) => row.id === older.id).status, "sent");
});

test("Overlapping outbox runs respect backoff when a selected row fails in another run", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: db,
    CANCEL_TOKEN_SECRET: "isolated-cancellation-secret-not-for-production",
    NOTIFICATION_PROVIDER: "resend",
    RESEND_API_KEY: "isolated",
    NOTIFICATION_FROM_EMAIL: "instructor@example.test",
  };
  let attempts = 0;
  const load = loadBookingModules(env, async (url) => {
    assert.equal(url, "https://api.resend.com/emails");
    attempts += 1;
    return new Response("Try again", { status: 503 });
  });
  const { createBooking } = load("@/lib/bookings");
  const { buildUpcomingSlots } = load("@/lib/schedule");
  const { processOutbox } = load("@/lib/outbox");
  const { date: classDate, classType } = buildUpcomingSlots()[0];
  await createBooking(env, {
    source: "email", name: "Test booking", email: "participant@example.test", classDate, classType,
    origin: "https://example.test",
  });

  const selected = Promise.withResolvers();
  const resume = Promise.withResolvers();
  const pausedDb = {
    prepare(sql) {
      const statement = db.prepare(sql);
      if (!sql.includes("ORDER BY created_at ASC LIMIT")) return statement;
      return {
        bind(...args) {
          return {
            async all() {
              const rows = await statement.bind(...args).all();
              selected.resolve();
              await resume.promise;
              return rows;
            },
          };
        },
      };
    },
  };
  const firstRun = processOutbox({ ...env, DB: pausedDb });
  await Promise.race([selected.promise, firstRun]);
  try {
    assert.equal(await processOutbox(env), 0);
    const failed = await db.prepare("SELECT status, attempts, next_attempt_at FROM notification_outbox").first();
    assert.equal(failed.status, "failed");
    assert.equal(failed.attempts, 1);
    assert.ok(failed.next_attempt_at > Date.now());
    resume.resolve();
    assert.equal(await firstRun, 0);
    assert.equal(attempts, 1);
    assert.deepEqual(await db.prepare("SELECT status, attempts, next_attempt_at FROM notification_outbox").first(), failed);
  } finally {
    resume.resolve();
  }
});

test("New email calendar links and ICS localize the same Warsaw bookings in winter and summer", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const secret = "local-test-secret-not-for-production";
  const meetUrl = "https://meet.example.test/class";
  const load = loadBookingModules({
    DB: db, CANCEL_TOKEN_SECRET: secret, MEET_TUESDAY_URL: meetUrl, MEET_SATURDAY_URL: meetUrl,
  });
  const { GET } = load("@/app/api/bookings/calendar/route");
  const { renderEmail } = load("@/lib/notifications/templates");
  const { createCancellationToken, sha256 } = load("@/lib/security");
  const nonce = "test-nonce";
  const nonceHash = await sha256(nonce);

  const cases = [
    ["2026-01-13", "beginner", "19:00", "20:00", "Healthy Back", "Здоровая спина"],
    ["2026-07-18", "experienced", "09:00", "10:00", "Full Body", "Все тело"],
  ];
  for (const [classDate, classType, classTime, endTime, englishTitle, russianTitle] of cases) {
    const id = "booking-" + classDate;
    await db.prepare(`INSERT INTO bookings
      (id, identity_key, source, attendee_name, class_date, class_type, class_time, cancellation_nonce_hash, created_at, updated_at)
      VALUES (?, ?, 'email', 'Test Participant', ?, ?, ?, ?, 0, 0)`)
      .bind(id, id, classDate, classType, classTime, nonceHash).run();
    const token = await createCancellationToken(id, nonce, secret);
    const calendarUrl = "https://example.test/api/bookings/calendar?token=" + encodeURIComponent(token);
    const day = classDate.replaceAll("-", "");
    const start = classTime.replace(":", "") + "00";
    const end = endTime.replace(":", "") + "00";

    for (const [locale, classTitle, instructions] of [
      [undefined, englishTitle, "Join 5 minutes before class."],
      ["en", englishTitle, "Join 5 minutes before class."],
      ["ru", russianTitle, "Подключитесь за 5 минут до начала."],
    ]) {
      await db.prepare("UPDATE bookings SET notification_locale = ? WHERE id = ?").bind(locale ?? "en", id).run();
      const email = renderEmail("booking_confirmation", {
        bookingId: id, email: "participant@example.test", name: "Test Participant", source: "email", classType,
        classDate, classTime, timezone: "Europe/Warsaw", meetUrl, calendarUrl, locale,
      });
      assert.equal(email.subject, `${locale === "ru" ? "Запись подтверждена" : "Booking confirmed"} — ${classTitle}`);
      const google = new URL(email.text.match(/https:\/\/calendar\.google\.com\/\S+/u)[0]).searchParams;
      const title = "Pilates by Anastasia — " + classTitle;
      const description = "Google Meet: " + meetUrl + "\n\n" + instructions;
      assert.equal(google.get("text"), title);
      assert.equal(google.get("details"), description);
      assert.equal(google.get("dates"), `${day}T${start}/${day}T${end}`);
      assert.equal(google.get("ctz"), "Europe/Warsaw");

      const download = await GET(new Request(email.text.match(/https:\/\/example\.test\/api\/bookings\/calendar\?token=\S+/u)[0]));
      assert.equal(download.status, 200);
      const lines = (await download.text()).split("\r\n");
      for (const line of [
        "SUMMARY:" + title, "DESCRIPTION:" + description.replaceAll("\n", "\\n"),
        `DTSTART;TZID=Europe/Warsaw:${day}T${start}`, `DTEND;TZID=Europe/Warsaw:${day}T${end}`,
      ]) assert.ok(lines.includes(line), line);
    }

    assert.equal((await GET(new Request(calendarUrl + "invalid"))).status, 404);
    const wrongNonceToken = await createCancellationToken(id, "wrong-nonce", secret);
    assert.equal((await GET(new Request(calendarUrl.replace(token, wrongNonceToken)))).status, 404);
    await db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").bind(id).run();
    assert.equal((await GET(new Request(calendarUrl))).status, 404);
  }
});

for (const source of ["email", "telegram"]) {
  test(`${source}: concurrent booking, cancellation, rebooking and atomic rollback in local D1`, { timeout: 30_000 }, async (t) => {
    const db = await localDb(t);
    const env = {
      DB: db,
      CANCEL_TOKEN_SECRET: "local-test-secret-not-for-production",
      ADMIN_EMAIL: "admin@example.test",
      ADMIN_TELEGRAM_CHAT_ID: "100",
    };
    const load = loadBookingModules(env);
    const { createBooking, cancelTelegramBooking } = load("@/lib/bookings");
    const { buildUpcomingSlots } = load("@/lib/schedule");
    const { sha256, verifyCancellationToken } = load("@/lib/security");
    const { POST: cancelByLink } = load("@/app/api/bookings/cancel/route");
    const [slot, otherSlot] = buildUpcomingSlots();
    const input = {
      source, name: "Test Participant", origin: "https://example.test",
      classDate: slot.date, classType: slot.classType,
      ...(source === "email"
        ? { email: "participant@example.test" }
        : { telegramUserId: "42", telegramChatId: "43" }),
    };
    const recipient = source === "email" ? input.email : input.telegramChatId;
    const booking = () => db.prepare("SELECT * FROM bookings").all().then(({ results }) => results);
    const outbox = () => db.prepare("SELECT * FROM notification_outbox ORDER BY id").all().then(({ results }) => results);

    async function bookConcurrently() {
      const concurrentEnv = { ...env, DB: concurrentDb(db) };
      const results = await Promise.all([
        createBooking(concurrentEnv, input),
        createBooking(concurrentEnv, input),
      ]);
      const [success, duplicate] = results.sort((a, b) => Number(a.duplicate) - Number(b.duplicate));
      assert.equal(success.duplicate, false);
      assert.equal(duplicate.duplicate, true);
      assert.equal(duplicate.id, success.id);
      assert.equal(duplicate.cancelToken, undefined);
      return success;
    }
    const created = await bookConcurrently();

    async function checkGeneration(result, rows) {
      const bookings = await booking();
      assert.equal(bookings.length, 1);
      const [row] = bookings;
      assert.equal(row.id, result.id);
      assert.equal(row.status, "booked");
      assert.equal(row.identity_key, source === "email" ? `email:${recipient}` : "telegram:42");
      assert.equal(row.class_date, slot.date);
      assert.deepEqual(rows.map(({ channel, recipient, template }) =>
        `${channel}:${recipient}:${template}`).sort(), [
        `${source}:${recipient}:booking_confirmation`,
        "email:admin@example.test:admin_booking",
        "telegram:100:admin_booking",
      ].sort());
      const confirmation = rows.find(({ template }) => template === "booking_confirmation");
      const { cancelUrl } = JSON.parse(confirmation.payload);
      assert.equal(new URL(cancelUrl).pathname, "/booking/cancel");
      const token = new URL(cancelUrl).searchParams.get("token");
      assert.equal(token, result.cancelToken);
      const verified = await verifyCancellationToken(token, env.CANCEL_TOKEN_SECRET);
      assert.equal(verified.bookingId, result.id);
      assert.equal(await sha256(verified.nonce), row.cancellation_nonce_hash);
      assert.ok(rows.every((entry) => entry.booking_id === row.id && entry.status === "pending" && entry.attempts === 0));
      return token;
    }

    const firstRows = await outbox();
    const firstToken = await checkGeneration(created, firstRows);
    assert.equal((await createBooking(env, input)).duplicate, true);
    assert.deepEqual(await outbox(), firstRows);

    async function useLink(token) {
      const response = await cancelByLink(new Request(`${input.origin}/api/bookings/cancel`, {
        method: "POST",
        body: new URLSearchParams({ token }),
      }));
      assert.equal(response.status, 303);
      return new URL(response.headers.get("location")).searchParams.get("state");
    }
    if (source === "email") {
      assert.equal(await useLink(firstToken), "cancelled");
    } else {
      assert.equal(await cancelTelegramBooking(env, created.id, input.telegramUserId), "cancelled");
    }
    const [cancelled] = await booking();
    assert.equal(cancelled.status, "cancelled");

    const previousRows = await outbox();
    await db.prepare(`CREATE TRIGGER reject_admin_notification BEFORE INSERT ON notification_outbox
      WHEN NEW.template = 'admin_booking' AND NEW.channel = 'telegram'
      BEGIN SELECT RAISE(ABORT, 'test outbox failure'); END`).run();
    await assert.rejects(createBooking(env, input), /test outbox failure/);
    await assert.rejects(createBooking(env, {
      ...input, classDate: otherSlot.date, classType: otherSlot.classType,
    }), /test outbox failure/);
    assert.deepEqual(await booking(), [cancelled]);
    assert.deepEqual(await outbox(), previousRows);
    await db.prepare("DROP TRIGGER reject_admin_notification").run();

    const restored = await bookConcurrently();
    assert.equal(restored.id, created.id);
    const previousIds = new Set(previousRows.map(({ id }) => id));
    const newToken = await checkGeneration(restored, (await outbox()).filter(({ id }) => !previousIds.has(id)));
    assert.notEqual(newToken, firstToken);
    assert.equal(await useLink(firstToken), null);
    assert.equal(await useLink(newToken), "cancelled");
  });
}

test("email API and Telegram webhook report concurrent duplicates with separate profiles in shared D1", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: concurrentDb(db),
    CANCEL_TOKEN_SECRET: "local-test-secret-not-for-production",
    TELEGRAM_WEBHOOK_SECRET: "test-webhook",
    TELEGRAM_BOT_TOKEN: "test-bot",
  };
  const telegramCalls = [];
  const load = loadBookingModules(env, async (url, options) => {
    assert.match(url, /^https:\/\/api\.telegram\.org\/bottest-bot\/(answerCallbackQuery|sendMessage)$/u);
    telegramCalls.push({ method: new URL(url).pathname.split("/").at(-1), ...JSON.parse(options.body) });
    return Response.json({ ok: true });
  });
  const { POST: bookEmail } = load("@/app/api/bookings/route");
  const { POST: webhook } = load("@/app/api/telegram/webhook/route");
  const { buildUpcomingSlots } = load("@/lib/schedule");
  const { date: classDate, classType } = buildUpcomingSlots()[0];

  function emailRequest() {
    return bookEmail(new Request("https://example.test/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        name: "Test Participant", email: "participant@example.test", consent: true, classDate, classType,
      }),
    }));
  }
  function telegramRequest(id, data) {
    return webhook(new Request("https://example.test/api/telegram/webhook", {
      method: "POST",
      headers: { "x-telegram-bot-api-secret-token": env.TELEGRAM_WEBHOOK_SECRET },
      body: JSON.stringify({
        callback_query: { id, data, from: { id: 42, first_name: "Test" }, message: { chat: { id: 43 } } },
      }),
    }));
  }
  const emailResponses = await Promise.all([emailRequest(), emailRequest()]);
  emailResponses.sort((a, b) => b.status - a.status);
  assert.deepEqual(emailResponses.map(({ status }) => status), [201, 200]);
  const [created, duplicate] = await Promise.all(emailResponses.map((response) => response.json()));
  assert.equal(created.duplicate, false);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.bookingId, created.bookingId);

  env.DB = concurrentDb(db);
  env.ADMIN_TELEGRAM_CHAT_ID = "100";
  const bookAction = `book|${classDate}|${classType}`;
  const botResponses = await Promise.all([telegramRequest("a", bookAction), telegramRequest("b", bookAction)]);
  assert.deepEqual(botResponses.map(({ status }) => status), [200, 200]);
  assert.deepEqual(telegramCalls.filter(({ method }) => method === "answerCallbackQuery").map(({ text }) => text).sort(), ["Booking confirmed", "You already have a booking"]);
  assert.equal(telegramCalls.filter(({ method }) => method === "sendMessage").length, 2);

  const { results: bookings } = await db.prepare("SELECT id, identity_key, status FROM bookings ORDER BY identity_key").all();
  assert.deepEqual(bookings.map(({ identity_key, status }) => [identity_key, status]), [
    ["email:participant@example.test", "booked"], ["telegram:42", "booked"],
  ]);
  const [email, telegram] = bookings;
  assert.equal(email.id, created.bookingId);
  const { results: notices } = await db.prepare("SELECT booking_id, channel, recipient, template FROM notification_outbox ORDER BY recipient").all();
  assert.deepEqual(notices.map(({ booking_id, channel, recipient, template }) => [booking_id, channel, recipient, template]), [
    [telegram.id, "telegram", "100", "admin_booking"],
    [telegram.id, "telegram", "43", "booking_confirmation"],
    [email.id, "email", "participant@example.test", "booking_confirmation"],
  ]);

  env.DB = db;
  telegramCalls.length = 0;
  assert.equal((await telegramRequest("cancel", `cancel|${telegram.id}`)).status, 200);
  const confirmation = telegramCalls.find(({ method }) => method === "sendMessage");
  const confirmAction = confirmation.reply_markup.inline_keyboard[0][0].callback_data;
  assert.equal(confirmAction, `cancel_confirm|${telegram.id}`);
  assert.equal(await db.prepare("SELECT status FROM bookings WHERE id = ?").bind(telegram.id).first("status"), "booked");
  assert.equal((await telegramRequest("confirm", confirmAction)).status, 200);
  assert.equal(await db.prepare("SELECT status FROM bookings WHERE id = ?").bind(telegram.id).first("status"), "cancelled");
});

test("website booking locale controls feedback and cancellation links, not booking identity", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = { DB: db, CANCEL_TOKEN_SECRET: "local-test-secret-not-for-production" };
  const load = loadBookingModules(env);
  const { POST: book } = load("@/app/api/bookings/route");
  const { POST: cancel } = load("@/app/api/bookings/cancel/route");
  const { GET: publicSchedule } = load("@/app/api/schedule/route");
  const { cancelClassSession } = load("@/lib/class-sessions");
  const { messages } = load("@/messages");
  const { buildUpcomingSlots, getSessionId } = load("@/lib/schedule");
  const [{ date: classDate, classType }, other] = buildUpcomingSlots();

  function submit(locale, email, changes = {}) {
    return book(new Request("https://example.test/api/bookings", {
      method: "POST",
      headers: { "cf-connecting-ip": locale === "en" ? "192.0.2.1" : "192.0.2.2" },
      body: JSON.stringify({ locale, email, name: "Test Person", consent: true, classDate, classType, ...changes }),
    }));
  }
  async function confirmationUrl(id) {
    const payload = await db.prepare("SELECT payload FROM notification_outbox WHERE booking_id = ? AND template = 'booking_confirmation'").bind(id).first("payload");
    return new URL(JSON.parse(payload).cancelUrl);
  }
  async function submitCancellation(url, locale) {
    const form = new URLSearchParams({ token: url.searchParams.get("token") });
    if (locale) form.set("locale", locale);
    const response = await cancel(new Request("https://example.test/api/bookings/cancel", { method: "POST", body: form }));
    assert.equal(response.status, 303);
    return new URL(response.headers.get("location"));
  }

  for (const locale of ["en", "ru"]) {
    const { errors, results } = messages[locale].booking;
    const invalid = await submit(locale, "invalid");
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error, errors.invalidEmail);

    const email = `${locale}@example.test`;
    const created = await submit(locale, email);
    assert.equal(created.status, 201);
    const { bookingId, message } = await created.json();
    assert.equal(message, results.confirmed);

    const otherLocale = locale === "en" ? "ru" : "en";
    const duplicate = await submit(otherLocale, email);
    assert.equal(duplicate.status, 200);
    assert.deepEqual(await duplicate.json(), {
      ok: true, bookingId, duplicate: true, message: messages[otherLocale].booking.results.duplicate,
    });
    assert.equal(await db.prepare("SELECT count(*) AS count FROM notification_outbox WHERE booking_id = ?").bind(bookingId).first("count"), 1);
    assert.equal(await db.prepare("SELECT notification_locale FROM bookings WHERE id = ?").bind(bookingId).first("notification_locale"), locale);
    const url = await confirmationUrl(bookingId);
    const expectedPath = locale === "en" ? "/booking/cancel" : "/ru/booking/cancel";
    assert.equal(url.pathname, expectedPath);
    const redirect = await submitCancellation(url, locale);
    assert.equal(redirect.pathname + redirect.search, `${expectedPath}?state=cancelled`);
    assert.equal(await db.prepare("SELECT status FROM bookings WHERE id = ?").bind(bookingId).first("status"), "cancelled");
  }

  const legacy = await submit(undefined, "legacy@example.test");
  assert.equal(legacy.status, 201);
  const legacyUrl = await confirmationUrl((await legacy.json()).bookingId);
  assert.equal(legacyUrl.pathname, "/booking/cancel");
  const legacyRedirect = await submitCancellation(legacyUrl);
  assert.equal(legacyRedirect.pathname + legacyRedirect.search, "/booking/cancel?state=cancelled");

  const malformed = await submitCancellation(new URL("https://example.test/ru/booking/cancel?token=id.nonce.%25"), "ru");
  assert.equal(malformed.pathname + malformed.search, "/ru/booking/cancel");

  const cancelledSessionId = getSessionId(other.date, other.classType);
  assert.equal(await cancelClassSession(env, cancelledSessionId, ""), "cancelled");
  assert.deepEqual(await (await publicSchedule()).json(), { cancelled: [cancelledSessionId] });
  for (const locale of ["en", "ru"]) {
    const rejected = await submit(locale, "cancelled@example.test", { classDate: other.date, classType: other.classType });
    assert.equal(rejected.status, 400);
    assert.equal((await rejected.json()).error, messages[locale].booking.errors.cancelled);
  }
});

test("localized email delivery, migration, and retry use the booking language snapshot", { timeout: 30_000 }, async (t) => {
  const { buildUpcomingSlots, getSessionId } = loadBookingModules({})("@/lib/schedule");
  const [slot, other] = buildUpcomingSlots();
  const db = await localDb(t, async (legacyDb) => {
    await legacyDb.prepare(`INSERT INTO bookings (
      id, identity_key, source, attendee_name, attendee_email, class_date,
      class_type, class_time, cancellation_nonce_hash, created_at, updated_at
    ) VALUES ('legacy', 'email:legacy@example.test', 'email', 'Legacy Person',
      'legacy@example.test', ?, ?, ?, 'legacy-hash', 0, 0)`)
      .bind(slot.date, slot.classType, slot.time).run();
  });
  assert.equal(await db.prepare("SELECT notification_locale FROM bookings WHERE id = 'legacy'")
    .first("notification_locale"), "en");

  const env = {
    DB: db, CANCEL_TOKEN_SECRET: "local-test-secret-not-for-production",
    NOTIFICATION_PROVIDER: "resend", RESEND_API_KEY: "test",
    NOTIFICATION_FROM_EMAIL: "sender@example.test", ADMIN_EMAIL: "admin@example.test",
    ADMIN_TELEGRAM_CHAT_ID: "100", TELEGRAM_BOT_TOKEN: "test",
  };
  const mail = [];
  const telegram = [];
  let failConfirmation = true;
  const load = loadBookingModules(env, async (url, options) => {
    const body = JSON.parse(options.body);
    if (url === "https://api.telegram.org/bottest/sendMessage") {
      telegram.push(body);
      return Response.json({ ok: true });
    }
    assert.equal(url, "https://api.resend.com/emails");
    mail.push(body);
    if (failConfirmation && body.subject.startsWith("Запись подтверждена")) {
      failConfirmation = false;
      return new Response("Temporary error", { status: 503 });
    }
    return Response.json({ id: "local-delivery" });
  });
  const { createBooking, cancelBookingByAdmin } = load("@/lib/bookings");
  const { POST: cancelByLink } = load("@/app/api/bookings/cancel/route");
  const { enqueueUpcomingReminders, enqueueManualReminder, processOutbox } = load("@/lib/outbox");
  const { cancelClassSession } = load("@/lib/class-sessions");
  const input = {
    source: "email", email: "participant@example.test", name: "<Test Person>",
    origin: "https://example.test", classDate: slot.date, classType: slot.classType,
  };
  const first = await createBooking(env, { ...input, locale: "ru" });
  await processOutbox(env);
  const failed = mail.find(({ subject }) => subject.startsWith("Запись подтверждена"));
  assert.match(failed.html, /lang="ru"/);
  assert.match(failed.html, /&lt;Test Person&gt;/);
  assert.match(failed.text, /\/ru\/booking\/cancel\?token=/);
  assert.ok(mail.some(({ subject, to }) => subject.startsWith("New booking") && to[0] === env.ADMIN_EMAIL));
  assert.match(telegram[0].text, /^New booking/);

  await enqueueManualReminder(env, first.id);
  await enqueueManualReminder(env, "legacy");
  assert.equal(await enqueueUpcomingReminders(env, new Date(slot.date + "T00:00:00Z")), 2);
  await processOutbox(env);
  assert.equal(mail.filter(({ subject }) => subject.startsWith("Напоминание о занятии")).length, 2);
  assert.equal(mail.filter(({ subject }) => subject.startsWith("Class reminder")).length, 2);

  const duplicate = await createBooking(env, { ...input, locale: "en" });
  assert.equal(duplicate.duplicate, true);
  assert.equal(await db.prepare("SELECT count(*) AS count FROM notification_outbox WHERE booking_id = ? AND template = 'booking_confirmation'")
    .bind(first.id).first("count"), 1);
  const cancellation = await cancelByLink(new Request(input.origin + "/api/bookings/cancel", {
    method: "POST", body: new URLSearchParams({ locale: "en", token: first.cancelToken }),
  }));
  assert.match(cancellation.headers.get("location"), /state=cancelled$/u);
  const second = await createBooking(env, { ...input, locale: "en" });
  assert.equal(second.duplicate, false);
  assert.equal(await db.prepare("SELECT notification_locale FROM bookings WHERE id = ?")
    .bind(second.id).first("notification_locale"), "en");

  const queued = await db.prepare("SELECT payload FROM notification_outbox WHERE booking_id = ? AND template = 'booking_confirmation' AND status = 'pending'")
    .bind(second.id).first("payload");
  const legacyPayload = JSON.parse(queued);
  delete legacyPayload.locale;
  legacyPayload.cancelUrl = legacyPayload.cancelUrl.replace("/booking/cancel", "/ru/booking/cancel");
  await db.prepare("UPDATE notification_outbox SET payload = ? WHERE booking_id = ? AND template = 'booking_confirmation' AND status = 'pending'")
    .bind(JSON.stringify(legacyPayload), second.id).run();
  await db.prepare("UPDATE notification_outbox SET next_attempt_at = 0 WHERE status = 'failed'").run();
  await processOutbox(env);
  assert.deepEqual(mail.filter(({ subject }) => subject.startsWith("Запись подтверждена")), [failed, failed]);
  assert.ok(mail.some(({ to, subject }) => to[0] === input.email && subject.startsWith("Запись отменена")));
  const english = mail.find(({ subject }) => subject.startsWith("Booking confirmed"));
  assert.match(english.html, /lang="en"/);
  assert.match(english.text, /Add to Google Calendar/);
  assert.ok(english.text.includes(input.origin + "/booking/cancel?token=" + second.cancelToken));
  assert.ok(!english.text.includes("/ru/booking/cancel"));
  const legacyCancellation = await cancelByLink(new Request(input.origin + "/api/bookings/cancel", {
    method: "POST", body: new URLSearchParams({ token: new URL(english.text.match(/https:\/\/example\.test\/booking\/cancel\?token=\S+/u)[0]).searchParams.get("token") }),
  }));
  assert.match(legacyCancellation.headers.get("location"), /state=cancelled$/u);
  assert.equal(await cancelBookingByAdmin(env, "legacy"), "cancelled");

  for (const locale of ["en", "ru"]) {
    await createBooking(env, { ...input, locale, email: locale + "@example.test", classDate: other.date, classType: other.classType });
  }
  assert.equal(await cancelClassSession(env, getSessionId(other.date, other.classType), "<Weather note>"), "cancelled");
  await processOutbox(env, 25);
  assert.ok(mail.some(({ to, subject }) => to[0] === "legacy@example.test" && subject.startsWith("Booking cancelled")));
  assert.ok(telegram.some(({ text }) => text.startsWith("Booking cancelled")));
  for (const [locale, heading] of [["en", "Class cancelled"], ["ru", "Занятие отменено"]]) {
    const notice = mail.find(({ to, subject }) => to[0] === locale + "@example.test" && subject.startsWith(heading));
    assert.ok(notice, "Missing class cancellation email for " + locale);
    assert.match(notice.text, /<Weather note>/);
    assert.match(notice.html, /&lt;Weather note&gt;/);
  }
});

test("rebooking replaces an unsent automatic reminder and allows a new one after delivery", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const env = {
    DB: db, CANCEL_TOKEN_SECRET: "local-test-secret-not-for-production",
    NOTIFICATION_PROVIDER: "resend", RESEND_API_KEY: "test",
    NOTIFICATION_FROM_EMAIL: "sender@example.test",
  };
  const reminders = [];
  const load = loadBookingModules(env, async (url, options) => {
    assert.equal(url, "https://api.resend.com/emails");
    const message = JSON.parse(options.body);
    if (/^(Class reminder|Напоминание о занятии)/u.test(message.subject)) reminders.push(message);
    return Response.json({ id: "local-delivery" });
  });
  const { createBooking, cancelBookingByAdmin } = load("@/lib/bookings");
  const { enqueueUpcomingReminders, processOutbox } = load("@/lib/outbox");
  const [slot] = load("@/lib/schedule").buildUpcomingSlots();
  const now = new Date(slot.date + "T00:00:00Z");
  const input = {
    source: "email", email: "participant@example.test", name: "Test Person",
    origin: "https://example.test", classDate: slot.date, classType: slot.classType,
  };
  const first = await createBooking(env, { ...input, locale: "ru" });
  assert.equal(await enqueueUpcomingReminders(env, now), 1);
  assert.equal(await cancelBookingByAdmin(env, first.id), "cancelled");
  const second = await createBooking(env, { ...input, locale: "en" });
  assert.equal(second.id, first.id);
  assert.equal(await enqueueUpcomingReminders(env, now), 1);
  assert.equal(await enqueueUpcomingReminders(env, now), 0);
  await processOutbox(env);
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].html, /lang="en"/);

  assert.equal(await cancelBookingByAdmin(env, second.id), "cancelled");
  await createBooking(env, { ...input, locale: "ru" });
  assert.equal(await enqueueUpcomingReminders(env, now), 1);
  await processOutbox(env);
  assert.equal(reminders.length, 2);
  assert.match(reminders[1].html, /lang="ru"/);
});

test("Admin pages and feedback follow the selected language on isolated data", { timeout: 30_000 }, async (t) => {
  const db = await localDb(t);
  const adminEmail = "admin@example.test";
  const request = {
    email: adminEmail,
    document: {
      set cookie(value) {
        assert.match(value, /Path=\/admin;.*SameSite=Lax; Secure/);
        request.locale = value.split(";")[0].split("=")[1];
      },
    },
    window: { location: { protocol: "https:", reload: () => { reloaded = true; } } },
  };
  let reloaded = false;
  const env = { DB: db, ADMIN_EMAIL: adminEmail, CRON_SECRET: "isolated-cron-secret" };
  const load = loadBookingModules(env, undefined, request);
  const { adminDiagnostic } = load("@/lib/admin-diagnostic");
  const { formatAdminTimestamp } = load("@/lib/admin-locale");
  const { AdminLanguage } = load("@/app/admin/AdminLanguage");
  const { POST: sync } = load("@/app/api/cron/calendar-sync/route");
  const { POST: attendance } = load("@/app/api/admin/classes/attendance/route");
  const { default: Layout } = load("@/app/admin/layout");
  const classDate = "2026-01-13";
  const sessionId = classDate + "_beginner";
  const participant = "Isolated Participant";
  const providerDetail = "provider detail: invalid_grant";
  const timestamp = Date.UTC(2026, 0, 13, 23, 30);
  const { buildUpcomingSlots, getSessionId } = load("@/lib/schedule");
  const upcoming = buildUpcomingSlots()[0];
  const upcomingId = getSessionId(upcoming.date, upcoming.classType);

  await db.prepare(`INSERT INTO bookings
    (id, identity_key, source, attendee_name, class_date, class_type, class_time, status,
     attendance_status, cancellation_nonce_hash, created_at, updated_at)
    VALUES ('isolated-booking', 'isolated-identity', 'email', ?, ?, 'beginner', '19:00',
            'booked', 'attended', 'isolated-hash', 0, 0)`).bind(participant, classDate).run();
  await db.prepare(`INSERT INTO notification_outbox
    (id, channel, recipient, template, payload, status, last_error, next_attempt_at, created_at, updated_at)
    VALUES ('isolated-notification', 'email', 'participant@example.test', 'booking_confirmation',
            '{}', 'failed', ?, ?, ?, ?)`)
    .bind(adminDiagnostic("googleOAuthFailed", [], providerDetail), timestamp, timestamp, timestamp).run();
  assert.equal((await sync(new Request("https://example.test/api/cron/calendar-sync", {
    method: "POST", headers: { authorization: "Bearer " + env.CRON_SECRET },
  }))).status, 200);

  async function render(path, action, id = sessionId) {
    const { default: Page } = load("@/app/admin/" + path);
    const page = await Page({ searchParams: Promise.resolve({ action }), params: Promise.resolve({ sessionId: id }) });
    const stream = await renderToReadableStream(await Layout({ children: page }));
    await stream.allReady;
    return new Response(stream).text();
  }

  for (const locale of ["en", "ru", "en"]) {
    if (locale !== (request.locale ?? "en")) {
      reloaded = false;
      const switcher = AdminLanguage({ locale: request.locale, label: "Language" });
      switcher.props.children.find((button) => button.props.lang === locale).props.onClick();
      assert.equal(reloaded, true);
    }
    const russian = locale === "ru";
    const schedule = await render("page");
    assert.match(schedule, new RegExp(`<html lang="${locale}"`));
    assert.match(schedule, russian ? /Посещаемость участников/ : /Participant attendance/);
    assert.ok(schedule.includes(participant));
    assert.match(schedule, /Europe\/Warsaw/);
    const activeLanguage = locale === "ru" ? "Русский" : "English";
    assert.match(schedule, new RegExp(`aria-label="${activeLanguage}" aria-pressed="true"`));

    const details = await render("classes/[sessionId]/page", "attendance_updated");
    assert.match(details, russian ? /Отметить всех пришедшими/ : /Mark all as attended/);
    assert.match(details, russian ? /Посещаемость сохранена/ : /Attendance saved/);
    assert.doesNotMatch(details, /Google Calendar and Meet|Google Calendar и Meet/);
    const upcomingDetails = await render("classes/[sessionId]/page", undefined, upcomingId);
    assert.match(upcomingDetails, russian ? /пока никто не записан/ : /No bookings for this class yet/);

    const settings = await render("settings/page", "telegram_error");
    assert.match(settings, russian ? /Синхронизация Calendar отключена/ : /Calendar sync is disabled/);
    assert.match(settings, russian ? /Не удалось подключить Telegram webhook/ : /Could not connect the Telegram webhook/);

    const delivery = await render("delivery/page");
    assert.match(delivery, russian ? /Не удалось авторизоваться через Google OAuth/ : /Google OAuth authorization failed/);
    assert.ok(delivery.includes(providerDetail));
    assert.ok(delivery.includes(formatAdminTimestamp(timestamp, locale)));
    assert.match(formatAdminTimestamp(timestamp, locale), /14[./]01[./]2026.*00:30/);

    request.email = "visitor@example.test";
    assert.match(await render("page"), russian ? /Нет доступа/ : /Access denied/);
    assert.equal((await attendance(new Request("https://example.test/api/admin/classes/attendance", { method: "POST" }))).status, 403);
    request.email = adminEmail;
  }
});
