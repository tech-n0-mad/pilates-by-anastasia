"use client";

import { useEffect, useRef, useState } from "react";
import { buildUpcomingSlots, CLASS_SCHEDULE, getSessionId, getValidSlot, WARSAW_TIMEZONE, type ScheduleSlot } from "@/lib/schedule";
import { dateLocale, messages, type Locale } from "@/messages";

function capitalise(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function asDate(value: string): Date {
  return new Date(`${value}T12:00:00Z`);
}

export default function BookingSection({ locale }: { locale: Locale }) {
  const { booking, schedule } = messages[locale];
  const monthFormatter = new Intl.DateTimeFormat(dateLocale[locale], { month: "long", timeZone: "UTC" });
  const dateFormatter = new Intl.DateTimeFormat(dateLocale[locale], { day: "numeric", month: "long", timeZone: "UTC" });
  const weekDayFormatter = new Intl.DateTimeFormat(dateLocale[locale], { weekday: "short", timeZone: "UTC" });
  const slotLanguage = (slot: ScheduleSlot) => schedule.languages[CLASS_SCHEDULE[slot.classType].teachingLanguage];
  const [slots, setSlots] = useState(() => buildUpcomingSlots());
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [schedulePage, setSchedulePage] = useState(0);
  const [cancelledSessions, setCancelledSessions] = useState<Set<string>>(new Set());
  const [state, setState] = useState<{
    status: "idle" | "sending" | "success" | "error";
    message?: string;
  }>({ status: "idle" });
  const [turnstileSiteKey, setTurnstileSiteKey] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileContainer = useRef<HTMLDivElement>(null);
  const selected = slots[selectedSlot];
  const selectedCancelled = selected
    ? cancelledSessions.has(getSessionId(selected.date, selected.classType))
    : false;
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
        ? `${capitalise(monthFormatter.format(rangeEnd))}, ${rangeStart.getUTCDate()}–${rangeEnd.getUTCDate()}`
        : `${capitalise(monthFormatter.format(rangeStart))} ${rangeStart.getUTCDate()} — ${capitalise(monthFormatter.format(rangeEnd))} ${rangeEnd.getUTCDate()}`
      : schedule.upcoming;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const next = buildUpcomingSlots();
      if (JSON.stringify(next) !== JSON.stringify(slots)) {
        setSlots(next);
        setSelectedSlot((current) => {
          const previous = slots[current];
          const index = next.findIndex((slot) =>
            slot.date === previous?.date && slot.classType === previous?.classType,
          );
          return Math.max(0, index);
        });
        setSchedulePage((current) => Math.min(current, Math.max(0, Math.ceil(next.length / slotsPerPage) - 1)));
      }
      timer = setTimeout(refresh, 60_000 - Date.now() % 60_000);
    };
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [slots]);

  useEffect(() => {
    let active = true;
    fetch("/api/schedule")
      .then((response) => response.json())
      .then((payload: { cancelled?: string[] }) => {
        if (!active) return;
        const cancelled = new Set(payload.cancelled ?? []);
        setCancelledSessions(cancelled);
        setSelectedSlot((current) => {
          const currentSlot = slots[current];
          if (
            currentSlot &&
            !cancelled.has(getSessionId(currentSlot.date, currentSlot.classType))
          ) {
            return current;
          }
          const next = slots.findIndex(
            (slot) => !cancelled.has(getSessionId(slot.date, slot.classType)),
          );
          return next >= 0 ? next : current;
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [slots]);

  useEffect(() => {
    let active = true;
    fetch("/api/public-config")
      .then((response) => response.json())
      .then((payload: { turnstileSiteKey?: string | null }) => {
        if (active) setTurnstileSiteKey(payload.turnstileSiteKey ?? null);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!turnstileSiteKey || !turnstileContainer.current) return;
    const render = () => {
      const api = window.turnstile;
      if (!api || !turnstileContainer.current) return;
      turnstileContainer.current.replaceChildren();
      api.render(turnstileContainer.current, {
        sitekey: turnstileSiteKey,
        theme: "light",
        language: locale,
        callback: (token: string) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(null),
      });
    };
    const existing = document.querySelector('script[src^="https://challenges.cloudflare.com/turnstile/"]');
    if (existing) {
      render();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = render;
    document.head.appendChild(script);
  }, [locale, turnstileSiteKey]);

  function chooseSlot(index: number) {
    const slot = slots[index];
    if (!slot || cancelledSessions.has(getSessionId(slot.date, slot.classType))) return;
    if (!getValidSlot(slot.date, slot.classType)) return;
    setSelectedSlot(index);
    setState({ status: "idle" });
  }

  function changeSchedulePage(nextPage: number) {
    const safePage = Math.min(Math.max(nextPage, 0), maxSchedulePage);
    setSchedulePage(safePage);
    const first = safePage * slotsPerPage;
    const nextAvailable = slots.findIndex(
      (slot, index) =>
        index >= first &&
        index < first + slotsPerPage &&
        !cancelledSessions.has(getSessionId(slot.date, slot.classType)),
    );
    if (nextAvailable >= 0) chooseSlot(nextAvailable);
  }

  async function submitBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState({ status: "sending" });
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      if (!selected || !getValidSlot(selected.date, selected.classType)) {
        setState({ status: "error", message: booking.errors.unavailable });
        return;
      }
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale,
          name: data.get("name"),
          email: data.get("email"),
          website: data.get("website"),
          consent: data.get("consent") === "yes",
          turnstileToken,
          classDate: selected.date,
          classType: selected.classType,
        }),
      });
      const payload = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) {
        setState({ status: "error", message: payload.error ?? booking.errors.failed });
        return;
      }
      setState({
        status: "success",
        message: payload.message ?? booking.results.fallback,
      });
      form.reset();
      setTurnstileToken(null);
    } catch {
      setState({
        status: "error",
        message: booking.errors.failed,
      });
    }
  }

  if (!selected) return null;

  return (
    <section className="booking section" id="booking">
      <div className="bookingIntro">
        <h2>{booking.title}</h2>
        <p>{booking.intro}</p>
        <div className="bookingActions">
          <a className="button telegramButton" href="https://t.me/PilatesByAnastasiaBot?start=booking">
            {booking.telegram} <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span>
          </a>
        </div>
      </div>

      <div className="calendar" id="email-booking">
        <div className="calendarHead">
          <button
            type="button"
            aria-label={schedule.previous}
            disabled={schedulePage === 0}
            onClick={() => changeSchedulePage(schedulePage - 1)}
          >
            ←
          </button>
          <strong>{rangeLabel}</strong>
          <button
            type="button"
            aria-label={schedule.next}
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
            const cancelled = cancelledSessions.has(
              getSessionId(slot.date, slot.classType),
            );
            return (
              <button
                type="button"
                className={`slot ${selectedSlot === absoluteIndex ? "selected" : ""} ${cancelled ? "cancelled" : ""}`}
                onClick={() => chooseSlot(absoluteIndex)}
                key={`${slot.date}-${slot.classType}`}
                aria-pressed={selectedSlot === absoluteIndex}
                disabled={cancelled}
                aria-label={
                  cancelled
                    ? `${schedule.names[slot.classType]}, ${dateFormatter.format(date)}, ${slot.time}, ${slotLanguage(slot)}, ${schedule.slot.cancelled}`
                    : undefined
                }
              >
                <span>{weekDayFormatter.format(date)}</span>
                <strong>{date.getUTCDate()}</strong>
                <b>{slot.time}</b>
                <small>{cancelled ? schedule.slot.cancelled : schedule.slot.level}</small>
                <small>{slotLanguage(slot)}</small>
              </button>
            );
          })}
        </div>

        {selectedCancelled ? (
          <div className="cancelledBookingNotice" role="status">
            <strong>{booking.cancelled.title}</strong>
            <p>{booking.cancelled.text}</p>
          </div>
        ) : (
        <form className="bookingForm" onSubmit={submitBooking}>
          <p>
            {booking.selected}{" "}
            <strong>
              {weekDayFormatter.format(asDate(selected.date))}, {dateFormatter.format(asDate(selected.date))} · {selected.time} ({WARSAW_TIMEZONE}) · {slotLanguage(selected)}
            </strong>
          </p>
          <label>
            <span>{booking.form.name}</span>
            <input
              required
              autoComplete="name"
              name="name"
              minLength={2}
              maxLength={100}
              placeholder={booking.form.namePlaceholder}
              onInvalid={(event) => event.currentTarget.setCustomValidity(booking.errors.invalidName)}
              onInput={(event) => event.currentTarget.setCustomValidity("")}
            />
          </label>
          <label>
            <span>{booking.form.email}</span>
            <input
              required
              autoComplete="email"
              type="email"
              name="email"
              maxLength={254}
              placeholder={booking.form.emailPlaceholder}
              onInvalid={(event) => event.currentTarget.setCustomValidity(booking.errors.invalidEmail)}
              onInput={(event) => event.currentTarget.setCustomValidity("")}
            />
          </label>
          <label className="honeypot" aria-hidden="true">
            <span>{booking.form.website}</span>
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
          <label className="consent">
            <input required type="checkbox" name="consent" value="yes"
              onInvalid={(event) => event.currentTarget.setCustomValidity(booking.errors.consent)}
              onInput={(event) => event.currentTarget.setCustomValidity("")} />
            <span>{booking.form.consent}</span>
          </label>
          {turnstileSiteKey && <div className="turnstile" ref={turnstileContainer} />}
          <button className="button dark" type="submit" disabled={state.status === "sending"}>
            {state.status === "sending" ? booking.form.sending : booking.form.submit} <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span>
          </button>
          {state.status === "success" && (
            <p className="success" role="status">{state.message}</p>
          )}
          {state.status === "error" && (
            <p className="formError" role="alert">{state.message}</p>
          )}
        </form>
        )}
      </div>
    </section>
  );
}
