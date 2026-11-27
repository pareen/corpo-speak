export interface PeriodRange {
  from?: number;
  to?: number;
  label: string;
}

const PERIODS: Record<string, (now: number) => PeriodRange> = {
  "7d": (now) => relative(now, 7, "last 7 days"),
  week: (now) => relative(now, 7, "last 7 days"),
  "30d": (now) => relative(now, 30, "last 30 days"),
  month: (now) => relative(now, 30, "last 30 days"),
  "90d": (now) => relative(now, 90, "last 90 days"),
  quarter: (now) => relative(now, 90, "last 90 days"),
  all: () => ({ label: "all time" }),
  alltime: () => ({ label: "all time" }),
  ever: () => ({ label: "all time" }),
};

export function parsePeriod(token: string, now: number): PeriodRange | null {
  const key = token.trim().toLowerCase();
  const named = PERIODS[key];
  if (named) return named(now);
  const match = key.match(/^(\d+)([dw])$/);
  if (!match) return null;
  const count = Number(match[1]);
  const days = match[2] === "w" ? count * 7 : count;
  return relative(now, days, `last ${count}${match[2]}`);
}

function relative(now: number, days: number, label: string): PeriodRange {
  return { from: now - days * 24 * 60 * 60 * 1000, to: now, label };
}

export type BotCommand =
  | { kind: "help" }
  | { kind: "check"; text: string }
  | { kind: "report"; channel?: string; allChannels: boolean; range: PeriodRange }
  | { kind: "enable" }
  | { kind: "disable" }
  | { kind: "optout" }
  | { kind: "optin" }
  | { kind: "threshold"; value: number | null }
  | { kind: "card"; range: PeriodRange; token: string }
  | { kind: "publish"; token: string }
  | { kind: "unknown"; text: string };

export function parseBotCommand(text: string, now = Date.now(), defaultPeriod = "30d"): BotCommand {
  const trimmed = text.trim();
  if (!trimmed) return { kind: "help" };
  const [head, ...rest] = trimmed.split(/\s+/);
  const command = (head ?? "help").toLowerCase();
  const arg = rest.join(" ").trim();
  switch (command) {
    case "help":
      return { kind: "help" };
    case "check":
      return { kind: "check", text: arg };
    case "report":
      return { kind: "report", ...parseReportTokens(rest, now, defaultPeriod) };
    case "enable":
    case "on":
      return { kind: "enable" };
    case "disable":
    case "off":
      return { kind: "disable" };
    case "optout":
    case "opt-out":
      return { kind: "optout" };
    case "optin":
    case "opt-in":
      return { kind: "optin" };
    case "threshold": {
      if (!arg || arg.toLowerCase() === "default") return { kind: "threshold", value: null };
      const value = Number(arg);
      if (!Number.isFinite(value) || value < 0 || value > 100) return { kind: "unknown", text: trimmed };
      return { kind: "threshold", value };
    }
    case "card": {
      const requested = rest[0] ?? defaultPeriod;
      const parsed = parsePeriod(requested, now);
      const range = parsed ?? parsePeriod(defaultPeriod, now);
      if (!range) return { kind: "unknown", text: trimmed };
      return { kind: "card", range, token: parsed ? requested : defaultPeriod };
    }
    case "publish": {
      const token = rest[0] ?? defaultPeriod;
      if (!parsePeriod(token, now)) return { kind: "unknown", text: trimmed };
      return { kind: "publish", token };
    }
    default:
      return { kind: "check", text: trimmed };
  }
}

export function parseReportTokens(
  tokens: string[],
  now: number,
  defaultPeriod: string,
): { channel?: string; allChannels: boolean; range: PeriodRange } {
  const rangeDefault = parsePeriod(defaultPeriod, now) ?? {
    label: "last 30 days",
    from: now - 30 * 86400000,
    to: now,
  };
  let channel: string | undefined;
  let allChannels = false;
  let range = rangeDefault;
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === "all" || token === "*") {
      if (!allChannels && channel === undefined) {
        allChannels = true;
        continue;
      }
      range = { label: "all time" };
      continue;
    }
    const period = parsePeriod(token, now);
    if (period) {
      range = period;
      continue;
    }
    channel = token.replace(/^#/, "");
    allChannels = false;
  }
  return { channel, allChannels, range };
}
