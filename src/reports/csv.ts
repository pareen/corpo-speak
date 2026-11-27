import type { Item } from "../types.js";
import type { Report } from "./build.js";
import { csvCell, formatNumber, isoDate } from "../util.js";

export function renderLeaderboardCsv(report: Report): string {
  const header = ["rank", "author_name", "author_id", "platforms", "messages", "avg_score", "flag_rate", "flagged", "load", "pattern", "top_tactic", "top_tactic_count"];
  const lines = [header.join(",")];
  report.people.forEach((person, index) => {
    const top = person.topTactics[0];
    lines.push(
      [
        index + 1,
        csvCell(person.authorName),
        csvCell(person.authorId),
        csvCell(person.platforms.join("|")),
        person.count,
        formatNumber(person.avgScore),
        person.flagRate.toFixed(4),
        person.flagged,
        person.load,
        csvCell(person.pattern),
        csvCell(top?.tactic ?? ""),
        top?.count ?? 0,
      ].join(","),
    );
  });
  return `${lines.join("\n")}\n`;
}

export function renderItemsCsv(items: Item[]): string {
  const header = ["id", "platform", "channel_id", "channel_name", "author_id", "author_name", "timestamp", "date", "score", "flagged", "threshold", "tier", "verdict", "tactics", "rewrite", "text"];
  const lines = [header.join(",")];
  for (const item of items) {
    lines.push(
      [
        item.id,
        csvCell(item.platform),
        csvCell(item.channelId),
        csvCell(item.channelName),
        csvCell(item.authorId),
        csvCell(item.authorName),
        item.timestamp,
        isoDate(item.timestamp),
        item.score,
        item.flagged ? 1 : 0,
        item.threshold,
        item.tier,
        csvCell(item.verdict),
        csvCell(item.findings.map((finding) => finding.tactic).join("|")),
        csvCell(item.rewrite),
        csvCell(item.text),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
