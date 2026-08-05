export const WARSAW_TIMEZONE = "Europe/Warsaw";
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

const SLOT_CONFIG: Record<ClassType, Omit<ScheduleSlot, "date"> & { weekday: number }> = {
  beginner: {
    weekday: 2,
    day: "ВТ",
    time: "19:00",
    classType: "beginner",
    level: "Для всех уровней",
    title: "Здоровая спина",
  },
  experienced: {
    weekday: 6,
    day: "СБ",
    time: "09:00",
    classType: "experienced",
    level: "Для всех уровней",
    title: "Все тело",
  },
};

function warsawDateParts(now: Date): [number, number, number] {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WARSAW_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return [Number(values.year), Number(values.month), Number(values.day)];
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function buildUpcomingSlots(now = new Date(), days = 30): ScheduleSlot[] {
  const [year, month, day] = warsawDateParts(now);
  const start = new Date(Date.UTC(year, month - 1, day));
  const result: ScheduleSlot[] = [];

  for (let offset = 0; offset <= days; offset += 1) {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + offset);
    const weekday = date.getUTCDay();
    const config = Object.values(SLOT_CONFIG).find((item) => item.weekday === weekday);
    if (config) {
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
  return SLOT_CONFIG[classType].title;
}

export function formatClassDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", {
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
