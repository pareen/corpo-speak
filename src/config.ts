import path from "node:path";
import { CorpoError } from "./util.js";

export type StorageMode = "auto" | "sqlite" | "postgres" | "none";
export type RetentionMode = "full" | "scores" | "none";

export interface AppConfig {
  storage: StorageMode;
  dbPath?: string;
  databaseUrl?: string;
  retention: RetentionMode;
  retentionDays: number;
  threshold: number;
  llmApiKey?: string;
  llmBaseUrl: string;
  llmModel: string;
  llmPrefilter: boolean;
  slackBotToken?: string;
  slackAppToken?: string;
  slackReaction: string;
  slackWeeklyChannel?: string;
  slackWeeklyWeekday: number;
  slackWeeklyHour: number;
  slackTimeZone: string;
  telegramToken?: string;
  telegramReaction: string;
  googleCredentials?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  googleRefreshToken?: string;
  mcpPort: number;
}

function blank(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function integerIn(name: string, value: string | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new CorpoError(`${name} must be an integer from ${min} to ${max}.`);
  }
  return parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const threshold = Number(blank(env.CORPO_THRESHOLD) ?? "40");
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
    throw new CorpoError("CORPO_THRESHOLD must be a number from 0 to 100.");
  }
  const storage = readStorage(env.CORPO_STORAGE);
  const retention = readRetention(env.CORPO_RETENTION);
  const dbPath = blank(env.CORPO_DB_PATH);
  const databaseUrl = blank(env.CORPO_DATABASE_URL) ?? blank(env.DATABASE_URL);
  return {
    storage,
    dbPath: dbPath ? path.resolve(dbPath) : undefined,
    databaseUrl,
    retention,
    retentionDays: integerIn("CORPO_RETENTION_DAYS", env.CORPO_RETENTION_DAYS, 90, 0, 3650),
    threshold,
    llmApiKey: blank(env.CORPO_LLM_API_KEY),
    llmBaseUrl: (blank(env.CORPO_LLM_BASE_URL) ?? "https://api.openai.com/v1").replace(/\/$/, ""),
    llmModel: blank(env.CORPO_LLM_MODEL) ?? "gpt-4o-mini",
    llmPrefilter: blank(env.CORPO_LLM_PREFILTER) !== "false",
    slackBotToken: blank(env.SLACK_BOT_TOKEN),
    slackAppToken: blank(env.SLACK_APP_TOKEN),
    slackReaction: (blank(env.SLACK_REACTION) ?? "dart").replace(/:/g, ""),
    slackWeeklyChannel: blank(env.SLACK_WEEKLY_CHANNEL),
    slackWeeklyWeekday: integerIn("SLACK_WEEKLY_WEEKDAY", env.SLACK_WEEKLY_WEEKDAY, 1, 1, 7),
    slackWeeklyHour: integerIn("SLACK_WEEKLY_HOUR", env.SLACK_WEEKLY_HOUR, 9, 0, 23),
    slackTimeZone: blank(env.SLACK_TIMEZONE) ?? "America/New_York",
    telegramToken: blank(env.TELEGRAM_BOT_TOKEN),
    telegramReaction: blank(env.TELEGRAM_REACTION) ?? "👀",
    googleCredentials: blank(env.GOOGLE_APPLICATION_CREDENTIALS),
    googleClientId: blank(env.GOOGLE_CLIENT_ID),
    googleClientSecret: blank(env.GOOGLE_CLIENT_SECRET),
    googleRefreshToken: blank(env.GOOGLE_REFRESH_TOKEN),
    mcpPort: integerIn("CORPO_MCP_PORT", env.CORPO_MCP_PORT, 8787, 1, 65535),
  };
}

function readStorage(value: string | undefined): StorageMode {
  const raw = blank(value) ?? "auto";
  if (raw === "auto" || raw === "sqlite" || raw === "postgres" || raw === "none") return raw;
  throw new CorpoError("CORPO_STORAGE must be auto, sqlite, postgres, or none.");
}

function readRetention(value: string | undefined): RetentionMode {
  const raw = blank(value) ?? "full";
  if (raw === "full" || raw === "scores" || raw === "none") return raw;
  throw new CorpoError("CORPO_RETENTION must be full, scores, or none.");
}
