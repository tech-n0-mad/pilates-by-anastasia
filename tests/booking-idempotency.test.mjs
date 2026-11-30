import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { Miniflare } from "miniflare";
import ts from "typescript";

function loadBookingModules(env, fetch = () => { throw new Error("External delivery is disabled"); }) {
  const modules = new Map();
  const root = new URL("../", import.meta.url);
  function load(path, parent = root) {
    if (path === "cloudflare:workers") return { env };
    assert.ok(path.startsWith("@/") || path.startsWith("."), path);
    const base = path.startsWith("@/") ? new URL(path.slice(2), root) : new URL(path, parent);
    const sibling = new URL(`${base.href}.ts`);
    const file = existsSync(sibling) ? sibling : new URL(`${base.href}/index.ts`);
    if (modules.has(file.href)) return modules.get(file.href).exports;
    const loaded = { exports: {} };
    modules.set(file.href, loaded);
    const source = readFileSync(file, "utf8");
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    vm.runInNewContext(outputText, {
      module: loaded, exports: loaded.exports, require: (id) => load(id, file),
      Error, crypto, TextEncoder, btoa, atob, URL,
      Request, Response, fetch,
    }, { filename: path });
    return loaded.exports;
  }
  return load;
}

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

async function localDb(t) {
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
    const sql = await readFile(new URL(file, directory), "utf8");
    await db.batch(sql.split("--> statement-breakpoint").map((part) => db.prepare(part.trim())));
  }
  return db;
}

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
  assert.deepEqual(telegramCalls.map(({ text }) => text).sort(), ["Вы уже записаны", "Запись подтверждена"]);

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
