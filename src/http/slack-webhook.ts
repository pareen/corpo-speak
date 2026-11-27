import { createHmac, timingSafeEqual } from "node:crypto";
import { runBotCommand } from "../bot-actions.js";
import { databaseRequired } from "../copy.js";
import { evaluateMessage } from "../pipeline.js";
import { slackReactionsAllowed, telegramReactionsAllowed } from "../reactions.js";
import { slackUserIsAdmin } from "../slack/admin.js";
import { openWebhookStore, type AnyStore } from "../storage/open.js";
import { NullStore } from "../storage/null-store.js";
import { log } from "../util.js";

const TELEGRAM_REACTIONS = new Set(["👀", "🤔", "🤨", "🔥", "💯", "🤯", "👎", "🤝"]);

function telegramEmoji(value: string): string {
  return TELEGRAM_REACTIONS.has(value) ? value : "👀";
}

export { slackReactionsAllowed, telegramReactionsAllowed };

export function verifySlackSignature(rawBody: string, timestamp: string | null, signature: string | null, secret: string): boolean {
  if (!timestamp || !signature) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 60 * 5) return false;
  const digest = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${rawBody}`).digest("hex")}`;
  const left = Buffer.from(digest);
  const right = Buffer.from(signature);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function handleSlackEvent(
  body: unknown,
  env: NodeJS.ProcessEnv = process.env,
  options: { retry?: boolean; store?: AnyStore } = {},
): Promise<{ status: number; json: unknown }> {
  if (options.retry) return { status: 200, json: { ok: true, duplicate: true } };
  const payload = body as {
    type?: string;
    event_id?: string;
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
  const store = options.store ?? (await openWebhookStore(env));
  const seenIds = [payload.event_id, `slack:${event.channel}:${event.ts}`].filter((id): id is string => Boolean(id));
  if (!(await claimFresh(store, seenIds))) return { status: 200, json: { ok: true, duplicate: true } };
  const decision = await evaluateMessage(
    {
      platform: "slack",
      channelId: event.channel,
      channelName: event.channel,
      authorId: event.user,
      authorName: event.user,
      text: event.text,
      timestamp: slackTime(event.ts),
      sourceRef: `${event.channel}:${event.ts}`,
    },
    store,
    { env },
  );
  let reacted = false;
  if (decision.react && env.SLACK_BOT_TOKEN) {
    reacted = await addSlackReaction(env.SLACK_BOT_TOKEN, event.channel, event.ts, (env.SLACK_REACTION ?? "dart").replace(/:/g, ""));
  }
  return { status: 200, json: { ok: true, score: decision.analysis.score, flagged: decision.analysis.flagged, reacted, recorded: decision.recorded } };
}

export async function handleSlackCommand(params: URLSearchParams, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const payload = params.get("payload");
  if (payload) return handleSlackAction(payload, env);
  const text = params.get("text") ?? "";
  const channelId = params.get("channel_id") ?? "";
  const channelName = params.get("channel_name") ? `#${params.get("channel_name")}` : channelId;
  const userId = params.get("user_id") ?? "";
  const userName = params.get("user_name") ?? userId;
  const store = await openWebhookStore(env);
  const head = text.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const needsAdmin = head === "enable" || head === "disable" || head === "on" || head === "off" || head === "threshold";
  const isAdmin = needsAdmin && env.SLACK_BOT_TOKEN && userId ? await slackUserIsAdmin(env.SLACK_BOT_TOKEN, userId) : !needsAdmin;
  const reply = await runBotCommand(
    {
      platform: "slack",
      channelId,
      channelName,
      userId,
      userName,
      isDirect: channelId.startsWith("D"),
      isAdmin,
      text,
    },
    store,
  );
  if (reply.images?.length && env.SLACK_BOT_TOKEN && channelId) {
    await uploadSlackFiles(env.SLACK_BOT_TOKEN, channelId, reply.images).catch(() => undefined);
  }
  if (store instanceof NullStore && (head === "card" || head === "report" || head === "publish")) return reply.text || databaseRequired();
  return reply.text;
}

async function handleSlackAction(raw: string, env: NodeJS.ProcessEnv): Promise<string> {
  let body: { type?: string; actions?: Array<{ value?: string }>; user?: { id?: string } };
  try {
    body = JSON.parse(raw) as typeof body;
  } catch {
    return "That button payload was not JSON.";
  }
  if (body.type !== "block_actions") return "Ignored.";
  const token = body.actions?.[0]?.value ?? "30d";
  const store = await openWebhookStore(env);
  const userId = body.user?.id ?? "";
  const reply = await runBotCommand(
    {
      platform: "slack",
      channelId: "action",
      channelName: "action",
      userId,
      userName: userId,
      isDirect: false,
      isAdmin: true,
      text: `publish ${token}`,
    },
    store,
  );
  return reply.text;
}

async function addSlackReaction(token: string, channel: string, timestamp: string, name: string): Promise<boolean> {
  try {
    const response = await fetch("https://slack.com/api/reactions.add", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ channel, timestamp, name }),
    });
    const payload = (await response.json()) as { ok?: boolean; error?: string };
    if (payload.ok || payload.error === "already_reacted") return true;
    log(`Slack reaction failed: ${payload.error ?? `HTTP ${response.status}`}`);
    return false;
  } catch (error) {
    log(`Slack reaction failed: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

async function uploadSlackFiles(token: string, channel: string, images: Array<{ filename: string; png: Buffer }>): Promise<void> {
  const files: Array<{ id: string; title: string }> = [];
  for (const image of images) {
    const meta = new URLSearchParams({ filename: image.filename, length: String(image.png.length) });
    const ticket = await fetch("https://slack.com/api/files.getUploadURLExternal", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: meta,
    });
    const opened = (await ticket.json()) as { ok?: boolean; upload_url?: string; file_id?: string };
    if (!opened.ok || !opened.upload_url || !opened.file_id) continue;
    await fetch(opened.upload_url, { method: "POST", body: new Uint8Array(image.png) });
    files.push({ id: opened.file_id, title: image.filename });
  }
  if (files.length === 0) return;
  await fetch("https://slack.com/api/files.completeUploadExternal", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ files, channel_id: channel, initial_comment: "Culture card. Aggregate only." }),
  });
}

export async function handleTelegramUpdate(update: unknown, env: NodeJS.ProcessEnv = process.env): Promise<{ status: number; text: string }> {
  const message = (update as { message?: TelegramMessage; callback_query?: { data?: string; message?: TelegramMessage; from?: { id?: number } } }).message
    ?? (update as { callback_query?: { message?: TelegramMessage; data?: string; from?: { id?: number } } }).callback_query?.message;
  const callback = (update as { callback_query?: { data?: string; from?: { id?: number } } }).callback_query;
  if (!message) return { status: 200, text: "" };
  if (!callback && (!message.text || message.from?.is_bot)) return { status: 200, text: "" };
  const chatId = String(message.chat.id);
  const text = callback?.data?.startsWith("cardpub:") ? `publish ${callback.data.slice("cardpub:".length)}` : (message.text ?? "").trim();
  if (!text) return { status: 200, text: "" };
  if (text.startsWith("/") || callback) {
    const commandText = text.replace(/^\/(\w+)(?:@\w+)?/, "$1");
    const store = await openWebhookStore(env);
    const userId = String(callback?.from?.id ?? message.from?.id ?? "");
    const head = commandText.split(/\s+/)[0]?.toLowerCase() ?? "";
    const needsAdmin = head === "enable" || head === "disable" || head === "threshold";
    const isAdmin = needsAdmin ? await telegramIsAdmin(env.TELEGRAM_BOT_TOKEN, chatId, userId) : true;
    const reply = await runBotCommand(
      {
        platform: "telegram",
        channelId: chatId,
        channelName: message.chat.title ?? chatId,
        userId,
        userName: message.from?.first_name ?? userId,
        isDirect: message.chat.type === "private",
        isAdmin,
        text: commandText,
      },
      store,
    );
    if (env.TELEGRAM_BOT_TOKEN) {
      if (reply.images?.[0]) await sendTelegramPhoto(env.TELEGRAM_BOT_TOKEN, chatId, reply.images[0].png, reply.text);
      else if (reply.text) await sendTelegram(env.TELEGRAM_BOT_TOKEN, chatId, reply.text);
    }
    return { status: 200, text: reply.text };
  }
  const store = await openWebhookStore(env);
  const decision = await evaluateMessage(
    {
      platform: "telegram",
      channelId: chatId,
      channelName: message.chat.title ?? chatId,
      authorId: String(message.from?.id ?? ""),
      authorName: message.from?.first_name ?? "member",
      text,
      timestamp: (message.date ?? Math.floor(Date.now() / 1000)) * 1000,
      sourceRef: `${chatId}:${message.message_id}`,
    },
    store,
    { env },
  );
  if (decision.react && env.TELEGRAM_BOT_TOKEN) {
    const emoji = telegramEmoji(env.TELEGRAM_REACTION ?? "👀");
    await addTelegramReaction(env.TELEGRAM_BOT_TOKEN, message.chat.id, message.message_id, emoji);
  }
  return { status: 200, text: "" };
}

interface TelegramMessage {
  message_id: number;
  date?: number;
  text?: string;
  from?: { id?: number; is_bot?: boolean; first_name?: string };
  chat: { id: number; title?: string; type?: string };
}

async function telegramIsAdmin(token: string | undefined, chatId: string, userId: string): Promise<boolean> {
  if (!token || !userId) return false;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${encodeURIComponent(userId)}`);
    const payload = (await response.json()) as { result?: { status?: string } };
    const status = payload.result?.status;
    return status === "administrator" || status === "creator";
  } catch {
    return false;
  }
}

