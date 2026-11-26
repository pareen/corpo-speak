import { z } from "zod";
import type { Lexicon } from "./lexicon.js";
import type { Match } from "./score.js";
import { isCategory, type Category } from "../types.js";
import { log } from "../util.js";

export interface LlmHit {
  phrase: string;
  category: Category;
}

export interface LlmResult {
  score: number;
  translation?: string;
  phrases: LlmHit[];
}

const responseSchema = z.object({
  score: z.coerce.number(),
  translation: z.string().optional(),
  phrases: z
    .array(
      z.object({
        phrase: z.string(),
        category: z.string().optional(),
      }),
    )
    .optional(),
});

export interface LlmRequest {
  text: string;
  rules: Match[];
  apiKey: string;
  baseUrl: string;
  model: string;
  fetchImpl?: typeof fetch;
}

export async function llmAnalyze(request: LlmRequest): Promise<LlmResult | null> {
  const fetchImpl = request.fetchImpl ?? fetch;
  const body = {
    model: request.model,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content:
          "You detect corporate jargon, sometimes called corpo speak, in workplace writing. " +
          "Reply with JSON only: {\"score\": number 0-100, \"translation\": string, \"phrases\": [{\"phrase\": string, \"category\": string}]}. " +
          "Score how saturated the text is with jargon, not how you feel about the author. " +
          "translation is one or two plain sentences saying what the writer actually means, with no jargon left in it. " +
          "phrases are exact substrings of the input. category is one of buzzword, empty_intensifier, euphemism, passive_deflection, meeting_speak.",
      },
      {
        role: "user",
        content: JSON.stringify({
          text: request.text,
          rule_hits: request.rules.map((match) => ({
            phrase: match.text,
            category: match.category,
            plain: match.plain,
          })),
        }),
      },
    ],
  };

  try {
    const content = await complete(fetchImpl, request, body);
    const parsed = responseSchema.parse(extractJson(content));
    if (!Number.isFinite(parsed.score)) return null;
    const phrases: LlmHit[] = [];
    for (const phrase of parsed.phrases ?? []) {
      const text = phrase.phrase.trim();
      if (!text || !request.text.toLowerCase().includes(text.toLowerCase())) continue;
      const category = phrase.category && isCategory(phrase.category) ? phrase.category : "buzzword";
      phrases.push({ phrase: text, category });
    }
    return {
      score: Math.max(0, Math.min(100, parsed.score)),
      translation: parsed.translation?.trim() || undefined,
      phrases,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`LLM tier unavailable, using the rules scorer (${message}).`);
    return null;
  }
}

async function complete(
  fetchImpl: typeof fetch,
  request: LlmRequest,
  body: Record<string, unknown>,
): Promise<string> {
  const send = async (payload: Record<string, unknown>) => {
    const response = await fetchImpl(`${request.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${request.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "corpo-speak/1.0",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    return response;
  };

  let response = await send({ ...body, response_format: { type: "json_object" } });
  if (response.status === 400) {
    response = await send(body);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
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

export function lookupForm(lexicon: Lexicon, phrase: string): { canonical: string; plain: string; weight: number; category: Category } | null {
  const needle = phrase.trim().toLowerCase();
  for (const entry of lexicon.phrases) {
    for (const form of entry.forms) {
      if (form.text.toLowerCase() === needle) {
        return { canonical: entry.id, plain: form.plain, weight: entry.weight, category: entry.category };
      }
    }
  }
  return null;
}
