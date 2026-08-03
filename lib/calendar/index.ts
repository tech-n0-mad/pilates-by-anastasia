import type { RuntimeEnv } from "@/lib/runtime-env";
import { GoogleCalendarProvider } from "./google";
import type { CalendarProvider } from "./types";

export function createCalendarProvider(env: RuntimeEnv): CalendarProvider {
  return new GoogleCalendarProvider(env);
}

export type { CalendarEvent, CalendarProvider } from "./types";
export { CalendarProviderError } from "./types";
