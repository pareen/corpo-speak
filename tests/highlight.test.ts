import { describe, expect, it } from "vitest";
import { analyzeText } from "../src/core/detect.js";
import { highlightHtml, highlightPlain } from "../src/reports/highlight.js";
import type { Finding } from "../src/types.js";

function finding(text: string, quote: string, tactic: Finding["tactic"], why: string): Finding {
  const start = text.indexOf(quote);
  return { text: quote, start, end: start + quote.length, tactic, why };
}

function strip(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

describe("highlighter", () => {
  const text = "Let's circle back and take this offline so we can do a deep dive.";

  it("renders overlapping spans once", () => {
    const findings = [
      { text, start: 0, end: 24, tactic: "no_commitment" as const, why: "No quantity." },
      { text, start: 0, end: 24, tactic: "no_owner" as const, why: "No one is named." },
      finding(text, "circle back", "hedge", "Defers the conversation."),
      finding(text, "take this offline", "hedge", "Leaves the room."),
    ];
    const html = highlightHtml(text, findings);
    expect(strip(html)).toBe(text);
    expect(html.match(/<mark/g)?.length ?? 0).toBeLessThan(findings.length);
    expect(highlightPlain(text, findings).replace(/[«»]/g, "")).toBe(text);
  });

  it("merges adjacent spans without dropping or repeating words", () => {
    const findings = [finding(text, "circle back", "hedge", "Defers."), finding(text, "back and", "padding", "Filler.")];
    const html = highlightHtml(text, findings);
    expect(strip(html)).toBe(text);
    expect(html.match(/<mark/g)).toHaveLength(1);
  });
});

describe("per-message rewrite", () => {
  it("names the tactics in this message and keeps its words in the rewrite", async () => {
    const first = await analyzeText("Let's circle back and take this offline so we can do a deep dive.", { useLlm: false });
    const second = await analyzeText("Mistakes were made during the rollout.", { useLlm: false });
    expect(first.hiding).not.toBe(second.hiding);
    expect(first.rewrite).not.toBe(second.rewrite);
    expect(first.rewrite).toBe("[owner] will do a deep dive by [date]. The number is [number].");
    expect(first.rewrite).toContain("[owner]");
    expect(first.rewrite).toContain("[date]");
    expect(second.rewrite).toContain("rollout");
    expect(first.hiding.toLowerCase()).toMatch(/hedge|owner|date|number/);
    expect(first.hiding).not.toBe("It avoids naming the owner, the deadline, the number.");
  });
});
