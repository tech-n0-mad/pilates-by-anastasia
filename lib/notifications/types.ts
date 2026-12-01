import type { ClassType } from "@/lib/schedule";
import type { Locale } from "@/messages";

export type NotificationTemplate =
  | "booking_confirmation"
  | "booking_reminder"
  | "booking_cancellation"
  | "class_cancellation"
  | "admin_booking"
  | "admin_cancellation";

export type BookingNotification = {
  bookingId: string;
  name: string;
  email?: string;
  source: "email" | "telegram";
  locale?: Locale;
  classDate: string;
  classType: ClassType;
  classTime: string;
  timezone: "Europe/Warsaw";
  meetUrl?: string;
  cancelUrl?: string;
  calendarUrl?: string;
  cancellationNote?: string;
};

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export interface NotificationProvider {
  sendBookingConfirmation(
    recipient: string,
    notification: BookingNotification,
  ): Promise<void>;
  sendReminder(
    recipient: string,
    notification: BookingNotification,
  ): Promise<void>;
  sendCancellation(
    recipient: string,
    notification: BookingNotification,
  ): Promise<void>;
  sendClassCancellation(
    recipient: string,
    notification: BookingNotification,
  ): Promise<void>;
  sendAdminBooking(
    recipient: string,
    notification: BookingNotification,
  ): Promise<void>;
  sendAdminCancellation(
    recipient: string,
    notification: BookingNotification,
  ): Promise<void>;
}
