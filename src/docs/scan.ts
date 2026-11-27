import path from "node:path";
import { analyzeText } from "../core/detect.js";
import type { AnyStore } from "../storage/open.js";
import type { Analysis } from "../types.js";
import { slug } from "../util.js";
import { fetchGoogleDoc, getGoogleAccessToken, parseGoogleDocId } from "./google.js";
import { readLocalDocument } from "./local.js";
import { splitParagraphs } from "./text.js";

export interface PassageResult {
  index: number;
  kind: "paragraph" | "comment";
  text: string;
  authorName: string;
  authorId: string;
  analysis: Analysis;
}

export interface ScanResult {
  title: string;
  source: string;
  paragraphs: PassageResult[];
  contributors: string[];
  flagged: number;
  average: number;
}

export interface ScanOptions {
  author?: string;
  authorId?: string;
  save?: boolean;
  store?: AnyStore;
  useLlm?: boolean;
  fetchImpl?: typeof fetch;
  accessToken?: string;
}

export async function scanTarget(target: string, options: ScanOptions = {}): Promise<ScanResult> {
  const docId = parseGoogleDocId(target);
  if (docId) return scanGoogleDoc(docId, options);
  return scanFile(target, options);
}

async function scanFile(target: string, options: ScanOptions): Promise<ScanResult> {
  const document = await readLocalDocument(target);
  const authorName = options.author || document.author || "Unknown author";
  const authorId = options.authorId || (slug(authorName) ? `local:${slug(authorName)}` : `file:${path.basename(target)}`);
  const source = `file:${path.resolve(target)}`;
  const passages = await scorePassages(
    splitParagraphs(document.text).map((text) => ({ kind: "paragraph" as const, text, authorName, authorId })),
    options,
  );
  if (options.save !== false && options.store) {
    await persist(options.store, source, document.title, passages);
  }
  return summarize(document.title, source, passages, document.author ? [document.author] : []);
}

async function scanGoogleDoc(id: string, options: ScanOptions): Promise<ScanResult> {
  const token = options.accessToken ?? (await getGoogleAccessToken());
  const doc = await fetchGoogleDoc(id, token, options.fetchImpl);
  const ownerName = options.author || doc.owner?.name || "Document owner";
  const ownerId = options.authorId || doc.owner?.id || `gdoc:${id}`;
  const pieces = [
    ...doc.paragraphs.map((text) => ({ kind: "paragraph" as const, text, authorName: ownerName, authorId: ownerId })),
    ...doc.comments.map((comment) => ({
      kind: "comment" as const,
      text: comment.text,
      authorName: comment.authorName,
      authorId: comment.authorId,
      commentId: comment.id,
    })),
  ];
  const passages = await scorePassages(pieces, options);
  const source = `gdoc:${id}`;
  if (options.save !== false && options.store) await persist(options.store, source, doc.title, passages);
  const contributors = [...new Set([ownerName, ...doc.contributors, ...doc.comments.map((comment) => comment.authorName)])];
  return summarize(doc.title, source, passages, contributors);
}

async function scorePassages(
  pieces: Array<{ kind: "paragraph" | "comment"; text: string; authorName: string; authorId: string; commentId?: string }>,
  options: ScanOptions,
): Promise<PassageResult[]> {
  const passages: PassageResult[] = [];
  for (const [index, piece] of pieces.entries()) {
    const analysis = await analyzeText(piece.text, { useLlm: options.useLlm });
    passages.push({
      index,
      kind: piece.kind,
      text: piece.text,
      authorName: piece.authorName,
      authorId: piece.authorId,
      analysis,
    });
  }
  return passages;
}

async function persist(store: AnyStore, source: string, title: string, passages: PassageResult[]): Promise<void> {
  await Promise.resolve(store.deleteBySourcePrefix("document", `${source}#`));
  for (const passage of passages) {
    await Promise.resolve(store.upsertItem({
      platform: "document",
      channelId: source,
      channelName: title,
      authorId: passage.authorId,
      authorName: passage.authorName,
      timestamp: Date.now(),
      text: passage.text,
      score: passage.analysis.score,
      flagged: passage.analysis.flagged,
      threshold: passage.analysis.threshold,
      findings: passage.analysis.findings,
      rewrite: passage.analysis.rewrite,
      hiding: passage.analysis.hiding,
      questions: passage.analysis.questions,
      verdict: passage.analysis.verdict,
      tier: passage.analysis.tier,
      sourceRef: `${source}#${passage.kind}:${passage.index}`,
    }));
  }
}

function summarize(title: string, source: string, passages: PassageResult[], contributors: string[]): ScanResult {
  const flagged = passages.filter((passage) => passage.analysis.flagged).length;
  const average = passages.length === 0 ? 0 : passages.reduce((sum, passage) => sum + passage.analysis.score, 0) / passages.length;
  return { title, source, paragraphs: passages, contributors, flagged, average };
}

export function formatScan(result: ScanResult): string {
  const lines = [
    `${result.title}`,
    `${result.paragraphs.length} passages · ${result.flagged} flagged · average ${result.average.toFixed(1)}`,
  ];
  if (result.contributors.length > 0) lines.push(`People: ${result.contributors.join(", ")}`);
  lines.push("");
  const flagged = result.paragraphs.filter((passage) => passage.analysis.flagged);
  if (flagged.length === 0) {
    lines.push("No passage crossed the threshold.");
    return lines.join("\n");
  }
  for (const passage of flagged) {
    lines.push(`[${passage.kind} ${passage.index + 1}] ${passage.authorName} · ${passage.analysis.score}`);
    lines.push(passage.text);
    lines.push(`Direct: ${passage.analysis.rewrite}`);
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}
