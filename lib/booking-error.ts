import { ru } from "@/messages/ru";

type BookingErrorCode = "invalidName" | "invalidEmail" | "unavailable" | "cancelled" | "notConfigured";

export class BookingError extends Error {
  constructor(readonly code: BookingErrorCode) {
    super(ru.booking.errors[code]);
  }
}
