import { analyzeText } from "../core/detect.js";
import { formatScan, scanTarget } from "../docs/scan.js";
import { buildReport, type Report } from "../reports/build.js";
import { renderMarkdown } from "../reports/markdown.js";
import type { AnyStore } from "../storage/open.js";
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
    rewrite: analysis.rewrite,
    score: analysis.score,
    tier: analysis.tier,
    verdict: analysis.verdict,
    hiding: analysis.hiding,
    questions: analysis.questions,
    findings: analysis.findings.map((finding) => ({
      text: finding.text,
      tactic: finding.tactic,
      why: finding.why,
    })),
  };
}

export async function scanDocumentTool(target: string, store: AnyStore, save = true) {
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
        rewrite: passage.analysis.rewrite,
        tactics: passage.analysis.findings.map((finding) => finding.tactic),
      })),
    text: formatScan(result),
  };
}

export async function reportFromStore(store: AnyStore, query: ReportQuery): Promise<{ report: Report; markdown: string }> {
  const filter = {
    platform: query.platform,
    channel: query.channel,
    person: query.person,
    from: parseBoundary(query.from, false),
    to: parseBoundary(query.to, true),
  };
  const items = await Promise.resolve(store.listItems(filter));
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
