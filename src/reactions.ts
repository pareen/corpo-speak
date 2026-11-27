export type AllowList = Set<string> | "all" | "none";

/** Unset or `*` means every channel the bot is in. `none` means nowhere. A list restricts. */
export function parseAllowList(raw: string | undefined): AllowList {
  const value = raw?.trim();
  if (!value || value === "*") return "all";
  if (value.toLowerCase() === "none") return "none";
  return new Set(value.split(",").map((item) => item.trim()).filter(Boolean));
}

export function listed(allow: AllowList, id: string): boolean {
  if (allow === "none") return false;
  if (allow === "all") return true;
  return allow.has(id);
}

export function slackReactionsAllowed(channelId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return listed(parseAllowList(env.SLACK_REACTION_CHANNELS), channelId);
}

export function telegramReactionsAllowed(chatId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return listed(parseAllowList(env.TELEGRAM_REACTION_CHATS), chatId);
}

export function channelMayReact(platform: string, channelId: string, channelEnabled: boolean, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!channelEnabled) return false;
  if (platform === "slack") return slackReactionsAllowed(channelId, env);
  if (platform === "telegram") return telegramReactionsAllowed(channelId, env);
  return true;
}
