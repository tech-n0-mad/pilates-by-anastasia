export const WARSAW_TIMEZONE = "Europe/Warsaw";
export const BOOKING_CUTOFF_MINUTES = 60;
export type ClassType = "beginner" | "experienced";

export type ScheduleSlot = {
  date: string;
  day: "ВТ" | "СБ";
  time: "19:00" | "09:00";
  classType: ClassType;
  level: string;
  title: string;
};

export function getSessionId(classDate: string, classType: ClassType): string {
  return `${classDate}_${classType}`;
}

export const CLASS_SCHEDULE: Record<ClassType, Omit<ScheduleSlot, "date"> & { weekday: number; teachingLanguage: "en" | "ru" }> = {
  beginner: {
    weekday: 2,
    teachingLanguage: "en",
    day: "ВТ",
    time: "19:00",
    classType: "beginner",
    level: "Для всех уровней",
    title: "Здоровая спина",
  },
  experienced: {
    weekday: 6,
    teachingLanguage: "ru",
    day: "СБ",
    time: "09:00",
    classType: "experienced",
    level: "Для всех уровней",
    title: "Все тело",
  },
};

function warsawDateParts(now: Date): [number, number, number, string] {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WARSAW_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return [Number(values.year), Number(values.month), Number(values.day), `${values.hour}:${values.minute}`];
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getWarsawDateTime(now: Date): [date: string, time: string] {
  const [year, month, day, time] = warsawDateParts(now);
  return [isoDate(new Date(Date.UTC(year, month - 1, day))), time];
}

function timeInMinutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

export function buildUpcomingSlots(now = new Date(), days = 30): ScheduleSlot[] {
  const [year, month, day, time] = warsawDateParts(now);
  const start = new Date(Date.UTC(year, month - 1, day));
  const result: ScheduleSlot[] = [];

  for (let offset = 0; offset <= days; offset += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + offset);
    const weekday = date.getUTCDay();
    const config = Object.values(CLASS_SCHEDULE).find((item) => item.weekday === weekday);
    const bookingIsOpen =
      config &&
      (offset > 0 ||
        timeInMinutes(time) < timeInMinutes(config.time) - BOOKING_CUTOFF_MINUTES);
    if (config && bookingIsOpen) {
      result.push({
        date: isoDate(date),
        day: config.day,
        time: config.time,
        classType: config.classType,
        level: config.level,
        title: config.title,
      });
    }
  }

  return result;
}

export function getValidSlot(date: string, classType: ClassType, now = new Date()): ScheduleSlot | null {
  return (
    buildUpcomingSlots(now).find(
      (slot) => slot.date === date && slot.classType === classType,
    ) ?? null
  );
}

export function getClassTitle(classType: ClassType): string {
  return CLASS_SCHEDULE[classType].title;
}

export function formatClassDate(date: string, locale = "ru-RU"): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatTelegramDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${Number(day)}.${month}.${year}`;
}
