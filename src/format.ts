import type { Analysis } from "./types.js";
import { categoryLabel } from "./types.js";
import type { Report } from "./reports/build.js";
import { highlightPlain } from "./reports/highlight.js";
import { formatNumber, formatPercent } from "./util.js";

export const HELP = [
  "Corpo Speak Detector",
  "check <text>          score a sentence",
  "report [channel] [period]   leaderboard. Periods: 7d, 30d, 90d, ever. Channel `all` is every channel.",
  "enable / disable      opt this channel in or out of emoji reactions",
  "optout / optin        stop or resume scoring you. Opting out deletes your stored messages.",
  "threshold <0-100>     channel flag line. `threshold default` uses the server setting.",
  "help",
].join("\n");

export function formatAnalysis(analysis: Analysis, color = false): string {
  const status = analysis.flagged ? paint("FLAGGED", "31", color) : paint("clear", "32", color);
  const lines = [
    `Score ${analysis.score}/100  ${status}  threshold ${analysis.threshold}  via ${analysis.tier}`,
    `Translation: ${analysis.translation || "(empty)"}`,
    "",
  ];
  if (analysis.phrases.length === 0) {
    lines.push("No corpo-speak phrases found.");
  } else {
    lines.push("Phrases:");
    for (const phrase of analysis.phrases) {
      lines.push(
        `  - "${phrase.phrase}"  ${categoryLabel(phrase.category)}  weight ${phrase.weight}  means "${phrase.plain}"  [${phrase.start}:${phrase.end}]`,
      );
    }
  }
  return lines.join("\n");
}

export function formatChatReport(report: Report, limit = 3500): string {
  if (report.totals.messages === 0) {
    return `Corpo speak · ${report.filterLabel}\nNo scored messages in this range.`;
  }
  const lines = [
    `Corpo speak · ${report.filterLabel}`,
    `${report.totals.messages} messages · ${report.totals.flagged} flagged · average ${formatNumber(report.totals.avgScore)}`,
    "",
  ];
  report.people.slice(0, 8).forEach((person, index) => {
    const top = person.topPhrases[0]?.phrase ?? "none";
    lines.push(
      `${index + 1}. ${person.authorName} — avg ${formatNumber(person.avgScore)} · flag ${formatPercent(person.flagRate)} · ${person.count} msgs · ${top}`,
    );
  });
  if (report.people.length > 8) lines.push(`… ${report.people.length - 8} more`);
  const worst = report.worst[0];
  if (worst) {
    lines.push("");
    lines.push(`Worst, ${worst.score}, ${worst.authorName}:`);
    lines.push(highlightPlain(worst.text, worst.phrases));
    lines.push(`Means: ${worst.translation}`);
  }
  const text = lines.join("\n");
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 20)}\n… truncated`;
}

function paint(text: string, code: string, enabled: boolean): string {
  if (!enabled) return text;
  return `\u001b[${code}m${text}\u001b[0m`;
}
