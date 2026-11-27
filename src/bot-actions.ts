import { parseBotCommand } from "./commands.js";
import { analyzeText } from "./core/detect.js";
import { formatAnalysis, formatChatReport, helpText } from "./format.js";
import { buildReport } from "./reports/build.js";
import type { AnyStore } from "./storage/open.js";
import { loadConfig } from "./config.js";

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

export async function runBotCommand(input: BotCommandInput, store: AnyStore): Promise<string> {
  const now = input.now ?? Date.now();
  const command = parseBotCommand(input.text, now);
  switch (command.kind) {
    case "help":
      return helpText(input.platform);
    case "unknown":
      return `I don't know that command.\n\n${helpText(input.platform)}`;
    case "check": {
      if (!command.text.trim()) return "Usage: check <text>";
      const analysis = await analyzeText(command.text);
      return formatAnalysis(analysis);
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
      return formatChatReport(report);
    }
    case "enable":
    case "disable":
      return await setReactions(input, store, command.kind === "enable");
    case "optout":
      if (input.platform === "slack") {
        return "Slack has no personal opt-out. Reactions are on or off for the whole channel: /corpo enable or /corpo disable.";
      }
      await Promise.resolve(store.optOut(input.platform, input.userId, now));
      return `${input.userName} is opted out. I deleted your stored messages and I won't score or react to new ones. optin to resume.`;
    case "optin":
      if (input.platform === "slack") {
        return "Slack has no personal opt-out. Use /corpo enable or /corpo disable for the channel.";
      }
      await Promise.resolve(store.optIn(input.platform, input.userId));
      return `${input.userName} is opted back in. New messages will be scored.`;
    case "threshold": {
      if (input.isDirect) return "Set the threshold in a channel or group.";
      if (input.platform === "telegram" && !input.isAdmin) return "Only a group admin can change the threshold.";
      await Promise.resolve(store.setChannelThreshold(input.platform, input.channelId, command.value));
      return command.value === null
        ? "This channel uses the server threshold again."
        : `This channel flags messages at ${command.value} and above.`;
    }
  }
}

async function setReactions(input: BotCommandInput, store: AnyStore, enabled: boolean): Promise<string> {
  if (input.isDirect) return "Reactions are for channels and groups. Invite the bot there, then enable them.";
  if (input.platform === "telegram" && !input.isAdmin) {
    return enabled
      ? "Only a group admin can turn reactions on. They stay off until then."
      : "Only a group admin can turn reactions off.";
  }
  await Promise.resolve(store.setReactions(input.platform, input.channelId, enabled));
  return enabled
    ? `Reactions are on in ${input.channelName}. Flagged messages get :dart: on Slack or 👀 on Telegram. On Slack that applies to the whole channel.`
    : `Reactions are off in ${input.channelName}. Messages are still scored for reports.`;
}
