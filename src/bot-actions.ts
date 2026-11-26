import { parseBotCommand } from "./commands.js";
import { analyzeText } from "./core/detect.js";
import { formatAnalysis, formatChatReport, HELP } from "./format.js";
import { buildReport } from "./reports/build.js";
import type { Store } from "./storage/db.js";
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

export async function runBotCommand(input: BotCommandInput, store: Store): Promise<string> {
  const now = input.now ?? Date.now();
  const command = parseBotCommand(input.text, now);
  switch (command.kind) {
    case "help":
      return HELP;
    case "unknown":
      return `I don't know that command.\n\n${HELP}`;
    case "check": {
      if (!command.text.trim()) return "Usage: check <text>";
      const analysis = await analyzeText(command.text);
      return formatAnalysis(analysis);
    }
    case "report": {
      const channel = command.allChannels ? undefined : (command.channel ?? input.channelId);
      const items = store.listItems({
        platform: input.platform,
        channel,
        from: command.range.from,
        to: command.range.to,
      });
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
      return setReactions(input, store, command.kind === "enable");
    case "optout":
      store.optOut(input.platform, input.userId, now);
      return `${input.userName} is opted out. I deleted your stored messages and I won't score or react to new ones. optin to resume.`;
    case "optin":
      store.optIn(input.platform, input.userId);
      return `${input.userName} is opted back in. New messages will be scored.`;
    case "threshold": {
      if (input.isDirect) return "Set the threshold in a channel or group.";
      if (input.platform === "telegram" && !input.isAdmin) return "Only a group admin can change the threshold.";
      store.setChannelThreshold(input.platform, input.channelId, command.value);
      return command.value === null
        ? "This channel uses the server threshold again."
        : `This channel flags messages at ${command.value} and above.`;
    }
  }
}

function setReactions(input: BotCommandInput, store: Store, enabled: boolean): string {
  if (input.isDirect) return "Reactions are for channels and groups. Invite the bot there, then enable them.";
  if (input.platform === "telegram" && !input.isAdmin) {
    return enabled
      ? "Only a group admin can turn reactions on. They stay off until then."
      : "Only a group admin can turn reactions off.";
  }
  store.setReactions(input.platform, input.channelId, enabled);
  return enabled
    ? `Reactions are on in ${input.channelName}. Flagged messages get an emoji. Anyone can optout personally.`
    : `Reactions are off in ${input.channelName}. Messages are still scored for reports.`;
}
