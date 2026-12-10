import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// Execute the real TypeScript modules with an isolated clock and no external bindings.
function loadModules(now) {
  const cache = new Map();
  const require = createRequire(import.meta.url);
  const db = {
    prepare() { throw new Error("Unexpected database access"); },
    batch() { throw new Error("Unexpected database write"); },
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now.value])); }
    static now() { return new Date(now.value).getTime(); }
  }
  function load(path, extension = "ts") {
    if (cache.has(path)) return cache.get(path).exports;
    const loaded = { exports: {} };
    cache.set(path, loaded);
    const code = ts.transpileModule(readFileSync(new URL(`../${path}.${extension}`, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    vm.runInNewContext(code, {
      module: loaded, exports: loaded.exports, Date: Clock, Error, Intl, Request, Response, URL,
      fetch() { throw new Error("Unexpected network access"); },
      require(id) {
        if (id === "cloudflare:workers") return { env: { DB: db } };
        if (id === "@/lib/outbox") return {
          attemptOutboxDelivery() { throw new Error("Unexpected notification delivery"); },
        };
        if (id === "@/messages") return load("messages/index");
        if (id.startsWith("@/")) return load(id.slice(2));
        if (path.startsWith("messages/") && id.startsWith("./")) return load(`messages/${id.slice(2)}`);
        return require(id);
      },
    }, { filename: path });
    return loaded.exports;
  }
  return load;
}

// Tuesdays and Saturdays on both sides of each 2026 Warsaw DST transition.
const boundaries = [
  ["2026-03-24", "beginner", "18:00"],
  ["2026-03-28", "experienced", "08:00"],
  ["2026-03-31", "beginner", "17:00"],
  ["2026-04-04", "experienced", "07:00"],
  ["2026-10-20", "beginner", "17:00"],
  ["2026-10-24", "experienced", "07:00"],
  ["2026-10-27", "beginner", "18:00"],
  ["2026-10-31", "experienced", "08:00"],
];

for (const [date, classType, utcTime] of boundaries) {
  test(`${date} ${classType}: available until cutoff, rejected one hour before start`, async () => {
    const start = Date.parse(`${date}T${utcTime}:00Z`);
    const cutoff = start - 60 * 60 * 1000;
    const clock = { value: cutoff - 1 };
    const load = loadModules(clock);
    const { buildUpcomingSlots, getValidSlot } = load("lib/schedule");
    const { POST } = load("app/api/bookings/route");
    const { createBooking } = load("lib/bookings");
    const BookingSection = load("app/BookingSection", "tsx").default;
    const firstDisplayedDay = () => renderToStaticMarkup(createElement(BookingSection, { locale: "ru" }))
      .match(/class="slot [^"]*"[^>]*><span>[^<]+<\/span><strong>(\d+)<\/strong>/)?.[1];
    const before = buildUpcomingSlots();
    assert.ok(getValidSlot(date, classType));
    assert.equal(before[0].date, date);
    assert.equal(firstDisplayedDay(), String(Number(date.slice(-2))));
    for (const offset of [0, 1, 60_000]) {
      clock.value = cutoff + offset;
      assert.equal(getValidSlot(date, classType), null);
      assert.deepEqual(buildUpcomingSlots(), before.slice(1), "all future slots in the horizon remain unchanged");
      assert.equal(firstDisplayedDay(), String(Number(before[1].date.slice(-2))), "UI starts with the next future slot");
      const response = await POST(new Request("https://example.test/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Test", email: "test@example.test", consent: true, classDate: date, classType }),
      }));
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error, "Это занятие недоступно для записи");
      await assert.rejects(createBooking({ DB: {} }, {
        source: "telegram", name: "Test", telegramUserId: "1", telegramChatId: "1",
        classDate: date, classType, origin: "https://example.test",
      }), /Это занятие недоступно для записи/);
    }
  });
}

test("the 30-day horizon uses Warsaw's date even when UTC is still the previous day", () => {
  const load = loadModules({ value: "2026-03-30T22:00:00Z" });
  const { buildUpcomingSlots } = load("lib/schedule");
  const slots = buildUpcomingSlots();
  assert.equal(slots[0].date, "2026-03-31");
  assert.equal(slots.at(-1).date, "2026-04-28");
  assert.equal(slots.length, 9);
});
