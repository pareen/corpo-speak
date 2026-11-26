import type { FlaggedPhrase } from "../types.js";
import { escapeHtml } from "../util.js";

export function highlightHtml(text: string, phrases: FlaggedPhrase[]): string {
  const ranges = validRanges(text, phrases);
  let html = "";
  let cursor = 0;
  for (const phrase of ranges) {
    html += escapeHtml(text.slice(cursor, phrase.start));
    const title = escapeHtml(`${phrase.category}: ${phrase.plain}`);
    html += `<mark title="${title}">${escapeHtml(text.slice(phrase.start, phrase.end))}</mark>`;
    cursor = phrase.end;
  }
  html += escapeHtml(text.slice(cursor));
  return html;
}

export function highlightMarkdown(text: string, phrases: FlaggedPhrase[]): string {
  const ranges = validRanges(text, phrases);
  let out = "";
  let cursor = 0;
  for (const phrase of ranges) {
    out += text.slice(cursor, phrase.start);
    out += `**${text.slice(phrase.start, phrase.end)}**`;
    cursor = phrase.end;
  }
  out += text.slice(cursor);
  return out.replace(/\n/g, " ");
}

export function highlightPlain(text: string, phrases: FlaggedPhrase[]): string {
  const ranges = validRanges(text, phrases);
  let out = "";
  let cursor = 0;
  for (const phrase of ranges) {
    out += text.slice(cursor, phrase.start);
    out += `«${text.slice(phrase.start, phrase.end)}»`;
    cursor = phrase.end;
  }
  out += text.slice(cursor);
  return out;
}

function validRanges(text: string, phrases: FlaggedPhrase[]): FlaggedPhrase[] {
  return [...phrases]
    .filter((phrase) => phrase.start >= 0 && phrase.end <= text.length && phrase.start < phrase.end)
    .sort((a, b) => a.start - b.start);
}
