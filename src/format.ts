import type { Analysis } from "./types.js";
import { tacticLabel } from "./types.js";
import type { Report } from "./reports/build.js";
import { highlightPlain } from "./reports/highlight.js";
import { formatNumber, formatPercent } from "./util.js";

export function helpText(platform: "slack" | "telegram" | "cli" = "cli"): string {
  const lines = [
    "Corpo Speak",
    "check <text>          score a message for evasion",
    "card [period]         culture card from aggregates. Periods: 7d, 30d, 90d, ever.",
    "report [channel] [period]   leaderboard. Periods: 7d, 30d, 90d, ever.",
    "enable / disable      admin: reactions for this channel",
    "publish [period]      post the culture card aggregate to the board",
    "threshold <0-100>     channel flag line",
  ];
  if (platform === "telegram") {
    lines.push("optout / optin        stop or resume scoring you. Opt-out deletes your stored messages.");
  }
  if (platform === "slack") {
    lines.push("Reactions are on in every channel the bot is in, unless an admin turns them off.");
  }
  return lines.join("\n");
}

export const HELP = helpText("cli");

export function formatAnalysis(analysis: Analysis, color = false): string {
  const status = analysis.flagged ? paint(analysis.verdict.toUpperCase(), "31", color) : paint("direct", "32", color);
  const lines = [
    `Score ${analysis.score}/100  ${status}  threshold ${analysis.threshold}  via ${analysis.tier}`,
    `Hiding: ${analysis.hiding || "(nothing called out)"}`,
    `Direct version: ${analysis.rewrite || "(empty)"}`,
    "",
  ];
  if (analysis.questions.length > 0) {
    lines.push("Ask:");
    for (const question of analysis.questions) lines.push(`  - ${question}`);
    lines.push("");
  }
  if (analysis.findings.length === 0) {
    lines.push(analysis.tier === "heuristic" ? "Heuristic found no avoidance tactics. This tier is rougher than the LLM." : "No avoidance tactics called out.");
  } else {
    lines.push("Tactics:");
    for (const finding of analysis.findings) {
      lines.push(`  - ${tacticLabel(finding.tactic)}  "${finding.text}"  ${finding.why}`);
    }
  }
  if (analysis.tier === "heuristic") lines.push("", "Engine: structural heuristic (no model configured, the call timed out, or the pre-filter skipped it).");
  return lines.join("\n");
}

export function formatChatReport(report: Report, limit = 3500): string {
  if (report.totals.messages === 0) {
    return `Corpo speak · ${report.filterLabel}\nNo scored messages in this range.`;
  }
  const lines = [
    `Corpo speak · ${report.filterLabel}`,
    `${report.totals.messages} messages · ${report.totals.flagged} evasive · average ${formatNumber(report.totals.avgScore)}`,
    "",
  ];
  report.people.slice(0, 8).forEach((person, index) => {
    lines.push(`${index + 1}. ${person.authorName} — avg ${formatNumber(person.avgScore)} · flag ${formatPercent(person.flagRate)} · ${person.pattern}`);
  });
  const worst = report.worst[0];
  if (worst) {
    lines.push("");
    lines.push(`Worst, ${worst.score}, ${worst.authorName}:`);
    lines.push(highlightPlain(worst.text, worst.findings));
    lines.push(`Direct: ${worst.rewrite}`);
  }
  const text = lines.join("\n");
  return text.length <= limit ? text : `${text.slice(0, limit - 20)}\n… truncated`;
}

function paint(text: string, code: string, enabled: boolean): string {
  if (!enabled) return text;
  return `\u001b[${code}m${text}\u001b[0m`;
}
