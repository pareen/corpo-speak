import type { RetentionMode } from "../config.js";
import type { Finding, NewItem } from "../types.js";

/** Total characters of span text kept when retention is scores. */
const SCORE_SPAN_CAP = 80;

/**
 * What a row is allowed to keep.
 * `none` stores nothing. `scores` keeps the score, the tactics, and short spans.
 * The author stays. The full message and the rewrite do not.
 */
export function forStorage(item: NewItem, retention: RetentionMode): NewItem | null {
  if (retention === "none") return null;
  if (retention === "full") return item;
  return clipToScores(item);
}

export function clipToScores(item: NewItem): NewItem {
  let used = 0;
  const findings: Finding[] = [];
  const whole = item.text.trim();
  for (const finding of item.findings) {
    if (used >= SCORE_SPAN_CAP) break;
    let text = finding.text.slice(0, SCORE_SPAN_CAP - used);
    const coversMessage = text.trim() === whole || (finding.start === 0 && finding.end >= whole.length && text.length >= whole.length);
    if (coversMessage) text = text.slice(0, Math.min(40, Math.max(0, text.length - 1)));
    if (!text) break;
    used += text.length;
    findings.push({ ...finding, text, end: finding.start + text.length });
  }
  return {
    ...item,
    text: "",
    rewrite: "",
    hiding: "",
    questions: [],
    findings,
  };
}
