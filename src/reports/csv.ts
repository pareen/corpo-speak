import type { Item } from "../types.js";
import type { Report } from "./build.js";
import { csvCell, formatNumber, isoDate } from "../util.js";

export function renderLeaderboardCsv(report: Report): string {
  const header = ["rank", "author_name", "author_id", "platforms", "messages", "avg_score", "flag_rate", "flagged", "load", "top_phrase", "top_phrase_count"];
  const lines = [header.join(",")];
  report.people.forEach((person, index) => {
    const top = person.topPhrases[0];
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
        csvCell(top?.phrase ?? ""),
        top?.count ?? 0,
      ].join(","),
    );
  });
  return `${lines.join("\n")}\n`;
}

export function renderItemsCsv(items: Item[]): string {
  const header = ["id", "platform", "channel_id", "channel_name", "author_id", "author_name", "timestamp", "date", "score", "flagged", "threshold", "tier", "phrases", "translation", "text"];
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
        csvCell(item.phrases.map((phrase) => phrase.canonical).join("|")),
        csvCell(item.translation),
        csvCell(item.text),
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
