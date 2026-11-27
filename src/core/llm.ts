import { createHash } from "node:crypto";
import { z } from "zod";
import type { Analysis } from "../types.js";
import { isTactic } from "../types.js";
import { mergeFindings } from "../reports/highlight.js";
import { log } from "../util.js";

const findingSchema = z.object({
  quote: z.string(),
  tactic: z.string(),
  why: z.string(),
});

const responseSchema = z.object({
  score: z.coerce.number(),
  verdict: z.enum(["direct", "mixed", "evasive"]).optional(),
  dimensions: z
    .object({
      specificity: z.coerce.number(),
      directness: z.coerce.number(),
      ownership: z.coerce.number(),
      commitment: z.coerce.number(),
      candour: z.coerce.number(),
      evasion: z.coerce.number(),
      signal: z.coerce.number(),
    })
    .optional(),
  findings: z.array(findingSchema).optional(),
  hiding: z.string().optional(),
  questions: z.array(z.string()).optional(),
  rewrite: z.string().optional(),
});

export interface LlmRequest {
  text: string;
  context?: string;
  heuristic: Analysis;
  apiKey: string;
  baseUrl: string;
  model: string;
  fetchImpl?: typeof fetch;
}

const memory = new Map<string, Analysis>();

export function clearAnalysisCache(): void {
  memory.clear();
}

export function cacheKey(text: string, context?: string): string {
  return createHash("sha256").update(`${context ?? ""}\n${text}`).digest("hex");
}

export function cachedAnalysis(text: string, context?: string): Analysis | undefined {
  return memory.get(cacheKey(text, context));
}

export function rememberAnalysis(text: string, context: string | undefined, analysis: Analysis): void {
  if (memory.size > 200) {
    const first = memory.keys().next().value;
    if (first) memory.delete(first);
  }
  memory.set(cacheKey(text, context), analysis);
}

export async function llmEvaluate(request: LlmRequest): Promise<Analysis | null> {
  const hit = cachedAnalysis(request.text, request.context);
  if (hit && hit.tier === "llm") return { ...hit, threshold: request.heuristic.threshold };
  const fetchImpl = request.fetchImpl ?? fetch;
  const body = {
    model: request.model,
    temperature: 0.1,
    messages: [
      { role: "system", content: RUBRIC },
      {
        role: "user",
        content: JSON.stringify({
          context: request.context ?? null,
          message: request.text,
          heuristic_notes: request.heuristic.findings.map((finding) => ({ tactic: finding.tactic, why: finding.why })),
        }),
      },
    ],
  };
  try {
    const content = await complete(fetchImpl, request, body);
    const parsed = responseSchema.parse(extractJson(content));
    const findings = (parsed.findings ?? [])
      .map((finding) => locate(request.text, finding.quote, finding.tactic, finding.why))
      .filter((finding): finding is NonNullable<typeof finding> => Boolean(finding));
    const score = clampScore(parsed.score);
    const analysis: Analysis = {
      text: request.text,
      score,
      flagged: score >= request.heuristic.threshold,
      threshold: request.heuristic.threshold,
      verdict: parsed.verdict ?? (score >= 60 ? "evasive" : score >= 35 ? "mixed" : "direct"),
      tier: "llm",
      dimensions: {
        specificity: clampScore(parsed.dimensions?.specificity ?? request.heuristic.dimensions.specificity),
        directness: clampScore(parsed.dimensions?.directness ?? request.heuristic.dimensions.directness),
        ownership: clampScore(parsed.dimensions?.ownership ?? request.heuristic.dimensions.ownership),
        commitment: clampScore(parsed.dimensions?.commitment ?? request.heuristic.dimensions.commitment),
        candour: clampScore(parsed.dimensions?.candour ?? request.heuristic.dimensions.candour),
        evasion: clampScore(parsed.dimensions?.evasion ?? score),
        signal: clampScore(parsed.dimensions?.signal ?? 100 - score),
      },
      findings: mergeFindings(request.text, findings),
      hiding: parsed.hiding?.trim() || request.heuristic.hiding,
      questions: (parsed.questions ?? request.heuristic.questions).map((item) => item.trim()).filter(Boolean).slice(0, 5),
      rewrite: parsed.rewrite?.trim() || request.heuristic.rewrite,
      context: request.context,
    };
    rememberAnalysis(request.text, request.context, analysis);
    return analysis;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`LLM tier unavailable, using the structural heuristic (${message}).`);
    return null;
  }
}

const RUBRIC = `You judge workplace messages for evasion, not for vocabulary.
A high score means the writer is avoiding being direct, specific, truthful, or accountable.
A message can be evasive with zero buzzwords. A message can contain jargon and still be direct if it names an owner, a number, a date, and the bad news.

Score 0-100 where 0 is blunt and specific and 100 is pure avoidance.
Dimensions are 0-100. specificity, directness, ownership, commitment, candour, and signal are higher when the writing is better. evasion is higher when the writing dodges.

Tactics, use only these: vagueness, hedge, no_owner, no_commitment, buried_news, deflection, padding.
findings.quote must be an exact substring of the message.
rewrite is this message only, in a direct style: fact first, owner, number, date, bad news in plain words. Do not reuse a stock sentence. Do not invent facts. Where the message hid a fact, use the placeholders [owner], [date], and [number]. hiding names the tactics in this message and what is missing.

Reply with JSON only:
{"score": number, "verdict": "direct"|"mixed"|"evasive", "dimensions": {"specificity": n, "directness": n, "ownership": n, "commitment": n, "candour": n, "evasion": n, "signal": n}, "findings": [{"quote": string, "tactic": string, "why": string}], "hiding": string, "questions": [string], "rewrite": string}`;

async function complete(fetchImpl: typeof fetch, request: LlmRequest, body: Record<string, unknown>): Promise<string> {
  const send = (payload: Record<string, unknown>) =>
    fetchImpl(`${request.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        ...(request.apiKey ? { Authorization: `Bearer ${request.apiKey}` } : {}),
        "Content-Type": "application/json",
        "User-Agent": "corpo-speak/1.0",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000),
    });
  let response = await send({ ...body, response_format: { type: "json_object" } });
  if (response.status === 400) response = await send(body);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string | null } }> };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("empty completion");
  return content;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("model did not return JSON");
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

function locate(text: string, quote: string, tactic: string, why: string) {
  const needle = quote.trim();
  if (!needle) return null;
  const start = text.toLowerCase().indexOf(needle.toLowerCase());
  if (start === -1) return null;
  return {
    text: text.slice(start, start + needle.length),
    start,
    end: start + needle.length,
    tactic: isTactic(tactic) ? tactic : "vagueness",
    why: why.trim() || "Avoids a direct claim.",
  };
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}
