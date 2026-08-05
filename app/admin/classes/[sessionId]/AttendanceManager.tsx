"use client";

import { useMemo, useState } from "react";
import type { AttendanceStatus, ClassSessionStatus } from "@/lib/class-sessions";

type Booking = {
  id: string;
  source: "email" | "telegram";
  attendee_name: string;
  attendee_email: string | null;
  telegram_user_id: string | null;
  status: "booked" | "cancelled";
  cancellation_kind: "participant" | "admin" | "class" | null;
  attendance_status: AttendanceStatus;
};

type Props = {
  sessionId: string;
  bookings: Booking[];
  ended: boolean;
  sessionStatus: ClassSessionStatus;
};

function attendanceLabel(value: AttendanceStatus): string {
  if (value === "attended") return "Пришёл";
  if (value === "no_show") return "Не пришёл";
  return "Не отмечено";
}

export function AttendanceManager({ sessionId, bookings: initialBookings, ended, sessionStatus }: Props) {
  const [bookings, setBookings] = useState(initialBookings);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const active = useMemo(() => bookings.filter((booking) => booking.status === "booked"), [bookings]);
  const attended = active.filter((booking) => booking.attendance_status === "attended").length;
  const noShow = active.filter((booking) => booking.attendance_status === "no_show").length;
  const unmarked = active.filter((booking) => booking.attendance_status === "unmarked").length;
  const cancelled = bookings.filter((booking) => booking.status === "cancelled").length;

  async function updateAttendance(
    attendance: Exclude<AttendanceStatus, "unmarked">,
    bookingId?: string,
  ) {
    const previous = bookings;
    const pendingKey = bookingId ?? "all";
    setPending(pendingKey);
    setNotice(null);
    setBookings((current) => current.map((booking) =>
      booking.status !== "booked" || (bookingId && booking.id !== bookingId)
        ? booking
        : { ...booking, attendance_status: attendance },
    ));

    try {
      const body = new FormData();
      body.set("session_id", sessionId);
      if (bookingId) {
        body.set("booking_id", bookingId);
        body.set("attendance", attendance);
      } else {
        body.set("mode", "all_attended");
      }
      const response = await fetch("/api/admin/classes/attendance", {
        method: "POST",
        headers: { Accept: "application/json" },
        body,
      });
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !payload?.ok) throw new Error(payload?.error ?? "Не удалось обновить посещаемость");
      setNotice(bookingId ? "Посещаемость обновлена" : "Все участники отмечены пришедшими");
    } catch (error) {
      setBookings(previous);
      setNotice(error instanceof Error ? error.message : "Не удалось обновить посещаемость");
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <section className="adminStats" aria-label="Сводка занятия">
        <article><span>Записано</span><strong>{active.length}</strong></article>
        <article><span>Пришло</span><strong>{attended}</strong></article>
        <article><span>Не пришло</span><strong>{noShow}</strong></article>
        <article><span>Отменено</span><strong>{cancelled}</strong></article>
        <article><span>Не отмечено</span><strong>{unmarked}</strong></article>
      </section>

      {sessionStatus !== "cancelled" && ended && (
        <section className="classSessionActions">
          <div>
            <p className="adminKicker">ПОСЕЩАЕМОСТЬ</p>
            <h2>Отметить участников</h2>
            <p>Сначала можно отметить всех, затем изменить отсутствующих.</p>
          </div>
          <button
            className="button primary"
            type="button"
            disabled={pending !== null || active.length === 0}
            onClick={() => updateAttendance("attended")}
          >
            Отметить всех пришедшими
          </button>
        </section>
      )}

      {notice && <p className="attendanceInlineNotice" role="status">{notice}</p>}

      <section className="adminBookings">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">УЧАСТНИКИ</p>
            <h2>Участники занятия</h2>
          </div>
          <span>{bookings.length}</span>
        </div>
        <div className="adminTableWrap">
          <table className="adminTable classSessionTable">
            <thead>
              <tr>
                <th>Участник</th>
                <th>Источник</th>
                <th>Запись</th>
                <th>Посещаемость</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td>
                    <strong>{booking.attendee_name}</strong>
                    <small>{booking.attendee_email ?? `Telegram ID ${booking.telegram_user_id}`}</small>
                  </td>
                  <td><span className="sourceBadge">{booking.source === "telegram" ? "Telegram" : "Email"}</span></td>
                  <td>
                    <span className={`statusBadge ${booking.status}`}>{booking.status === "booked" ? "Записан" : "Отменено"}</span>
                    {booking.cancellation_kind && <small>{booking.cancellation_kind === "class" ? "Отмена занятия" : booking.cancellation_kind === "admin" ? "Администратором" : "Участником"}</small>}
                  </td>
                  <td>
                    {booking.status === "cancelled" ? <span className="adminMuted">Не учитывается</span> : <span className={`attendanceBadge ${booking.attendance_status}`}>{attendanceLabel(booking.attendance_status)}</span>}
                  </td>
                  <td>
                    <div className="adminRowActions">
                      {booking.status === "booked" && !ended && (
                        <>
                          <form action="/api/admin/bookings/remind" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <input type="hidden" name="session_id" value={sessionId} />
                            <button className="adminTextButton" type="submit">Отправить напоминание</button>
                          </form>
                          <form action="/api/admin/bookings/cancel" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <input type="hidden" name="session_id" value={sessionId} />
                            <button className="adminTextButton" type="submit">Отменить запись</button>
                          </form>
                        </>
                      )}
                      {booking.status === "booked" && ended && (
                        <div className="attendanceActions">
                          <button className="adminTextButton" type="button" disabled={pending !== null} onClick={() => updateAttendance("attended", booking.id)}>Пришёл</button>
                          <button className="adminTextButton" type="button" disabled={pending !== null} onClick={() => updateAttendance("no_show", booking.id)}>Не пришёл</button>
                        </div>
                      )}
                      {booking.status === "cancelled" && <span className="adminMuted">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {!bookings.length && <tr><td colSpan={5}><p className="adminMuted">На это занятие пока никто не записан.</p></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
