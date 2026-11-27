import { Bot, InlineKeyboard, InputFile, type Context } from "grammy";
import { publishBotCard, runBotCommand } from "../bot-actions.js";
import { loadConfig } from "../config.js";
import { evaluateMessage } from "../pipeline.js";
import { openDatabase } from "../storage/open.js";
import { CorpoError, log } from "../util.js";

const ALLOWED_REACTIONS = new Set(["👀", "🤔", "🤨", "🔥", "💯", "🤯", "👎", "🤝"]);

export function resolveTelegramReaction(value: string): string {
  if (ALLOWED_REACTIONS.has(value)) return value;
  log(`TELEGRAM_REACTION ${JSON.stringify(value)} is not in Telegram's reaction set. 🎯 is dice-only. Using 👀.`);
  return "👀";
}

export function createTelegramBot(token?: string): Bot {
  const resolved = token ?? loadConfig().telegramToken;
  if (!resolved) {
    throw new CorpoError("Telegram needs TELEGRAM_BOT_TOKEN from @BotFather.");
  }
  const bot = new Bot(resolved);
  for (const name of ["check", "report", "card", "enable", "disable", "optout", "optin", "threshold", "help", "corpo", "start"]) {
    bot.command(name, async (ctx) => {
      const text = commandText(ctx, name);
      const reply = await runBotCommand(await commandInput(ctx, text), await openDatabase());
      if (reply.images) {
        for (const image of reply.images) {
          await ctx.replyWithPhoto(new InputFile(image.png, image.filename));
        }
      }
      const keyboard = reply.publishToken
        ? new InlineKeyboard().text("Publish to board", `cardpub:${reply.publishToken}`)
        : undefined;
      await ctx.reply(reply.text.slice(0, 4000), keyboard ? { reply_markup: keyboard } : undefined);
    });
  }
  bot.callbackQuery(/^cardpub:(.+)$/, async (ctx) => {
    const token = ctx.match[1] ?? "30d";
    await ctx.answerCallbackQuery({ text: "Publishing the aggregate…" });
    const text = await publishBotCard(await openDatabase(), token);
    await ctx.reply(text);
  });
  bot.on("message:text", async (ctx) => {
    const text = ctx.message.text;
    if (text.startsWith("/")) return;
    const from = ctx.from;
    if (!from || from.is_bot) return;
    const store = await openDatabase();
    const decision = await evaluateMessage(
      {
        platform: "telegram",
        channelId: String(ctx.chat.id),
        channelName: chatName(ctx),
        authorId: String(from.id),
        authorName: displayName(from),
        text,
        timestamp: ctx.message.date * 1000,
        sourceRef: `${ctx.chat.id}:${ctx.message.message_id}`,
      },
      store,
    );
    if (!decision.react) return;
    const emoji = resolveTelegramReaction(loadConfig().telegramReaction);
    try {
      await ctx.api.setMessageReaction(ctx.chat.id, ctx.message.message_id, [{ type: "emoji", emoji: emoji as "👀" }]);
    } catch (error) {
      log(`Telegram reaction failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  });
  bot.catch((error) => {
    log(`Telegram error: ${error.message}`);
  });
  return bot;
}

export async function startTelegram(): Promise<void> {
  const bot = createTelegramBot();
  await bot.start({
    onStart: (info) => {
      log(`Telegram bot @${info.username} is polling. In groups, turn privacy mode off or make the bot an admin so it can see every message.`);
    },
  });
}

function commandText(ctx: Context, name: string): string {
  const match = typeof ctx.match === "string" ? ctx.match.trim() : "";
  if (name === "corpo" || name === "start") return match || "help";
  return `${name} ${match}`.trim();
}

async function commandInput(ctx: Context, text: string) {
  const from = ctx.from;
  const isDirect = ctx.chat?.type === "private";
  return {
    platform: "telegram" as const,
    channelId: String(ctx.chat?.id ?? from?.id ?? "unknown"),
    channelName: ctx.chat ? chatName(ctx) : "private",
    userId: String(from?.id ?? "unknown"),
    userName: from ? displayName(from) : "someone",
    isDirect,
    isAdmin: isDirect ? true : await isGroupAdmin(ctx),
    text,
  };
}

async function isGroupAdmin(ctx: Context): Promise<boolean> {
  if (!ctx.chat || !ctx.from) return false;
  try {
    const member = await ctx.getChatMember(ctx.from.id);
    return member.status === "administrator" || member.status === "creator";
  } catch (error) {
    log(`Could not check Telegram admin status: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

function chatName(ctx: Context): string {
  const chat = ctx.chat;
  if (!chat) return "chat";
  if ("title" in chat && chat.title) return chat.title;
  return chat.type === "private" ? "private" : String(chat.id);
}

function displayName(from: { first_name: string; last_name?: string; username?: string }): string {
  const full = [from.first_name, from.last_name].filter(Boolean).join(" ").trim();
  return full || from.username || "someone";
}
