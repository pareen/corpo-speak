import type { Match } from "./score.js";

export function translateWithRules(text: string, matches: Match[]): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  if (matches.length === 0) return trimmed;
  const ordered = [...matches].sort((a, b) => b.start - a.start);
  let translated = text;
  for (const match of ordered) {
    translated =
      translated.slice(0, match.start) + applyCase(match.text, match.plain) + translated.slice(match.end);
  }
  return polish(translated);
}

function applyCase(source: string, replacement: string): string {
  const first = source[0];
  if (!first || first.toLocaleLowerCase() === first) return replacement;
  return replacement.charAt(0).toLocaleUpperCase() + replacement.slice(1);
}

function polish(text: string): string {
  return text
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();
}
