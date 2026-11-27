import { App } from "@slack/bolt";
import type { WebClient } from "@slack/web-api";
import { publishBotCard, runBotCommand } from "../bot-actions.js";
import { loadConfig } from "../config.js";
import { evaluateMessage } from "../pipeline.js";
import { buildReport } from "../reports/build.js";
import { formatChatReport } from "../format.js";
import { weeklyDecision } from "../schedule.js";
import { openDatabase } from "../storage/open.js";
import { slackUserIsAdmin } from "./admin.js";
import { CorpoError, log } from "../util.js";

const userNames = new Map<string, string>();
const channelNames = new Map<string, string>();

export function createSlackApp(tokens?: { botToken?: string; appToken?: string }): App {
  const config = loadConfig();
  const token = tokens?.botToken ?? config.slackBotToken;
  const appToken = tokens?.appToken ?? config.slackAppToken;
  if (!token || !appToken) {
    throw new CorpoError(
      "Slack Socket Mode needs SLACK_BOT_TOKEN (xoxb-…) and SLACK_APP_TOKEN (xapp-… with connections:write). Create the app from slack/manifest.socket.yml and install it. Webhooks use slack/manifest.webhook.yml.",
    );
  }
  const app = new App({ token, appToken, socketMode: true });
  app.command("/corpo", async ({ command, ack, respond, client }) => {
    await ack();
    const store = await openDatabase();
    const reply = await runBotCommand(
      {
        platform: "slack",
        channelId: command.channel_id,
        channelName: command.channel_name ? `#${command.channel_name}` : command.channel_id,
        userId: command.user_id,
        userName: command.user_name,
        isDirect: command.channel_id.startsWith("D") || command.channel_name === "directmessage",
        isAdmin: await slackUserIsAdmin(token, command.user_id),
        text: command.text ?? "",
      },
      store,
    );
    if (reply.images?.length) {
      try {
        await client.files.uploadV2({
          channel_id: command.channel_id,
          file_uploads: reply.images.map((image) => ({ file: image.png, filename: image.filename })),
          initial_comment: "Culture card. Aggregate only.",
        });
      } catch (error) {
        log(`Slack card upload failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await respond({
      response_type: "ephemeral",
      text: reply.text,
      blocks: reply.publishToken
        ? [
            { type: "section", text: { type: "mrkdwn", text: reply.text.slice(0, 2900) } },
            {
              type: "actions",
              elements: [
                {
                  type: "button",
                  action_id: "publish_card",
                  value: reply.publishToken,
                  text: { type: "plain_text", text: "Publish to board" },
                },
                ...(reply.xIntent
                  ? [{ type: "button" as const, url: reply.xIntent, text: { type: "plain_text" as const, text: "Post on X" } }]
                  : []),
              ],
            },
          ]
        : undefined,
    });
  });
  app.action("publish_card", async ({ ack, body, respond }) => {
    await ack();
    const value = "actions" in body ? body.actions?.[0] : undefined;
    const token = value && "value" in value ? value.value ?? "30d" : "30d";
    const text = await publishBotCard(await openDatabase(), token);
    await respond({ response_type: "ephemeral", text });
  });
  app.message(async ({ message, client }) => {
    const incoming = readMessage(message);
    if (!incoming) return;
    const store = await openDatabase();
    const authorName = await lookupUser(client, incoming.user);
    const channelName = await lookupChannel(client, incoming.channel);
    const decision = await evaluateMessage(
      {
        platform: "slack",
        channelId: incoming.channel,
        channelName,
        authorId: incoming.user,
        authorName,
        text: incoming.text,
        timestamp: slackTime(incoming.ts),
        sourceRef: `${incoming.channel}:${incoming.ts}`,
      },
      store,
    );
    if (!decision.react) return;
    try {
      await client.reactions.add({
        channel: incoming.channel,
        timestamp: incoming.ts,
        name: loadConfig().slackReaction,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      if (!detail.includes("already_reacted")) log(`Slack reaction failed: ${detail}`);
    }
  });
  app.error(async (error) => {
    log(`Slack error: ${error.message}`);
  });
  return app;
}

export async function startSlack(): Promise<void> {
  const app = createSlackApp();
  await app.start();
  log("Slack bot connected with Socket Mode.");
  const timer = setInterval(() => {
    void postWeekly(app.client).catch((error: unknown) => {
      log(`Weekly Slack report failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }, 60_000);
  timer.unref();
  await postWeekly(app.client);
}

async function postWeekly(client: WebClient): Promise<void> {
  const config = loadConfig();
  if (!config.slackWeeklyChannel) return;
  const store = await openDatabase();
  const decision = weeklyDecision(new Date(), await Promise.resolve(store.getMeta("slack_weekly_last")), {
    weekday: config.slackWeeklyWeekday,
    hour: config.slackWeeklyHour,
    timeZone: config.slackTimeZone,
  });
  if (!decision.due || !decision.weekKey) return;
  const now = Date.now();
  const items = await Promise.resolve(store.listItems({ platform: "slack", from: now - 7 * 24 * 60 * 60 * 1000, to: now }));
  const report = buildReport(items, {
    threshold: config.threshold,
    filter: { platform: "slack", from: now - 7 * 24 * 60 * 60 * 1000, to: now },
  });
  report.filterLabel = "slack · last 7 days";
  await client.chat.postMessage({
    channel: config.slackWeeklyChannel,
    text: formatChatReport(report),
  });
  await Promise.resolve(store.setMeta("slack_weekly_last", decision.weekKey));
  log(`Posted the weekly Slack report (${decision.weekKey}).`);
}

interface SlackMessageBits {
  text: string;
  user: string;
  channel: string;
  ts: string;
}

function readMessage(message: unknown): SlackMessageBits | null {
  if (!message || typeof message !== "object") return null;
  const value = message as Record<string, unknown>;
  if (typeof value.subtype === "string" || typeof value.bot_id === "string") return null;
  if (typeof value.text !== "string" || !value.text.trim()) return null;
  if (typeof value.user !== "string" || typeof value.channel !== "string" || typeof value.ts !== "string") return null;
  return { text: value.text, user: value.user, channel: value.channel, ts: value.ts };
}

async function lookupUser(client: WebClient, userId: string): Promise<string> {
  const cached = userNames.get(userId);
  if (cached) return cached;
  try {
    const info = await client.users.info({ user: userId });
    const name = info.user?.profile?.real_name || info.user?.real_name || info.user?.name || userId;
    userNames.set(userId, name);
    return name;
  } catch {
    return userId;
  }
}

async function lookupChannel(client: WebClient, channelId: string): Promise<string> {
  const cached = channelNames.get(channelId);
  if (cached) return cached;
  try {
    const info = await client.conversations.info({ channel: channelId });
    const name = info.channel?.name ? `#${info.channel.name}` : channelId;
    channelNames.set(channelId, name);
    return name;
  } catch {
    return channelId;
  }
}

function slackTime(ts: string): number {
  const seconds = Number(ts);
  return Number.isFinite(seconds) ? Math.round(seconds * 1000) : Date.now();
}
