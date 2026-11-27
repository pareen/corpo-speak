import { buildReport, type Report } from "../reports/build.js";
import { renderMarkdown } from "../reports/markdown.js";
import { seedItems } from "../seed.js";
import type { Item, ItemFilter } from "../types.js";
import { loadConfig } from "../config.js";

export const SEED_NOTE =
  "This leaderboard is the built-in demo corpus, scored on each cold start. Vercel functions do not keep the SQLite file, so live Slack and Telegram messages are not added to it. A long-running host with CORPO_DB_PATH stores those.";

export async function seedReport(filter: ItemFilter = {}): Promise<{ report: Report; markdown: string; source: "seed"; note: string }> {
  const items = filterItems(await seedItems(), filter);
  const report = buildReport(items, { filter, threshold: loadConfig().threshold });
  return { source: "seed", note: SEED_NOTE, report, markdown: renderMarkdown(report) };
}

export function filterItems(items: Item[], filter: ItemFilter): Item[] {
  return items.filter((item) => {
    if (filter.platform && item.platform !== filter.platform) return false;
    if (filter.from !== undefined && item.timestamp < filter.from) return false;
    if (filter.to !== undefined && item.timestamp > filter.to) return false;
    if (filter.channel) {
      const wanted = filter.channel.toLowerCase().replace(/^#/, "");
      const name = item.channelName.toLowerCase().replace(/^#/, "");
      if (item.channelId !== filter.channel && name !== wanted) return false;
    }
    if (filter.person) {
      const person = filter.person.toLowerCase();
      if (item.authorId !== filter.person && !item.authorName.toLowerCase().includes(person)) return false;
    }
    return true;
  });
}
