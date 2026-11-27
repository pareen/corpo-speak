import { afterEach, describe, expect, it } from "vitest";
import { analyzeText } from "../src/core/detect.js";
import { clearAnalysisCache } from "../src/core/llm.js";

const EVASIVE = "We're exploring options and will share more when appropriate.";
const DIRECT_WITH_JARGON = "Synergy isn't a plan. Priya ships the export on March 3. The p95 is 180ms.";
const DIRECT = "The deploy failed because the lock timeout is 30s. I'll raise it to 60s and rerun by 4pm.";

afterEach(() => {
  delete process.env.CORPO_LLM_API_KEY;
  delete process.env.CORPO_LLM_BASE_URL;
  delete process.env.CORPO_LLM_PREFILTER;
  clearAnalysisCache();
});

describe("structural heuristic", () => {
  it("flags buzzword-free evasion", async () => {
    const analysis = await analyzeText(EVASIVE, { useLlm: false, threshold: 40 });
    expect(analysis.tier).toBe("heuristic");
    expect(analysis.flagged).toBe(true);
    expect(analysis.score).toBeGreaterThanOrEqual(40);
    expect(analysis.questions.join(" ")).toMatch(/Who|when|How much/);
    expect(analysis.rewrite.length).toBeGreaterThan(10);
  });

  it("does not flag a direct message that happens to say synergy", async () => {
    const analysis = await analyzeText(DIRECT_WITH_JARGON, { useLlm: false, threshold: 40 });
    expect(analysis.flagged).toBe(false);
    expect(analysis.score).toBeLessThan(40);
    expect(analysis.verdict).toBe("direct");
  });

  it("leaves a specific owned failure alone", async () => {
    const analysis = await analyzeText(DIRECT, { useLlm: false });
    expect(analysis.flagged).toBe(false);
    expect(analysis.score).toBeLessThan(35);
  });

  it("catches a reply that dodges the question asked", async () => {
    const analysis = await analyzeText("We're committed to supporting our people through this transition.", {
      useLlm: false,
      context: "Who approved the cut and when do people leave?",
    });
    expect(analysis.flagged).toBe(true);
    expect(analysis.findings.some((finding) => finding.tactic === "deflection")).toBe(true);
  });

  it("flags a few German, French, and Spanish hedges", async () => {
    const samples = [
      "Wir prüfen die Optionen und melden uns zeitnah.",
      "Nous explorons les options et reviendrons vers vous le cas échéant.",
      "Estamos explorando opciones y compartiremos más a la brevedad.",
    ];
    for (const text of samples) {
      const analysis = await analyzeText(text, { useLlm: false });
      expect(analysis.flagged).toBe(true);
      expect(analysis.findings.some((finding) => finding.tactic === "hedge")).toBe(true);
    }
  });

  it("rewrites French, German, and Spanish hedges with the same template", async () => {
    const samples = [
      "Nous explorons les options et partagerons davantage le moment venu.",
      "Wir prüfen die Optionen und melden uns zu gegebener Zeit.",
      "Exploramos las opciones y compartiremos más en su debido momento.",
    ];
    for (const text of samples) {
      const analysis = await analyzeText(text, { useLlm: false });
      expect(analysis.flagged).toBe(true);
      expect(analysis.findings.some((finding) => finding.tactic === "hedge")).toBe(true);
      expect(analysis.rewrite).not.toBe(text);
      expect(analysis.rewrite.startsWith("[owner] will decide")).toBe(true);
      expect(analysis.rewrite).toContain("[date]");
    }
  });

  it("rewrites hedges as a sentence, not a splice", async () => {
    const exploring = await analyzeText("We're exploring options and will share more when appropriate.", { useLlm: false });
    expect(exploring.rewrite).toBe("[owner] will decide by [date]. The number is [number].");
    expect(exploring.rewrite).not.toMatch(/we're and will/i);
    const circle = await analyzeText("Let's circle back and leverage our synergies to move the needle.", { useLlm: false });
    expect(circle.rewrite).toBe("[owner] will decide by [date]. The number is [number].");
    expect(circle.rewrite).not.toMatch(/\bleverage\b|\bsynergies\b/i);
  });

  it("keeps a clean object in the rewrite and falls back when there is none", async () => {
    const named = await analyzeText("Let's circle back on the export.", { useLlm: false });
    expect(named.rewrite.startsWith("[owner] will decide on the export by [date].")).toBe(true);
    const timeline = await analyzeText("We're exploring options around the timeline and will share more when appropriate.", { useLlm: false });
    expect(timeline.rewrite).toContain("decide on the timeline");
    expect(timeline.rewrite).not.toMatch(/\baround\b|\bexploring\b/i);
    const bare = await analyzeText("We're exploring options and will share more when appropriate.", { useLlm: false });
    expect(bare.rewrite).toBe("[owner] will decide by [date]. The number is [number].");
  });

  it("flags a passive decision that has a date and no owner", async () => {
    const analysis = await analyzeText("A decision was made to pause deploys. The pause lasts through Friday.", { useLlm: false });
    expect(analysis.flagged).toBe(true);
    expect(analysis.score).toBeGreaterThanOrEqual(40);
    expect(analysis.score).toBeLessThan(60);
    expect(analysis.rewrite).toContain("[owner]");
    expect(analysis.rewrite.toLowerCase()).toContain("pause");
    expect(analysis.rewrite).not.toContain("[number]");
    expect(analysis.hiding).not.toContain("the number");
  });

  it("does not demand a number from a specific owned message under the flag line", async () => {
    const analysis = await analyzeText(DIRECT, { useLlm: false });
    expect(analysis.score).toBeLessThan(40);
    expect(analysis.hiding).not.toContain("the number");
    expect(analysis.hiding).not.toContain("A hedge is doing the work of a decision");
    expect(analysis.rewrite).toBe(DIRECT);
    expect(analysis.rewrite).not.toContain("[number]");
  });

  it("still flags a non-committal stack with no owner, date, or number", async () => {
    const analysis = await analyzeText("Let's circle back and leverage our synergies to move the needle", { useLlm: false });
    expect(analysis.flagged).toBe(true);
    expect(analysis.findings.some((finding) => finding.tactic === "hedge" || finding.tactic === "no_owner" || finding.tactic === "no_commitment")).toBe(true);
  });

  it("calls a local base URL with no API key and falls back when the call fails", async () => {
    delete process.env.CORPO_LLM_API_KEY;
    process.env.CORPO_LLM_BASE_URL = "http://127.0.0.1:9/v1";
    process.env.CORPO_LLM_PREFILTER = "false";
    let authorization: string | null = "unset";
    const analysis = await analyzeText(EVASIVE, {
      fetchImpl: async (_url, init) => {
        const headers = init?.headers as Record<string, string> | undefined;
        authorization = headers?.Authorization ?? null;
        return new Response("nope", { status: 500 });
      },
    });
    expect(authorization).toBeNull();
    expect(analysis.tier).toBe("heuristic");
  });

  it("uses the model rewrite when a key is set", async () => {
    process.env.CORPO_LLM_API_KEY = "test-key";
    process.env.CORPO_LLM_BASE_URL = "https://llm.example";
    process.env.CORPO_LLM_PREFILTER = "false";
    const analysis = await analyzeText(EVASIVE, {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    score: 82,
                    verdict: "evasive",
                    rewrite: "We have not chosen. I will send two options with costs on Friday.",
                    hiding: "The choice and the date.",
                    questions: ["Which options?", "By when?"],
                    findings: [{ quote: "exploring options", tactic: "hedge", why: "No option is named." }],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    });
    expect(analysis.tier).toBe("llm");
    expect(analysis.rewrite).toContain("Friday");
    expect(analysis.findings[0]?.tactic).toBe("hedge");
  });

  it("falls back to the heuristic when the model request fails", async () => {
    process.env.CORPO_LLM_API_KEY = "test-key";
    process.env.CORPO_LLM_PREFILTER = "false";
    const analysis = await analyzeText(EVASIVE, {
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    expect(analysis.tier).toBe("heuristic");
    expect(analysis.flagged).toBe(true);
  });
});
