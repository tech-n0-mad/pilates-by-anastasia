"use client";

import type { AdminMessages } from "@/messages/admin";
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
  copy: AdminMessages;
  sessionId: string;
  bookings: Booking[];
  ended: boolean;
  canCancelBooking: boolean;
  sessionStatus: ClassSessionStatus;
};

function attendanceLabel(value: AttendanceStatus, copy: AdminMessages): string {
  if (value === "attended") return copy.attended;
  if (value === "no_show") return copy.noShow;
  return copy.unmarked;
}

export function AttendanceManager({ copy, sessionId, bookings: initialBookings, ended, canCancelBooking, sessionStatus }: Props) {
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
      const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: "booking_not_found" | "attendance_too_early" } | null;
      if (!response.ok || !payload?.ok) {
        setBookings(previous);
        setNotice(payload?.error === "booking_not_found" ? copy.bookingNotFound
          : payload?.error === "attendance_too_early" ? copy.attendanceTooEarly
          : copy.attendanceFailed);
        return;
      }
      setNotice(bookingId ? copy.attendanceSaved : copy.allAttended);
    } catch {
      setBookings(previous);
      setNotice(copy.attendanceFailed);
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <section className="adminStats" aria-label={copy.classSummary}>
        <article><span>{copy.bookedTotal}</span><strong>{active.length}</strong></article>
        <article><span>{copy.attendedTotal}</span><strong>{attended}</strong></article>
        <article><span>{copy.noShowTotal}</span><strong>{noShow}</strong></article>
        <article><span>{copy.cancelled}</span><strong>{cancelled}</strong></article>
        <article><span>{copy.unmarked}</span><strong>{unmarked}</strong></article>
      </section>

      {sessionStatus !== "cancelled" && ended && (
        <section className="classSessionActions">
          <div>
            <p className="adminKicker">{copy.attendanceKicker}</p>
            <h2>{copy.markParticipants}</h2>
            <p>{copy.markParticipantsNote}</p>
          </div>
          <button
            className="button primary"
            type="button"
            disabled={pending !== null || active.length === 0}
            onClick={() => updateAttendance("attended")}
          >
            {copy.markAllAttended}
          </button>
        </section>
      )}

      {notice && <p className="attendanceInlineNotice" role="status">{notice}</p>}

      <section className="adminBookings">
        <div className="adminSectionHead">
          <div>
            <p className="adminKicker">{copy.participantsKicker}</p>
            <h2>{copy.classParticipants}</h2>
          </div>
          <span>{bookings.length}</span>
        </div>
        <div className="adminTableWrap">
          <table className="adminTable classSessionTable">
            <thead>
              <tr>
                <th>{copy.participant}</th>
                <th>{copy.source}</th>
                <th>{copy.booking}</th>
                <th>{copy.attendance}</th>
                <th>{copy.actions}</th>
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
                    <span className={`statusBadge ${booking.status}`}>{booking.status === "booked" ? copy.booked : copy.cancelled}</span>
                    {booking.cancellation_kind && <small>{booking.cancellation_kind === "class" ? copy.classCancellation : booking.cancellation_kind === "admin" ? copy.cancelledByAdmin : copy.cancelledByParticipant}</small>}
                  </td>
                  <td>
                    {booking.status === "cancelled" ? <span className="adminMuted">{copy.attendanceExcluded}</span> : <span className={`attendanceBadge ${booking.attendance_status}`}>{attendanceLabel(booking.attendance_status, copy)}</span>}
                  </td>
                  <td>
                    <div className="adminRowActions">
                      {booking.status === "booked" && !ended && (
                        <>
                          <form action="/api/admin/bookings/remind" method="post">
                            <input type="hidden" name="booking_id" value={booking.id} />
                            <input type="hidden" name="session_id" value={sessionId} />
                            <button className="adminTextButton" type="submit">{copy.sendReminder}</button>
                          </form>
                          {canCancelBooking && sessionStatus === "scheduled" && (
                            <form action="/api/admin/bookings/cancel" method="post">
                              <input type="hidden" name="booking_id" value={booking.id} />
                              <input type="hidden" name="session_id" value={sessionId} />
                              <button className="adminTextButton" type="submit">{copy.cancelBooking}</button>
                            </form>
                          )}
                        </>
                      )}
                      {booking.status === "booked" && ended && (
                        <div className="attendanceActions">
                          <button className="adminTextButton" type="button" disabled={pending !== null} onClick={() => updateAttendance("attended", booking.id)}>{copy.attended}</button>
                          <button className="adminTextButton" type="button" disabled={pending !== null} onClick={() => updateAttendance("no_show", booking.id)}>{copy.noShow}</button>
                        </div>
                      )}
                      {booking.status === "cancelled" && <span className="adminMuted">—</span>}
                    </div>
                  </td>
                </tr>
              ))}
              {!bookings.length && <tr><td colSpan={5}><p className="adminMuted">{copy.noBookings}</p></td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
