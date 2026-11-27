import type { Finding } from "../types.js";
import { escapeHtml } from "../util.js";

interface Mark {
  start: number;
  end: number;
  findings: Finding[];
}

export function highlightHtml(text: string, phrases: Finding[]): string {
  return render(text, phrases, (slice, mark) => {
    const title = escapeHtml(mark.findings.map((finding) => `${finding.tactic}: ${finding.why}`).join(" · "));
    return `<mark title="${title}">${escapeHtml(slice)}</mark>`;
  }, escapeHtml);
}

export function highlightMarkdown(text: string, phrases: Finding[]): string {
  return render(text, phrases, (slice) => `**${slice}**`, (slice) => slice).replace(/\n/g, " ");
}

export function highlightPlain(text: string, phrases: Finding[]): string {
  return render(text, phrases, (slice) => `«${slice}»`, (slice) => slice);
}

export function mergeFindings(text: string, phrases: Finding[]): Finding[] {
  return mergeMarks(text, phrases).map((mark) => ({
    text: text.slice(mark.start, mark.end),
    start: mark.start,
    end: mark.end,
    tactic: preferredTactic(mark.findings),
    why: [...new Set(mark.findings.map((finding) => finding.why))].join(" "),
  }));
}

function render(
  text: string,
  phrases: Finding[],
  wrap: (slice: string, mark: Mark) => string,
  plain: (slice: string) => string,
): string {
  let html = "";
  let cursor = 0;
  for (const mark of mergeMarks(text, phrases)) {
    html += plain(text.slice(cursor, mark.start));
    html += wrap(text.slice(mark.start, mark.end), mark);
    cursor = mark.end;
  }
  html += plain(text.slice(cursor));
  return html;
}

const TACTIC_ORDER = ["deflection", "buried_news", "hedge", "no_owner", "no_commitment", "padding", "vagueness"] as const;

function preferredTactic(findings: Finding[]): Finding["tactic"] {
  return TACTIC_ORDER.find((tactic) => findings.some((finding) => finding.tactic === tactic)) ?? findings[0]?.tactic ?? "vagueness";
}

function mergeMarks(text: string, phrases: Finding[]): Mark[] {
  const valid = phrases
    .filter((phrase) => phrase.start >= 0 && phrase.end <= text.length && phrase.start < phrase.end)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const marks: Mark[] = [];
  for (const phrase of valid) {
    const last = marks[marks.length - 1];
    if (last && phrase.start <= last.end) {
      last.end = Math.max(last.end, phrase.end);
      last.findings.push(phrase);
      continue;
    }
    marks.push({ start: phrase.start, end: phrase.end, findings: [phrase] });
  }
  return marks;
}
