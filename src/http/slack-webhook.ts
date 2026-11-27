import { createHmac, timingSafeEqual } from "node:crypto";
import { parseBotCommand } from "../commands.js";
import { analyzeText } from "../core/detect.js";
import { formatAnalysis, formatChatReport } from "../format.js";
import { seedReport } from "./report-data.js";

const TELEGRAM_REACTIONS = new Set(["👀", "🤔", "🤨", "🔥", "💯", "🤯", "👎"]);

function telegramEmoji(value: string): string {
  return TELEGRAM_REACTIONS.has(value) ? value : "👀";
}

export function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null, secret: string): boolean {
  if (!timestamp || !signature) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 60 * 5) return false;
  const digest = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex")}`;
  const left = Buffer.from(digest);
  const right = Buffer.from(signature);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function reactionChannels(env: NodeJS.ProcessEnv = process.env): Set<string> | "all" | "none" {
  const raw = env.SLACK_REACTION_CHANNELS?.trim();
  if (!raw) return "none";
  if (raw === "*") return "all";
  return new Set(raw.split(",").map((item) => item.trim()).filter(Boolean));
}

export function slackReactionsAllowed(channelId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const channels = reactionChannels(env);
  if (channels === "none") return false;
  if (channels === "all") return true;
  return channels.has(channelId);
}

export async function handleSlackEvent(body: unknown, env: NodeJS.ProcessEnv = process.env): Promise<{ status: number; json: unknown }> {
  const payload = body as {
    type?: string;
    challenge?: string;
    event?: { type?: string; subtype?: string; bot_id?: string; text?: string; user?: string; channel?: string; ts?: string };
  };
  if (payload.type === "url_verification") {
    return { status: 200, json: { challenge: payload.challenge ?? "" } };
  }
  const event = payload.event;
  if (payload.type !== "event_callback" || !event || event.type !== "message") {
    return { status: 200, json: { ok: true } };
  }
  if (event.subtype || event.bot_id || !event.text?.trim() || !event.user || !event.channel || !event.ts) {
    return { status: 200, json: { ok: true, ignored: true } };
  }
  const analysis = await analyzeText(event.text, { useLlm: false });
  let reacted = false;
  if (analysis.flagged && slackReactionsAllowed(event.channel, env) && env.SLACK_BOT_TOKEN) {
    reacted = await addSlackReaction(env.SLACK_BOT_TOKEN, event.channel, event.ts, (env.SLACK_REACTION ?? "dart").replace(/:/g, ""));
  }
  return { status: 200, json: { ok: true, score: analysis.score, flagged: analysis.flagged, reacted } };
}

export async function handleSlackCommand(params: URLSearchParams, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const text = params.get("text") ?? "";
  const channelId = params.get("channel_id") ?? "";
  const channelName = params.get("channel_name") ? `#${params.get("channel_name")}` : channelId;
  const command = parseBotCommand(text);
  if (command.kind === "help") {
    return [
      "Corpo Speak on Vercel",
      "check <text>     score a sentence",
      "report [period]  demo leaderboard (live messages are not stored here)",
      "Reactions fire only for channel IDs listed in SLACK_REACTION_CHANNELS.",
      "Opt-in that survives a restart needs the long-running `corpo slack` process.",
    ].join("\n");
  }
  if (command.kind === "check") {
    if (!command.text.trim()) return "Usage: /corpo check <text>";
    const analysis = await analyzeText(command.text, { useLlm: false });
    return formatAnalysis(analysis);
  }
  if (command.kind === "report") {
    const { report } = await seedReport({
      platform: "slack",
      channel: command.allChannels ? undefined : command.channel,
      from: command.range.from,
      to: command.range.to,
    });
    report.filterLabel = `demo corpus · ${command.range.label}`;
    return `${formatChatReport(report)}\n\nLive channel traffic is not stored on this deployment.`;
  }
  if (command.kind === "enable" || command.kind === "disable" || command.kind === "threshold") {
    const allowed = slackReactionsAllowed(channelId, env);
    return `This deployment has no database, so /corpo ${command.kind} is not saved. Channel ${channelName} is ${allowed ? "listed" : "not listed"} in SLACK_REACTION_CHANNELS. Set that variable (channel IDs, or *) and redeploy. The Socket Mode bot on a long-running host stores the opt-in instead.`;
  }
  if (command.kind === "optout" || command.kind === "optin") {
    return "Slack has no personal opt-out. Reactions are on or off for the channel via /corpo enable, or via SLACK_REACTION_CHANNELS on this deployment.";
  }
  if (command.kind === "card") {
    return "A culture card needs the messages stored on your own bot. This demo stores nothing. Run /corpo card on the self-hosted bot, then click Publish to board.";
  }
  return "Usage: /corpo check <text>, /corpo report, or /corpo card";
}

