import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateCorpus } from "../evals/run.js";

interface Case {
  id: string;
  kind: string;
  verdict: string;
  tactics: string[];
  split: string;
  note?: string;
  context?: string;
}

const cases = JSON.parse(readFileSync(new URL("../evals/corpus.json", import.meta.url), "utf8")) as Case[];

describe("labelled eval corpus", () => {
  it("is large enough and internally consistent", () => {
    expect(validateCorpus(cases as never)).toEqual([]);
    expect(cases.length).toBeGreaterThanOrEqual(100);
  });

  it("covers the channels and keeps a held-out slice of every verdict", () => {
    const kinds = new Set(cases.map((item) => item.kind));
    for (const kind of ["slack", "telegram", "email", "status", "incident", "investor", "reply"]) {
      expect(kinds.has(kind)).toBe(true);
    }
    for (const split of ["train", "test"]) {
      const slice = cases.filter((item) => item.split === split);
      expect(slice.length).toBeGreaterThanOrEqual(30);
      for (const verdict of ["direct", "mixed", "evasive"]) {
        expect(slice.filter((item) => item.verdict === verdict).length).toBeGreaterThanOrEqual(8);
      }
    }
    const noted = cases.filter((item) => item.note);
    expect(noted.length).toBeGreaterThanOrEqual(8);
    expect(cases.filter((item) => item.context).length).toBeGreaterThanOrEqual(12);
  });
});
