import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeText } from "../src/core/detect.js";
import { clearLexiconCache, loadLexicon } from "../src/core/lexicon.js";

const CANONICAL = "Let's circle back and leverage our synergies to move the needle";

afterEach(() => {
  delete process.env.CORPO_LLM_API_KEY;
  delete process.env.CORPO_LEXICON_PATH;
  clearLexiconCache();
});

describe("rules scorer", () => {
  it("flags the canonical sentence with phrases and a plain translation", async () => {
    const analysis = await analyzeText(CANONICAL, { useLlm: false, threshold: 40 });
    expect(analysis.flagged).toBe(true);
    expect(analysis.score).toBeGreaterThanOrEqual(80);
    expect(analysis.score).toBeLessThanOrEqual(100);
    expect(analysis.tier).toBe("rules");
    expect(analysis.translation).toBe("Let's talk again later and use our teamwork to make a real difference");
    const phrases = analysis.phrases.map((phrase) => phrase.canonical);
    expect(phrases).toEqual(expect.arrayContaining(["circle back", "leverage", "synergy", "move the needle"]));
    for (const phrase of analysis.phrases) {
      expect(CANONICAL.slice(phrase.start, phrase.end)).toBe(phrase.phrase);
    }
    expect(analysis.phrases.find((phrase) => phrase.canonical === "circle back")?.category).toBe("meeting_speak");
    expect(analysis.phrases.find((phrase) => phrase.canonical === "synergy")?.category).toBe("buzzword");
  });

  it("leaves ordinary writing alone", async () => {
    const analysis = await analyzeText("Please send the Q3 numbers by Friday.", { useLlm: false });
    expect(analysis.score).toBe(0);
    expect(analysis.flagged).toBe(false);
    expect(analysis.phrases).toHaveLength(0);
    expect(analysis.translation).toBe("Please send the Q3 numbers by Friday.");
  });

  it("does not flag one mild word in a short sentence", async () => {
    const analysis = await analyzeText("Can we align tomorrow?", { useLlm: false, threshold: 40 });
    expect(analysis.flagged).toBe(false);
    expect(analysis.score).toBeLessThan(40);
    expect(analysis.phrases.map((phrase) => phrase.canonical)).toEqual(["align"]);
  });

  it("flags stacked euphemisms", async () => {
    const analysis = await analyzeText("We are rightsizing the support org to address headwinds.", { useLlm: false });
    expect(analysis.flagged).toBe(true);
    expect(analysis.phrases.map((phrase) => phrase.category)).toEqual(expect.arrayContaining(["euphemism"]));
  });

  it("keeps the longer phrase when a shorter one sits inside it", async () => {
    const analysis = await analyzeText("Please drive alignment before Friday.", { useLlm: false });
    const names = analysis.phrases.map((phrase) => phrase.canonical);
    expect(names).toContain("align");
    expect(names.filter((name) => name === "align")).toHaveLength(1);
    expect(analysis.phrases[0]?.phrase.toLowerCase()).toBe("drive alignment");
  });

  it("matches case-insensitively and preserves the original span", async () => {
    const text = "SYNERGY is the whole message.";
    const analysis = await analyzeText(text, { useLlm: false });
    expect(analysis.phrases[0]?.phrase).toBe("SYNERGY");
    expect(text.slice(analysis.phrases[0]!.start, analysis.phrases[0]!.end)).toBe("SYNERGY");
  });

  it("ignores jargon inside inline code and URLs", async () => {
    const coded = await analyzeText("See `circle back` in the notes.", { useLlm: false });
    expect(coded.phrases).toHaveLength(0);
    const linked = await analyzeText("Details are at https://example.com/leverage/docs today.", { useLlm: false });
    expect(linked.phrases).toHaveLength(0);
  });

  it("respects a custom threshold", async () => {
    const strict = await analyzeText("Can we align tomorrow?", { useLlm: false, threshold: 10 });
    expect(strict.flagged).toBe(true);
    expect(strict.threshold).toBe(10);
  });

  it("loads an extra phrase from a config file", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "corpo-lex-"));
    const file = path.join(dir, "lexicon.json");
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        phrases: [
          {
            id: "blue sky",
            category: "buzzword",
            weight: 24,
            forms: [{ text: "blue sky", plain: "unconstrained" }],
          },
        ],
      }),
    );
    const lexicon = loadLexicon(file);
    const analysis = await analyzeText("This is a blue sky exercise.", { useLlm: false, lexicon });
    expect(analysis.phrases.map((phrase) => phrase.canonical)).toEqual(["blue sky"]);
    expect(analysis.translation).toBe("This is a unconstrained exercise.");
  });

  it("falls back to rules when the model request fails", async () => {
    process.env.CORPO_LLM_API_KEY = "test-key";
    process.env.CORPO_LLM_BASE_URL = "https://llm.example";
    const analysis = await analyzeText(CANONICAL, {
      fetchImpl: async () => {
        throw new Error("network down");
      },
    });
    expect(analysis.tier).toBe("rules");
    expect(analysis.translation).toContain("talk again later");
  });

  it("uses the model translation when a key is set and the call succeeds", async () => {
    process.env.CORPO_LLM_API_KEY = "test-key";
    process.env.CORPO_LLM_BASE_URL = "https://llm.example";
    const analysis = await analyzeText("Let's circle back soon.", {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    score: 70,
                    translation: "Let's talk later.",
                    phrases: [{ phrase: "circle back", category: "meeting_speak" }],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    });
    expect(analysis.tier).toBe("llm");
    expect(analysis.translation).toBe("Let's talk later.");
    expect(analysis.flagged).toBe(true);
    expect(analysis.phrases.some((phrase) => phrase.canonical === "circle back")).toBe(true);
  });
});
