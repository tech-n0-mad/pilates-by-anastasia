import { adminDiagnostic } from "@/lib/admin-diagnostic";
import { getGoogleAccessToken } from "@/lib/google-oauth";
import type { RuntimeEnv } from "@/lib/runtime-env";
import { CLASS_SCHEDULE, type ScheduleSlot } from "@/lib/schedule";
import { messages, type Locale } from "@/messages";
import {
  CalendarProviderError,
  type CalendarEvent,
  type CalendarProvider,
} from "./types";

type GoogleEvent = {
  id?: string;
  status?: string;
  htmlLink?: string;
  hangoutLink?: string;
  conferenceData?: {
    entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    createRequest?: { status?: { statusCode?: string } };
  };
};

function requireCalendarId(env: RuntimeEnv): string {
  const value = env.GOOGLE_CALENDAR_ID?.trim();
  if (!value) throw new CalendarProviderError(adminDiagnostic("missingSetting", ["GOOGLE_CALENDAR_ID"]));
  return value;
}

function addOneHour(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${String(hour + 1).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function base32Hex(bytes: Uint8Array): string {
  const alphabet = "0123456789abcdefghijklmnopqrstuv";
  let buffer = 0;
  let bits = 0;
  let output = "";
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return bits > 0 ? `${output}${alphabet[(buffer << (5 - bits)) & 31]}` : output;
}

async function calendarEventId(sessionId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sessionId));
  // Calendar accepts only base32hex characters (0-9, a-v) in caller-supplied IDs.
  return `pba${base32Hex(new Uint8Array(digest))}`;
}

function parseGoogleEvent(event: GoogleEvent): CalendarEvent {
  if (!event.id) throw new CalendarProviderError(adminDiagnostic("calendarMissingId"));
  const videoEntry = event.conferenceData?.entryPoints?.find(
    (entry) => entry.entryPointType === "video" && entry.uri,
  );
  const meetUrl = event.hangoutLink ?? videoEntry?.uri;
  const conferenceStatus = event.conferenceData?.createRequest?.status?.statusCode;
  return {
    id: event.id,
    htmlLink: event.htmlLink,
    meetUrl,
    conferencePending: !meetUrl && conferenceStatus !== "failure",
    cancelled: event.status === "cancelled",
  };
}

const instructorCalendarDescriptions = {
  en: "Online Mat Pilates class with Anastasia. Duration: 60 minutes. Equipment: a mat.",
  ru: "Онлайн-занятие Mat Pilates с Анастасией. Продолжительность: 60 минут. Оборудование: коврик.",
} satisfies Record<Locale, string>;

function eventDetails(sessionId: string, slot: ScheduleSlot) {
  const locale = CLASS_SCHEDULE[slot.classType].teachingLanguage;
  return {
    summary: `${messages[locale].schedule.names[slot.classType]} — Pilates by Anastasia`,
    description: instructorCalendarDescriptions[locale],
    start: {
      dateTime: `${slot.date}T${slot.time}:00`,
      timeZone: "Europe/Warsaw",
    },
    end: {
      dateTime: `${slot.date}T${addOneHour(slot.time)}:00`,
      timeZone: "Europe/Warsaw",
    },
    visibility: "private",
    reminders: { useDefault: false },
    extendedProperties: { private: { pilatesSessionId: sessionId } },
  };
}

export class GoogleCalendarProvider implements CalendarProvider {
  private readonly calendarId: string;

  constructor(private readonly env: RuntimeEnv) {
    this.calendarId = requireCalendarId(env);
  }

  private eventUrl(eventId?: string): string {
    const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(this.calendarId)}/events`;
    return eventId ? `${base}/${encodeURIComponent(eventId)}` : base;
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    const token = await getGoogleAccessToken(this.env);
    return fetch(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  }

  async createEvent(sessionId: string, slot: ScheduleSlot): Promise<CalendarEvent> {
    const stableId = await calendarEventId(sessionId);
    const response = await this.request(
      `${this.eventUrl()}?conferenceDataVersion=1&sendUpdates=none`,
      {
        method: "POST",
        body: JSON.stringify({
          id: stableId,
          ...eventDetails(sessionId, slot),
          conferenceData: {
            createRequest: {
              requestId: stableId,
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
        }),
      },
    );
    if (response.status === 409) return this.getEvent(stableId);
    if (!response.ok) {
      throw new CalendarProviderError(
        adminDiagnostic("calendarCreateFailed", [response.status], await response.text()),
        response.status,
      );
    }
    return parseGoogleEvent((await response.json()) as GoogleEvent);
  }

  async updateEvent(
    eventId: string,
    sessionId: string,
    slot: ScheduleSlot,
  ): Promise<CalendarEvent> {
    const response = await this.request(
      `${this.eventUrl(eventId)}?conferenceDataVersion=1&sendUpdates=none`,
      {
        method: "PATCH",
        body: JSON.stringify(eventDetails(sessionId, slot)),
      },
    );
    if (!response.ok) {
      throw new CalendarProviderError(
        adminDiagnostic("calendarUpdateFailed", [response.status], await response.text()),
        response.status,
      );
    }
    return parseGoogleEvent((await response.json()) as GoogleEvent);
  }

  async getEvent(eventId: string): Promise<CalendarEvent> {
    const response = await this.request(this.eventUrl(eventId), { method: "GET" });
    if (!response.ok) {
      throw new CalendarProviderError(
        adminDiagnostic("calendarReadFailed", [response.status], await response.text()),
        response.status,
      );
    }
    return parseGoogleEvent((await response.json()) as GoogleEvent);
  }

  async deleteEvent(eventId: string): Promise<void> {
    const response = await this.request(
      `${this.eventUrl(eventId)}?sendUpdates=none`,
      { method: "DELETE" },
    );
    if (response.ok || response.status === 404 || response.status === 410) return;
    throw new CalendarProviderError(
      adminDiagnostic("calendarDeleteFailed", [response.status], await response.text()),
      response.status,
    );
  }
}
