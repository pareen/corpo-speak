import { analyzeText } from "../core/detect.js";
import { formatScan, scanTarget } from "../docs/scan.js";
import { buildReport, type Report } from "../reports/build.js";
import { renderMarkdown } from "../reports/markdown.js";
import type { Store } from "../storage/db.js";
import { loadConfig } from "../config.js";
import { CorpoError } from "../util.js";

export interface ReportQuery {
  platform?: string;
  channel?: string;
  person?: string;
  from?: string;
  to?: string;
}

export async function scoreTextTool(text: string, threshold?: number) {
  return analyzeText(text, { threshold });
}

export async function translateTool(text: string) {
  const analysis = await analyzeText(text);
  return {
    translation: analysis.translation,
    score: analysis.score,
    tier: analysis.tier,
    phrases: analysis.phrases.map((phrase) => ({
      phrase: phrase.phrase,
      plain: phrase.plain,
      category: phrase.category,
    })),
  };
}

export async function scanDocumentTool(target: string, store: Store, save = true) {
  const result = await scanTarget(target, { store, save, useLlm: true });
  return {
    title: result.title,
    source: result.source,
    flagged: result.flagged,
    average: result.average,
    contributors: result.contributors,
    passages: result.paragraphs
      .filter((passage) => passage.analysis.score > 0)
      .map((passage) => ({
        kind: passage.kind,
        author: passage.authorName,
        score: passage.analysis.score,
        flagged: passage.analysis.flagged,
        text: passage.text,
        translation: passage.analysis.translation,
        phrases: passage.analysis.phrases.map((phrase) => phrase.phrase),
      })),
    text: formatScan(result),
  };
}

export function reportFromStore(store: Store, query: ReportQuery): { report: Report; markdown: string } {
  const filter = {
    platform: query.platform,
    channel: query.channel,
    person: query.person,
    from: parseBoundary(query.from, false),
    to: parseBoundary(query.to, true),
  };
  const items = store.listItems(filter);
  const report = buildReport(items, { filter, threshold: loadConfig().threshold });
  return { report, markdown: renderMarkdown(report) };
}

function parseBoundary(value: string | undefined, end: boolean): number | undefined {
  if (!value || !value.trim()) return undefined;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split("-").map(Number) as [number, number, number];
    return end ? Date.UTC(year, month - 1, day, 23, 59, 59, 999) : Date.UTC(year, month - 1, day);
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) throw new CorpoError(`Could not parse date "${value}". Use YYYY-MM-DD.`);
  return parsed;
}
