import { AdminDiagnosticError } from "@/lib/admin-diagnostic";
import type { ScheduleSlot } from "@/lib/schedule";

export type CalendarEvent = {
  id: string;
  htmlLink?: string;
  meetUrl?: string;
  conferencePending: boolean;
  cancelled: boolean;
};

export interface CalendarProvider {
  createEvent(sessionId: string, slot: ScheduleSlot): Promise<CalendarEvent>;
  updateEvent(eventId: string, sessionId: string, slot: ScheduleSlot): Promise<CalendarEvent>;
  getEvent(eventId: string): Promise<CalendarEvent>;
  deleteEvent(eventId: string): Promise<void>;
}

export class CalendarProviderError extends AdminDiagnosticError {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "CalendarProviderError";
  }
}
