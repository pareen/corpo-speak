import type { Report } from "./build.js";
import { tacticLabel } from "../types.js";
import { formatNumber, formatPercent, formatStamp } from "../util.js";
import { highlightMarkdown } from "./highlight.js";

export function renderMarkdown(report: Report): string {
  const lines: string[] = [];
  lines.push("# Corpo speak report");
  lines.push("");
  lines.push(report.filterLabel);
  lines.push("");
  lines.push(`Generated ${report.generatedAt.slice(0, 16).replace("T", " ")} UTC. A message is flagged at score ${report.threshold} or higher.`);
  lines.push("");
  if (report.totals.messages === 0) {
    lines.push("No scored messages in this range.");
    lines.push("");
    return lines.join("\n");
  }
  lines.push(`**${report.totals.messages}** messages from **${report.totals.people}** people. **${report.totals.flagged}** flagged (${formatPercent(report.totals.flagRate)}). Average score **${formatNumber(report.totals.avgScore)}**.`);
  lines.push("");
  lines.push("## Leaderboard");
  lines.push("");
  lines.push("| Rank | Person | Messages | Avg | Flag rate | Load | Pattern |");
  lines.push("| ---: | --- | ---: | ---: | ---: | ---: | --- |");
  report.people.forEach((person, index) => {
    const top = person.pattern;
    lines.push(
      `| ${index + 1} | ${escapePipes(person.authorName)} | ${person.count} | ${formatNumber(person.avgScore)} | ${formatPercent(person.flagRate)} | ${person.load} | ${escapePipes(top)} |`,
    );
  });
  lines.push("");
  lines.push("## Trend");
  lines.push("");
  lines.push("| Week of | Messages | Avg | Flagged |");
  lines.push("| --- | ---: | ---: | ---: |");
  for (const point of report.trend) {
    lines.push(`| ${point.bucket} | ${point.count} | ${formatNumber(point.avgScore)} | ${point.flagged} |`);
  }
  lines.push("");
  lines.push("## Avoidance tactics");
  lines.push("");
  if (report.tactics.length === 0) {
    lines.push("No avoidance tactics in this range.");
  } else {
    for (const tactic of report.tactics) {
      lines.push(`- **${tactic.label}** · ${tacticLabel(tactic.tactic)} · ${tactic.count}`);
    }
  }
  lines.push("");
  lines.push("## Worst examples");
  lines.push("");
  for (const example of report.worst) {
    lines.push(`### ${example.authorName} · ${example.score} · ${example.platform} · ${example.channelName}`);
    lines.push("");
    lines.push(`> ${highlightMarkdown(example.text, example.findings)}`);
    lines.push("");
    lines.push(`Direct version: ${example.rewrite}`);
    lines.push("");
    lines.push(example.hiding);
    lines.push("");
    lines.push(`${formatStamp(example.timestamp)}`);
    lines.push("");
  }
  lines.push("Reactions are on where the bot is invited, unless an admin turns them off for that channel. On Telegram, opting out deletes that person's stored messages and drops them from later reports.");
  lines.push("");
  return lines.join("\n");
}

function escapePipes(value: string): string {
  return value.replace(/\|/g, "\\|");
}
