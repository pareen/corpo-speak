export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  weekday: number;
}

const WEEKDAYS: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function zonedParts(now: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(now).map((part) => [part.type, part.value]));
  const weekday = WEEKDAYS[parts.weekday ?? ""];
  if (!weekday) throw new Error(`Could not read weekday in ${timeZone}.`);
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    weekday,
  };
}

export function isoWeekKey(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function weeklyDecision(
  now: Date,
  lastKey: string | null,
  options: { weekday: number; hour: number; timeZone: string },
): { due: boolean; weekKey: string } {
  try {
    const parts = zonedParts(now, options.timeZone);
    const weekKey = isoWeekKey(parts.year, parts.month, parts.day);
    const due = parts.weekday === options.weekday && parts.hour === options.hour && lastKey !== weekKey;
    return { due, weekKey };
  } catch {
    return { due: false, weekKey: "" };
  }
}
