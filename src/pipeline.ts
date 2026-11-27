import { analyzeText, type AnalyzeOptions } from "./core/detect.js";
import { channelMayReact } from "./reactions.js";
import { alreadySeen, markSeen } from "./seen.js";
import { loadConfig } from "./config.js";
import type { AnyStore } from "./storage/open.js";
import { NullStore } from "./storage/null-store.js";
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
  context?: string;
}

export interface Decision {
  analysis: Analysis;
  recorded: boolean;
  inserted: boolean;
  react: boolean;
  reason: "empty" | "opted_out" | "below_threshold" | "reactions_disabled" | "duplicate" | "flagged";
}

export async function evaluateMessage(incoming: Incoming, store: AnyStore, options: AnalyzeOptions = {}): Promise<Decision> {
  const text = incoming.text.trim();
  if (!text) {
    const analysis = await analyzeText("", { ...options, useLlm: false });
    return { analysis, recorded: false, inserted: false, react: false, reason: "empty" };
  }
  if (incoming.platform !== "slack" && (await Promise.resolve(store.isOptedOut(incoming.platform, incoming.authorId)))) {
    const analysis = await analyzeText(text, { ...options, useLlm: false });
    return { analysis, recorded: false, inserted: false, react: false, reason: "opted_out" };
  }
  const messageId = incoming.sourceRef || `${incoming.platform}:${incoming.channelId}:${incoming.authorId}:${incoming.timestamp ?? 0}`;
  if (alreadySeen(messageId)) {
    const analysis = await analyzeText(text, { ...options, useLlm: false });
    return { analysis, recorded: false, inserted: false, react: false, reason: "duplicate" };
  }
  const channel = await Promise.resolve(store.getChannel(incoming.platform, incoming.channelId));
  const threshold = options.threshold ?? channel.threshold ?? undefined;
  const analysis = await analyzeText(text, { ...options, threshold, context: incoming.context });
  const saved = await Promise.resolve(store.upsertItem({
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
    findings: analysis.findings,
    rewrite: analysis.rewrite,
    hiding: analysis.hiding,
    questions: analysis.questions,
    verdict: analysis.verdict,
    tier: analysis.tier,
    sourceRef: incoming.sourceRef ?? null,
  }));
  const ephemeral = loadConfig().retention === "none" || store instanceof NullStore;
  markSeen(messageId);
  if (!ephemeral && !saved.inserted) {
    return { analysis, recorded: true, inserted: false, react: false, reason: "duplicate" };
  }
  const recorded = !ephemeral && saved.inserted;
  if (!analysis.flagged) {
    return { analysis, recorded, inserted: recorded, react: false, reason: "below_threshold" };
  }
  const env = options.env ?? process.env;
  if (!channelMayReact(incoming.platform, incoming.channelId, channel.reactionsEnabled, env)) {
    return { analysis, recorded, inserted: recorded, react: false, reason: "reactions_disabled" };
  }
  return { analysis, recorded, inserted: recorded, react: true, reason: "flagged" };
}
