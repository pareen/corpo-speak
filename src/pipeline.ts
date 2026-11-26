import { analyzeText, type AnalyzeOptions } from "./core/detect.js";
import type { Store } from "./storage/db.js";
import type { Analysis, Platform } from "./types.js";

export interface Incoming {
  platform: Platform;
  channelId: string;
  channelName: string;
  authorId: string;
  authorName: string;
  text: string;
  timestamp?: number;
  sourceRef?: string | null;
}

export interface Decision {
  analysis: Analysis;
  recorded: boolean;
  inserted: boolean;
  react: boolean;
  reason: "empty" | "opted_out" | "below_threshold" | "reactions_disabled" | "duplicate" | "flagged";
}

export async function evaluateMessage(incoming: Incoming, store: Store, options: AnalyzeOptions = {}): Promise<Decision> {
  const text = incoming.text.trim();
  if (!text) {
    const analysis = await analyzeText("", { ...options, useLlm: false });
    return { analysis, recorded: false, inserted: false, react: false, reason: "empty" };
  }
  if (store.isOptedOut(incoming.platform, incoming.authorId)) {
    const analysis = await analyzeText(text, { ...options, useLlm: false });
    return { analysis, recorded: false, inserted: false, react: false, reason: "opted_out" };
  }
  const channel = store.getChannel(incoming.platform, incoming.channelId);
  const threshold = options.threshold ?? channel.threshold ?? undefined;
  const analysis = await analyzeText(text, { ...options, threshold });
  const saved = store.upsertItem({
    platform: incoming.platform,
    channelId: incoming.channelId,
    channelName: incoming.channelName,
    authorId: incoming.authorId,
    authorName: incoming.authorName,
    timestamp: incoming.timestamp ?? Date.now(),
    text,
    score: analysis.score,
    flagged: analysis.flagged,
    threshold: analysis.threshold,
    phrases: analysis.phrases,
    translation: analysis.translation,
    tier: analysis.tier,
    sourceRef: incoming.sourceRef ?? null,
  });
  if (!saved.inserted) {
    return { analysis, recorded: true, inserted: false, react: false, reason: "duplicate" };
  }
  if (!analysis.flagged) {
    return { analysis, recorded: true, inserted: true, react: false, reason: "below_threshold" };
  }
  if (!channel.reactionsEnabled) {
    return { analysis, recorded: true, inserted: true, react: false, reason: "reactions_disabled" };
  }
  return { analysis, recorded: true, inserted: true, react: true, reason: "flagged" };
}
