"use client";

import { useMemo, useState } from "react";
import { buildUpcomingSlots, type ScheduleSlot } from "@/lib/schedule";

const monthFormatter = new Intl.DateTimeFormat("ru-RU", {
  month: "long",
  timeZone: "UTC",
});
const selectedDateFormatter = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

function asDate(value: string): Date {
  return new Date(`${value}T12:00:00Z`);
}

export default function BookingSection() {
  const slots = useMemo(() => buildUpcomingSlots(), []);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [schedulePage, setSchedulePage] = useState(0);
  const [state, setState] = useState<{
    status: "idle" | "sending" | "success" | "error";
    message?: string;
  }>({ status: "idle" });
  const selected = slots[selectedSlot];
  const slotsPerPage = 4;
  const maxSchedulePage = Math.max(0, Math.ceil(slots.length / slotsPerPage) - 1);
  const visibleSlots = slots.slice(
    schedulePage * slotsPerPage,
    schedulePage * slotsPerPage + slotsPerPage,
  );
  const rangeStart = visibleSlots[0] ? asDate(visibleSlots[0].date) : null;
  const lastVisibleSlot = visibleSlots.at(-1);
  const rangeEnd = lastVisibleSlot ? asDate(lastVisibleSlot.date) : null;
  const rangeLabel =
    rangeStart && rangeEnd
      ? rangeStart.getUTCMonth() === rangeEnd.getUTCMonth()
        ? `${rangeStart.getUTCDate()}–${rangeEnd.getUTCDate()} ${monthFormatter.format(rangeEnd)}`
        : `${rangeStart.getUTCDate()} ${monthFormatter.format(rangeStart)} — ${rangeEnd.getUTCDate()} ${monthFormatter.format(rangeEnd)}`
      : "Ближайшие 30 дней";

  function chooseSlot(index: number) {
    setSelectedSlot(index);
    setState({ status: "idle" });
  }

  function changeSchedulePage(nextPage: number) {
    const safePage = Math.min(Math.max(nextPage, 0), maxSchedulePage);
    setSchedulePage(safePage);
    chooseSlot(safePage * slotsPerPage);
  }

  async function submitBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState({ status: "sending" });
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          website: data.get("website"),
          consent: data.get("consent") === "yes",
          classDate: selected.date,
          classType: selected.classType,
        }),
      });
      const payload = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Не удалось создать запись");
      setState({
        status: "success",
        message: payload.message ?? "Запись подтверждена.",
      });
      form.reset();
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : "Не удалось создать запись",
      });
    }
  }

  if (!selected) return null;

  return (
    <section className="booking section" id="booking">
      <div className="bookingIntro">
        <p className="eyebrow">БЛИЖАЙШИЕ ЗАНЯТИЯ</p>
        <h2>Найдите время<br />для себя</h2>
        <p>
          Запишитесь через Telegram или оставьте email. Подтверждение и ссылка
          Google Meet придут автоматически.
        </p>
        <span className="timezone">Часовой пояс: Europe/Warsaw</span>
        <a className="button telegramButton" href="/api/telegram/start">
          Записаться в Telegram <span>↗</span>
        </a>
        <a className="emailAlternative" href="#email-booking">
          Или записаться без Telegram
        </a>
      </div>

      <div className="calendar" id="email-booking">
        <div className="calendarHead">
          <button
            type="button"
            aria-label="Предыдущие даты"
            disabled={schedulePage === 0}
            onClick={() => changeSchedulePage(schedulePage - 1)}
          >
            ←
          </button>
          <strong>{rangeLabel}</strong>
          <button
            type="button"
            aria-label="Следующие даты"
            disabled={schedulePage === maxSchedulePage}
            onClick={() => changeSchedulePage(schedulePage + 1)}
          >
            →
          </button>
        </div>

        <div className="slotGrid">
          {visibleSlots.map((slot: ScheduleSlot, index) => {
            const absoluteIndex = schedulePage * slotsPerPage + index;
            const date = asDate(slot.date);
            return (
              <button
                type="button"
                className={`slot ${selectedSlot === absoluteIndex ? "selected" : ""}`}
                onClick={() => chooseSlot(absoluteIndex)}
                key={`${slot.date}-${slot.classType}`}
                aria-pressed={selectedSlot === absoluteIndex}
              >
                <span>{slot.day}</span>
                <strong>{date.getUTCDate()}</strong>
                <b>{slot.time}</b>
                <small>{slot.level}</small>
              </button>
            );
          })}
        </div>

        <form className="bookingForm" onSubmit={submitBooking}>
          <p>
            Вы выбрали:{" "}
            <strong>
              {selected.day}, {selectedDateFormatter.format(asDate(selected.date))} · {selected.time}
            </strong>
          </p>
          <label>
            <span>Ваше имя</span>
            <input
              required
              autoComplete="name"
              name="name"
              minLength={2}
              maxLength={100}
              placeholder="Как к вам обращаться?"
            />
          </label>
          <label>
            <span>Email</span>
            <input
              required
              autoComplete="email"
              type="email"
              name="email"
              maxLength={254}
              placeholder="Для подтверждения записи"
            />
          </label>
          <label className="honeypot" aria-hidden="true">
            <span>Сайт</span>
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
          <label className="consent">
            <input required type="checkbox" name="consent" value="yes" />
            <span>
              Я согласен(-на) на обработку имени и email для организации занятия
              и получения связанных с ним уведомлений.
            </span>
          </label>
          <button className="button dark" type="submit" disabled={state.status === "sending"}>
            {state.status === "sending" ? "Записываем…" : "Записаться по email"} <span>↗</span>
          </button>
          {state.status === "success" && (
            <p className="success" role="status">{state.message}</p>
          )}
          {state.status === "error" && (
            <p className="formError" role="alert">{state.message}</p>
          )}
        </form>
      </div>
    </section>
  );
}