async function addSlackReaction(token: string, channel: string, timestamp: string, name: string): Promise<boolean> {
  const response = await fetch("https://slack.com/api/reactions.add", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ channel, timestamp, name }),
  });
  const payload = (await response.json()) as { ok?: boolean; error?: string };
  return Boolean(payload.ok) || payload.error === "already_reacted";
}

export function telegramChats(env: NodeJS.ProcessEnv = process.env): Set<string> | "all" | "none" {
  const raw = env.TELEGRAM_REACTION_CHATS?.trim();
  if (!raw) return "none";
  if (raw === "*") return "all";
  return new Set(raw.split(",").map((item) => item.trim()).filter(Boolean));
}

export function telegramReactionsAllowed(chatId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const chats = telegramChats(env);
  if (chats === "none") return false;
  if (chats === "all") return true;
  return chats.has(chatId);
}

export async function handleTelegramUpdate(update: unknown, env: NodeJS.ProcessEnv = process.env): Promise<{ status: number; text: string }> {
  const message = (update as { message?: TelegramMessage }).message;
  if (!message?.text || message.from?.is_bot) return { status: 200, text: "" };
  const chatId = String(message.chat.id);
  const text = message.text.trim();
  if (text.startsWith("/")) {
    const reply = await telegramCommand(text, chatId, env);
    if (env.TELEGRAM_BOT_TOKEN && reply) await sendTelegram(env.TELEGRAM_BOT_TOKEN, chatId, reply);
    return { status: 200, text: reply };
  }
  const analysis = await analyzeText(text, { useLlm: false });
  if (analysis.flagged && telegramReactionsAllowed(chatId, env) && env.TELEGRAM_BOT_TOKEN) {
    const emoji = telegramEmoji(env.TELEGRAM_REACTION ?? "👀");
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setMessageReaction`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: message.chat.id,
        message_id: message.message_id,
        reaction: [{ type: "emoji", emoji }],
      }),
    });
  }
  return { status: 200, text: "" };
}

interface TelegramMessage {
  message_id: number;
  text?: string;
  from?: { is_bot?: boolean; first_name?: string };
  chat: { id: number; title?: string; type?: string };
}

async function telegramCommand(text: string, chatId: string, env: NodeJS.ProcessEnv): Promise<string> {
  const command = parseBotCommand(text.replace(/^\/(\w+)(?:@\w+)?/, "$1"));
  if (command.kind === "check") {
    if (!command.text.trim()) return "Usage: /check <text>";
    return formatAnalysis(await analyzeText(command.text, { useLlm: false }));
  }
  if (command.kind === "report") {
    const { report } = await seedReport({ platform: "telegram", from: command.range.from, to: command.range.to });
    report.filterLabel = `demo corpus · ${command.range.label}`;
    return `${formatChatReport(report)}\n\nLive group traffic is not stored on this deployment.`;
  }
  if (command.kind === "enable" || command.kind === "disable") {
    const on = telegramReactionsAllowed(chatId, env);
    return `Reactions for this chat are ${on ? "on" : "off"} via TELEGRAM_REACTION_CHATS. This deployment does not save /enable. List the chat id there, or run \`corpo telegram\` on a long-running host.`;
  }
  if (command.kind === "optout" || command.kind === "optin") {
    return "Opt-out is stored by the long-running Telegram bot. This webhook only scores commands and reacts in chats listed in TELEGRAM_REACTION_CHATS.";
  }
  if (command.kind === "card") {
    return "A culture card needs the messages stored on your own bot. This webhook stores nothing. Run /card there, then tap Publish to board.";
  }
  return "Commands: /check <text>, /report, /card. Reactions need TELEGRAM_REACTION_CHATS.";
}

async function sendTelegram(token: string, chatId: string, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
  });
}
