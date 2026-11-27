import { parseBotCommand, parsePeriod } from "./commands.js";
import { analyzeText } from "./core/detect.js";
import { formatAnalysis, formatChatReport, helpText } from "./format.js";
import { buildReport } from "./reports/build.js";
import type { AnyStore } from "./storage/open.js";
import { loadConfig } from "./config.js";
import { buildCultureCard, readLogo } from "./card/render.js";
import { loadOrCreateListingKey } from "./card/sign.js";
import { listingFromCard, postListing } from "./board/client.js";
import { CorpoError } from "./util.js";

export interface BotReply {
  text: string;
  images?: Array<{ filename: string; png: Buffer }>;
  publishToken?: string;
  xIntent?: string;
}

export interface BotCommandInput {
  platform: "slack" | "telegram";
  channelId: string;
  channelName: string;
  userId: string;
  userName: string;
  isDirect: boolean;
  isAdmin: boolean;
  text: string;
  now?: number;
}

function say(text: string, extra: Omit<BotReply, "text"> = {}): BotReply {
  return { text, ...extra };
}

export async function runBotCommand(input: BotCommandInput, store: AnyStore): Promise<BotReply> {
  const now = input.now ?? Date.now();
  const command = parseBotCommand(input.text, now);
  switch (command.kind) {
    case "help":
      return say(helpText(input.platform));
    case "unknown":
      return say(`I don't know that command.\n\n${helpText(input.platform)}`);
    case "check": {
      if (!command.text.trim()) return say("Usage: check <text>");
      const analysis = await analyzeText(command.text);
      return say(formatAnalysis(analysis));
    }
    case "report": {
      const channel = command.allChannels ? undefined : (command.channel ?? input.channelId);
      const items = await Promise.resolve(store.listItems({
        platform: input.platform,
        channel,
        from: command.range.from,
        to: command.range.to,
      }));
      const report = buildReport(items, {
        threshold: loadConfig().threshold,
        filter: {
          platform: input.platform,
          channel,
          from: command.range.from,
          to: command.range.to,
        },
        generatedAt: new Date(now).toISOString(),
      });
      report.filterLabel = `${input.platform} · ${command.allChannels ? "all channels" : command.channel ? `#${command.channel.replace(/^#/, "")}` : input.channelName} · ${command.range.label}`;
      return say(formatChatReport(report));
    }
    case "card":
      return cardReply(store, command.range, command.token, now);
    case "enable":
    case "disable":
      return setReactions(input, store, command.kind === "enable");
    case "optout":
      if (input.platform === "slack") {
        return say("Slack has no personal opt-out. Reactions are on or off for the whole channel: /corpo enable or /corpo disable.");
      }
      await Promise.resolve(store.optOut(input.platform, input.userId, now));
      return say(`${input.userName} is opted out. I deleted your stored messages and I won't score or react to new ones. optin to resume.`);
    case "optin":
      if (input.platform === "slack") {
        return say("Slack has no personal opt-out. Use /corpo enable or /corpo disable for the channel.");
      }
      await Promise.resolve(store.optIn(input.platform, input.userId));
      return say(`${input.userName} is opted back in. New messages will be scored.`);
    case "threshold": {
      if (input.isDirect) return say("Set the threshold in a channel or group.");
      if (input.platform === "telegram" && !input.isAdmin) return say("Only a group admin can change the threshold.");
      await Promise.resolve(store.setChannelThreshold(input.platform, input.channelId, command.value));
      return say(command.value === null
        ? "This channel uses the server threshold again."
        : `This channel flags messages at ${command.value} and above.`);
    }
  }
}

export async function publishBotCard(store: AnyStore, token: string, now = Date.now()): Promise<string> {
  const range = parsePeriod(token, now);
  if (!range) return "Unknown period. Use 7d, 30d, 90d, or ever.";
  const config = loadConfig();
  const items = await Promise.resolve(store.listItems({ from: range.from, to: range.to }));
  try {
    const logo = config.orgLogo ? await readLogo(config.orgLogo).catch(() => undefined) : undefined;
    const card = await buildCultureCard(items, range, {
      orgName: config.orgName,
      website: config.orgWebsite,
      sector: config.orgSector,
      hiring: config.hiring,
      careersUrl: config.careersUrl,
      publicUrl: config.publicUrl,
      logoBytes: logo?.bytes,
      logoMime: logo?.mime,
    }, now);
    const keys = loadOrCreateListingKey(config.listingKeyPath);
    const listing = listingFromCard(card, keys.publicKey, keys.privateKey);
    return await postListing(config.boardUrl, listing, card.pngs.x);
  } catch (error) {
    return error instanceof CorpoError ? error.message : error instanceof Error ? error.message : String(error);
  }
}

async function cardReply(store: AnyStore, range: { from?: number; to?: number; label: string }, token: string, now: number): Promise<BotReply> {
  const config = loadConfig();
  const items = await Promise.resolve(store.listItems({ from: range.from, to: range.to }));
  try {
    const logo = config.orgLogo ? await readLogo(config.orgLogo).catch(() => undefined) : undefined;
    const card = await buildCultureCard(items, range, {
      orgName: config.orgName,
      website: config.orgWebsite,
      sector: config.orgSector,
      hiring: config.hiring,
      careersUrl: config.careersUrl,
      publicUrl: config.publicUrl,
      logoBytes: logo?.bytes,
      logoMime: logo?.mime,
    }, now);
    const lines = [card.caption, "", `X: ${card.xIntent}`];
    lines.push(card.linkedInIntent ? `LinkedIn: ${card.linkedInIntent}` : "LinkedIn needs CORPO_PUBLIC_URL, a page you host.");
    lines.push("Publish to board sends this aggregate only. Message text stays here.");
    return say(lines.join("\n"), {
      images: [
        { filename: "culture-card-x.png", png: card.pngs.x },
        { filename: "culture-card-linkedin.png", png: card.pngs.linkedin },
      ],
      publishToken: token,
      xIntent: card.xIntent,
    });
  } catch (error) {
    return say(error instanceof Error ? error.message : String(error));
  }
}

async function setReactions(input: BotCommandInput, store: AnyStore, enabled: boolean): Promise<BotReply> {
  if (input.isDirect) return say("Reactions are for channels and groups. Invite the bot there, then enable them.");
  if (input.platform === "telegram" && !input.isAdmin) {
    return say(enabled
      ? "Only a group admin can turn reactions on. They stay off until then."
      : "Only a group admin can turn reactions off.");
  }
  await Promise.resolve(store.setReactions(input.platform, input.channelId, enabled));
  return say(enabled
    ? `Reactions are on in ${input.channelName}. Flagged messages get :dart: on Slack or 👀 on Telegram. On Slack that applies to the whole channel.`
    : `Reactions are off in ${input.channelName}. Messages are still scored for reports.`);
}
