import { loadConfig } from "../config.js";
import type { Analysis, Category, FlaggedPhrase } from "../types.js";
import { clamp } from "../util.js";
import { loadLexicon, resolveLexiconPath, type Lexicon } from "./lexicon.js";
import { llmAnalyze, lookupForm } from "./llm.js";
import { computeScore, findMatches, type Match } from "./score.js";
import { translateWithRules } from "./translate.js";

export interface AnalyzeOptions {
  threshold?: number;
  useLlm?: boolean;
  lexicon?: Lexicon;
  lexiconPath?: string;
  fetchImpl?: typeof fetch;
}

export async function analyzeText(text: string, options: AnalyzeOptions = {}): Promise<Analysis> {
  const config = loadConfig();
  const threshold = options.threshold ?? config.threshold;
  const lexicon = options.lexicon ?? loadLexicon(resolveLexiconPath(options.lexiconPath));
  const rules = findMatches(text, lexicon);
  const rulesScore = computeScore(text, rules);
  const rulesTranslation = translateWithRules(text, rules);

  let phrases = rules.map(toPhrase);
  let score = rulesScore.score;
  let translation = rulesTranslation;
  let tier: Analysis["tier"] = "rules";

  const wantLlm = options.useLlm !== false && Boolean(config.llmApiKey);
  if (wantLlm && config.llmApiKey) {
    const llm = await llmAnalyze({
      text,
      rules,
      apiKey: config.llmApiKey,
      baseUrl: config.llmBaseUrl,
      model: config.llmModel,
      fetchImpl: options.fetchImpl,
    });
    if (llm) {
      tier = "llm";
      const blended = Math.round(rulesScore.score * 0.4 + llm.score * 0.6);
      score = clamp(Math.max(blended, Math.round(rulesScore.score * 0.85)), 0, 100);
      if (llm.translation) translation = llm.translation;
      phrases = mergePhrases(text, phrases, llm.phrases, lexicon);
    }
  }

  return {
    text,
    score,
    rulesScore: rulesScore.score,
    flagged: score >= threshold,
    threshold,
    phrases,
    translation,
    tier,
    components: rulesScore.components,
  };
}

function toPhrase(match: Match): FlaggedPhrase {
  return {
    phrase: match.text,
    canonical: match.canonical,
    category: match.category,
    start: match.start,
    end: match.end,
    weight: match.weight,
    plain: match.plain,
  };
}

function mergePhrases(
  text: string,
  rules: FlaggedPhrase[],
  extra: Array<{ phrase: string; category: Category }>,
  lexicon: Lexicon,
): FlaggedPhrase[] {
  const merged = [...rules];
  const haystack = text.toLowerCase();
  for (const hit of extra) {
    const needle = hit.phrase.toLowerCase();
    let from = 0;
    while (from < haystack.length) {
      const start = haystack.indexOf(needle, from);
      if (start === -1) break;
      const end = start + hit.phrase.length;
      const overlaps = merged.some((phrase) => start < phrase.end && phrase.start < end);
      if (!overlaps) {
        const known = lookupForm(lexicon, text.slice(start, end));
        merged.push({
          phrase: text.slice(start, end),
          canonical: known?.canonical ?? hit.phrase.toLowerCase(),
          category: known?.category ?? hit.category,
          start,
          end,
          weight: known?.weight ?? 10,
          plain: known?.plain ?? "jargon",
        });
        break;
      }
      from = start + 1;
    }
  }
  merged.sort((a, b) => a.start - b.start);
  return merged;
}
