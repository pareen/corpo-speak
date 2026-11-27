import { describe, expect, it } from "vitest";
import { buildReport, weekStart } from "../src/reports/build.js";
import { renderLeaderboardCsv } from "../src/reports/csv.js";
import { renderHtml } from "../src/reports/html.js";
import { renderMarkdown } from "../src/reports/markdown.js";
import type { Item } from "../src/types.js";

function item(partial: Partial<Item> & Pick<Item, "authorId" | "authorName" | "score" | "timestamp">): Item {
  return {
    id: partial.id ?? 1,
    platform: partial.platform ?? "slack",
    channelId: partial.channelId ?? "C1",
    channelName: partial.channelName ?? "#general",
    authorId: partial.authorId,
    authorName: partial.authorName,
    timestamp: partial.timestamp,
    text: partial.text ?? "Let's circle back.",
    score: partial.score,
    flagged: partial.flagged ?? partial.score >= 40,
    threshold: partial.threshold ?? 40,
    findings: partial.findings ?? [
      {
        text: "circle back",
        start: 6,
        end: 17,
        tactic: "hedge",
        why: "Defers the point.",
      },
    ],
    rewrite: partial.rewrite ?? "Name the date.",
    hiding: partial.hiding ?? "the date",
    questions: partial.questions ?? ["By when?"],
    verdict: partial.verdict ?? "evasive",
    tier: "heuristic",
    sourceRef: partial.sourceRef ?? null,
  };
}

describe("report generator", () => {
  const items = [
    item({
      id: 1,
      authorId: "U1",
      authorName: "Dana Cho",
      score: 90,
      timestamp: Date.UTC(2026, 9, 14, 15),
      text: "Let's circle back today.",
    }),
    item({
      id: 2,
      authorId: "U1",
      authorName: "Dana Cho",
      score: 50,
      timestamp: Date.UTC(2026, 9, 21, 15),
      flagged: true,
    }),
    item({
      id: 3,
      authorId: "U2",
      authorName: "Evan Brooks",
      score: 0,
      timestamp: Date.UTC(2026, 9, 14, 16),
      text: "The fix is deployed.",
      flagged: false,
      findings: [],
      rewrite: "The fix is deployed.",
      hiding: "",
      questions: [],
      verdict: "direct",
    }),
  ];

  it("ranks by total score and computes flag rate, phrases, and trend", () => {
    const report = buildReport(items, { threshold: 40, generatedAt: "2026-11-26T00:00:00.000Z" });
    expect(report.people.map((person) => person.authorName)).toEqual(["Dana Cho", "Evan Brooks"]);
    const dana = report.people[0]!;
    expect(dana.count).toBe(2);
    expect(dana.avgScore).toBe(70);
    expect(dana.flagRate).toBe(1);
    expect(dana.load).toBe(140);
    expect(dana.topTactics[0]?.tactic).toBe("hedge");
    expect(dana.pattern).toContain("hedges");
    expect(dana.worst[0]?.score).toBe(90);
    expect(report.totals.messages).toBe(3);
    expect(report.totals.flagged).toBe(2);
    expect(report.totals.flagRate).toBeCloseTo(2 / 3);
    expect(report.tactics[0]?.tactic).toBe("hedge");
    expect(report.trend.map((point) => point.bucket)).toEqual(["Oct 12", "Oct 19"]);
    expect(report.trend[0]?.count).toBe(2);
    expect(report.worst[0]?.authorName).toBe("Dana Cho");
  });

  it("exports markdown, csv, and a self-contained html report", () => {
    const report = buildReport(items, { threshold: 40, generatedAt: "2026-11-26T00:00:00.000Z" });
    const markdown = renderMarkdown(report);
    expect(markdown).toContain("Dana Cho");
    expect(markdown).toContain("**circle back**");
    const csv = renderLeaderboardCsv(report);
    expect(csv.split("\n")[0]).toContain("author_name");
    expect(csv).toContain("Dana Cho");
    const html = renderHtml(report);
    expect(html).toContain("<mark");
    expect(html).toContain("Dana Cho");
    expect(html).toContain("Who is actually");
    expect(html).toContain("Made by");
    expect(html).toContain("https://x.com/pareen");
    expect(html).not.toContain("pareenl");
    expect(html.replaceAll("https://x.com/pareen", "")).not.toContain("https://");
    expect(html).not.toContain("http://");
  });

  it("says when the range is empty", () => {
    const report = buildReport([], { threshold: 40 });
    expect(renderMarkdown(report)).toContain("No scored messages");
    expect(renderHtml(report)).toContain("No scored messages");
  });

  it("buckets weeks on Monday UTC", () => {
    expect(weekStart(Date.UTC(2026, 10, 26, 18))).toBe(Date.UTC(2026, 10, 23));
  });
});