async function addTelegramReaction(token: string, chatId: number, messageId: number, emoji: string): Promise<void> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/setMessageReaction`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        reaction: [{ type: "emoji", emoji }],
      }),
    });
    const payload = (await response.json()) as { ok?: boolean; description?: string };
    if (payload.ok) return;
    log(`Telegram reaction failed: ${payload.description ?? `HTTP ${response.status}`}`);
  } catch (error) {
    log(`Telegram reaction failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function sendTelegram(token: string, chatId: string, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
  });
}

async function sendTelegramPhoto(token: string, chatId: string, png: Buffer, caption: string): Promise<void> {
  const form = new FormData();
  form.set("chat_id", chatId);
  form.set("caption", caption.slice(0, 1000));
  form.set("photo", new Blob([new Uint8Array(png)]), "culture-card.png");
  await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: "POST", body: form });
}

function slackTime(ts: string): number {
  const seconds = Number(ts);
  return Number.isFinite(seconds) ? Math.round(seconds * 1000) : Date.now();
}

async function claimFresh(store: AnyStore, ids: string[]): Promise<boolean> {
  if (ids.length === 0 || store instanceof NullStore) return true;
  let seenBefore = false;
  for (const id of ids) {
    const claimed = await Promise.resolve(store.claimEvent(id));
    if (!claimed.fresh) seenBefore = true;
  }
  return !seenBefore;
}
