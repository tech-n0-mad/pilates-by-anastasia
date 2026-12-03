import { AdminDiagnosticError, adminDiagnostic } from "@/lib/admin-diagnostic";
import type { RuntimeEnv } from "@/lib/runtime-env";
import { getGoogleAccessToken } from "@/lib/google-oauth";
import { renderEmail } from "./templates";
import type { BookingNotification, EmailMessage, NotificationProvider } from "./types";

function requireValue(value: string | undefined, name: string): string {
  if (!value) throw new AdminDiagnosticError(adminDiagnostic("missingSetting", [name]));
  return value;
}

function encodeBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function encodeHeader(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function mimeMessage(fromName: string, fromEmail: string, message: EmailMessage): string {
  const boundary = `pilates_${crypto.randomUUID()}`;
  return [
    `From: ${encodeHeader(fromName)} <${fromEmail}>`,
    `To: ${message.to}`,
    `Reply-To: ${fromEmail}`,
    `Subject: ${encodeHeader(message.subject)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    message.text,
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    message.html,
    `--${boundary}--`,
  ].join("\r\n");
}

export class GmailNotificationProvider implements NotificationProvider {
  constructor(private readonly env: RuntimeEnv) {}

  private async send(message: EmailMessage): Promise<void> {
    const fromEmail = requireValue(this.env.NOTIFICATION_FROM_EMAIL, "NOTIFICATION_FROM_EMAIL");
    const token = await getGoogleAccessToken(this.env);
    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: encodeBase64Url(
            mimeMessage(
              this.env.NOTIFICATION_FROM_NAME ?? "Pilates by Anastasia",
              fromEmail,
              message,
            ),
          ),
        }),
      },
    );
    if (!response.ok) {
      const error = await response.text();
      throw new AdminDiagnosticError(adminDiagnostic("gmailDeliveryFailed", [response.status], error));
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
