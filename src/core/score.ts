import type { Lexicon } from "./lexicon.js";
import { normalize } from "./lexicon.js";
import type { Category, ScoreComponents } from "../types.js";
import { clamp, round1 } from "../util.js";

export interface Match {
  start: number;
  end: number;
  text: string;
  canonical: string;
  category: Category;
  weight: number;
  plain: string;
}

/**
 * Score is three additive pieces, then clamped to 0–100:
 * - heaviness: how strong the average matched phrase is (weights are ~4–28)
 * - coverage: how much of the message those phrases occupy
 * - stack: a bonus for each phrase after the first, so a pile of jargon
 *   outranks one mild word
 * A single everyday word such as "align" stays under the default threshold.
 * Several signature phrases in one breath land in the 80s and 90s.
 */
export function computeScore(text: string, matches: Match[]): { score: number; components: ScoreComponents } {
  if (matches.length === 0 || text.trim().length === 0) {
    return { score: 0, components: { heaviness: 0, coverage: 0, stack: 0 } };
  }
  const words = Math.max(countWords(text), 1);
  const matchedWords = matches.reduce((sum, match) => sum + Math.max(countWords(match.text), 1), 0);
  const averageWeight = matches.reduce((sum, match) => sum + match.weight, 0) / matches.length;
  const heaviness = Math.min(1.3, averageWeight / 28) * 45;
  const coverage = Math.min(1, matchedWords / words) * 55;
  const stack = (matches.length - 1) * 8;
  return {
    score: clamp(Math.round(heaviness + coverage + stack), 0, 100),
    components: {
      heaviness: round1(heaviness),
      coverage: round1(coverage),
      stack,
    },
  };
}

export function findMatches(text: string, lexicon: Lexicon): Match[] {
  if (!text.trim()) return [];
  const normalized = normalize(text);
  const found: Match[] = [];
  for (const entry of lexicon.phrases) {
    for (const form of entry.forms) {
      form.regex.lastIndex = 0;
      for (const hit of normalized.matchAll(form.regex)) {
        const start = hit.index ?? 0;
        const end = start + hit[0].length;
        if (insideUrl(text, start) || insideInlineCode(text, start)) continue;
        found.push({
          start,
          end,
          text: text.slice(start, end),
          canonical: entry.id,
          category: entry.category,
          weight: entry.weight,
          plain: form.plain,
        });
      }
    }
  }
  found.sort((a, b) => {
    const length = b.end - b.start - (a.end - a.start);
    if (length !== 0) return length;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.start - b.start;
  });
  const accepted: Match[] = [];
  for (const match of found) {
    const overlaps = accepted.some((kept) => match.start < kept.end && kept.start < match.end);
    if (!overlaps) accepted.push(match);
  }
  accepted.sort((a, b) => a.start - b.start);
  return accepted;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function insideUrl(text: string, start: number): boolean {
  const left = Math.max(text.lastIndexOf(" ", start), text.lastIndexOf("\n", start));
  const token = text.slice(left + 1, start);
  return token.includes("://") || token.startsWith("www.");
}

function insideInlineCode(text: string, start: number): boolean {
  const lineStart = text.lastIndexOf("\n", start) + 1;
  const lineEnd = text.indexOf("\n", start);
  const line = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd);
  const relative = start - lineStart;
  let ticks = 0;
  for (let index = 0; index < relative && index < line.length; index += 1) {
    if (line[index] === "`") ticks += 1;
  }
  return ticks % 2 === 1;
}

export function toPhrases(matches: Match[]) {
  return matches.map((match) => ({
    phrase: match.text,
    canonical: match.canonical,
    category: match.category,
    start: match.start,
    end: match.end,
    weight: match.weight,
    plain: match.plain,
  }));
}
