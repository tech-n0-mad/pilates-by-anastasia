import { AdminDiagnosticError, adminDiagnostic } from "@/lib/admin-diagnostic";
import type { RuntimeEnv } from "@/lib/runtime-env";
import { renderEmail } from "./templates";
import type { BookingNotification, EmailMessage, NotificationProvider } from "./types";

export class ResendNotificationProvider implements NotificationProvider {
  constructor(private readonly env: RuntimeEnv) {}

  private async send(message: EmailMessage): Promise<void> {
    if (!this.env.RESEND_API_KEY) throw new AdminDiagnosticError(adminDiagnostic("missingSetting", ["RESEND_API_KEY"]));
    if (!this.env.NOTIFICATION_FROM_EMAIL) {
      throw new AdminDiagnosticError(adminDiagnostic("missingSetting", ["NOTIFICATION_FROM_EMAIL"]));
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${this.env.NOTIFICATION_FROM_NAME ?? "Pilates by Anastasia"} <${this.env.NOTIFICATION_FROM_EMAIL}>`,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!response.ok) {
      throw new AdminDiagnosticError(adminDiagnostic("resendDeliveryFailed", [response.status], await response.text()));
    }
  }

  sendBookingConfirmation(recipient: string, data: BookingNotification) {
    return this.send({ ...renderEmail("booking_confirmation", data), to: recipient });
  }

  sendReminder(recipient: string, data: BookingNotification) {
    return this.send({ ...renderEmail("booking_reminder", data), to: recipient });
  }

  sendCancellation(recipient: string, data: BookingNotification) {
    return this.send({ ...renderEmail("booking_cancellation", data), to: recipient });
  }

  sendClassCancellation(recipient: string, data: BookingNotification) {
    return this.send({ ...renderEmail("class_cancellation", data), to: recipient });
  }

  sendAdminBooking(recipient: string, data: BookingNotification) {
    return this.send({ ...renderEmail("admin_booking", data), to: recipient });
  }

  sendAdminCancellation(recipient: string, data: BookingNotification) {
    return this.send({ ...renderEmail("admin_cancellation", data), to: recipient });
  }
}
