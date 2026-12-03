import { getRuntimeEnv, requireDb } from "@/lib/runtime-env";
import { meetingUrl, personalCalendarText } from "@/lib/bookings";
import { sha256, verifyCancellationToken } from "@/lib/security";
import type { ClassType } from "@/lib/schedule";

export const dynamic = "force-dynamic";

type Booking = {
  id: string;
  class_date: string;
  class_type: ClassType;
  class_time: string;
  notification_locale: string | null;
  timezone: "Europe/Warsaw";
  meet_url: string | null;
  cancellation_nonce_hash: string;
};

function escapeIcs(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll(";", "\\;").replaceAll(",", "\\,").replaceAll(/\r?\n/gu, "\\n");
}

function localIcsDate(date: string, time: string): string {
  return `${date.replaceAll("-", "")}T${time.replaceAll(":", "")}00`;
}

function endTime(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  const end = hour * 60 + minute + 60;
  return `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
}

export async function GET(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token");
  const env = getRuntimeEnv();
  if (!token || !env.CANCEL_TOKEN_SECRET) return new Response("Not found", { status: 404 });
  const verified = await verifyCancellationToken(token, env.CANCEL_TOKEN_SECRET);
  if (!verified) return new Response("Not found", { status: 404 });

  const booking = await requireDb(env)
    .prepare(`SELECT b.id, b.class_date, b.class_type, b.class_time, b.timezone,
      b.notification_locale, b.cancellation_nonce_hash, s.meet_url
      FROM bookings b LEFT JOIN class_sessions s ON s.id = b.session_id
      WHERE b.id = ? AND b.status = 'booked'`)
    .bind(verified.bookingId)
    .first<Booking>();
  if (!booking || booking.cancellation_nonce_hash !== await sha256(verified.nonce)) {
    return new Response("Not found", { status: 404 });
  }

  const meetUrl = meetingUrl(env, booking.class_type, booking.meet_url);
  const locale = booking.notification_locale === "ru" ? "ru" : "en";
  const { title, description } = personalCalendarText(booking.class_type, meetUrl, locale);
  const body = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pilates by Anastasia//Personal Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${booking.id}@pilates-by-anastasia`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`,
    `DTSTART;TZID=Europe/Warsaw:${localIcsDate(booking.class_date, booking.class_time)}`,
    `DTEND;TZID=Europe/Warsaw:${localIcsDate(booking.class_date, endTime(booking.class_time))}`,
    `SUMMARY:${escapeIcs(title)}`, `DESCRIPTION:${escapeIcs(description)}`, "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
  return new Response(body, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": "attachment; filename=pilates-by-anastasia.ics", "Cache-Control": "private, no-store" } });
}
