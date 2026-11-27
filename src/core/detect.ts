import { loadConfig } from "../config.js";
import type { Analysis } from "../types.js";
import { evaluateHeuristic, wordCount } from "./heuristic.js";
import { cachedAnalysis, llmEvaluate, rememberAnalysis } from "./llm.js";

export interface AnalyzeOptions {
  threshold?: number;
  useLlm?: boolean;
  context?: string;
  fetchImpl?: typeof fetch;
  prefilter?: boolean;
  env?: NodeJS.ProcessEnv;
}

/**
 * High score means the message avoids being direct.
 * The LLM is the real judge. The heuristic is a structural backup:
 * missing owner, date, and number; passive constructions; hedge density;
 * and whether a reply answers the question in context.
 */
export async function analyzeText(text: string, options: AnalyzeOptions = {}): Promise<Analysis> {
  const config = loadConfig(options.env);
  const threshold = options.threshold ?? config.threshold;
  const cached = cachedAnalysis(text, options.context);
  if (cached) return { ...cached, threshold, flagged: cached.score >= threshold };

  const heuristic = evaluateHeuristic(text, { threshold, context: options.context });
  const words = wordCount(text);
  const skipForLength = words < 8 && !options.context;
  const clearlyDirect = heuristic.score < 25 && heuristic.dimensions.specificity >= 50 && heuristic.dimensions.ownership >= 70;
  const prefilter = options.prefilter ?? config.llmPrefilter;
  const canCallModel = Boolean(config.llmApiKey) || config.llmExplicitBase;
  const wantLlm = options.useLlm !== false && canCallModel && !skipForLength && !(prefilter && clearlyDirect);

  if (!wantLlm) {
    rememberAnalysis(text, options.context, heuristic);
    return heuristic;
  }

  const llm = await llmEvaluate({
    text,
    context: options.context,
    heuristic,
    apiKey: config.llmApiKey ?? "",
    baseUrl: config.llmBaseUrl,
    model: config.llmModel,
    fetchImpl: options.fetchImpl,
  });
  if (!llm) return heuristic;
  const score = heuristic.score >= 70 ? Math.max(llm.score, Math.round(heuristic.score * 0.75)) : llm.score;
  const merged: Analysis = {
    ...llm,
    score,
    flagged: score >= threshold,
    threshold,
    verdict: score >= 60 ? "evasive" : score >= 35 ? "mixed" : "direct",
    findings: llm.findings.length > 0 ? llm.findings : heuristic.findings,
  };
  rememberAnalysis(text, options.context, merged);
  return merged;
}
