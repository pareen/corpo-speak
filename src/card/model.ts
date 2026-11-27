import type { Item, Tactic } from "../types.js";
import { CorpoError } from "../util.js";

export const MIN_CARD_MESSAGES = 40;
export const MIN_CARD_DAYS = 7;
export const STALE_LISTING_DAYS = 90;

export const TIERS = [
  { id: "musk", label: "Musk-grade direct", minDirectness: 80, maxFlagRate: 0.15 },
  { id: "paypal", label: "PayPal blunt", minDirectness: 68, maxFlagRate: 0.28 },
  { id: "plain", label: "Plain enough", minDirectness: 55, maxFlagRate: 0.4 },
  { id: "mixed", label: "Mixed desk", minDirectness: 40, maxFlagRate: 0.55 },
  { id: "fog", label: "McKinsey fog", minDirectness: 0, maxFlagRate: 1 },
] as const;

export type TierId = (typeof TIERS)[number]["id"];
export type Trend = "up" | "down" | "flat";

const STRENGTHS: Array<{ tactic: Tactic; label: string }> = [
  { tactic: "no_owner", label: "owners named" },
  { tactic: "no_commitment", label: "dates committed" },
  { tactic: "buried_news", label: "bad news up front" },
  { tactic: "hedge", label: "plain commitments" },
  { tactic: "deflection", label: "questions answered" },
  { tactic: "vagueness", label: "concrete language" },
  { tactic: "padding", label: "starts with the point" },
];

export interface CultureStats {
  directness: number;
  flaggedPct: number;
  flagRate: number;
  sampleSize: number;
  periodLabel: string;
  periodFrom: string;
  periodTo: string;
  days: number;
  trend: Trend;
  tierId: TierId;
  tierLabel: string;
  strengths: string[];
}

export function pickTier(directness: number, flagRate: number): { id: TierId; label: string } {
  for (const tier of TIERS) {
    if (directness >= tier.minDirectness && flagRate <= tier.maxFlagRate) {
      return { id: tier.id, label: tier.label };
    }
  }
  return { id: "fog", label: "McKinsey fog" };
}

export function directnessOf(items: Item[]): number {
  if (items.length === 0) return 0;
  const avg = items.reduce((sum, item) => sum + item.score, 0) / items.length;
  return Math.round(100 - avg);
}

export function cultureStats(
  items: Item[],
  range: { from?: number; to?: number; label: string },
  now: number,
): CultureStats {
  if (items.length === 0) {
    throw new CorpoError("No scored messages in this window. A card needs a real sample.");
  }
  const start = range.from ?? Math.min(...items.map((item) => item.timestamp));
  const end = range.to ?? now;
  const days = (end - start) / 86_400_000;
  if (items.length < MIN_CARD_MESSAGES || days < MIN_CARD_DAYS) {
    throw new CorpoError(
      `Need at least ${MIN_CARD_MESSAGES} scored messages across ${MIN_CARD_DAYS} days. This window has ${items.length} messages over ${Math.max(0, Math.floor(days))} days. A small sample cannot carry a public brag.`,
    );
  }
  const flagged = items.filter((item) => item.flagged).length;
  const flagRate = flagged / items.length;
  const directness = directnessOf(items);
  const tier = pickTier(directness, flagRate);
  return {
    directness,
    flaggedPct: Math.round(flagRate * 1000) / 10,
    flagRate,
    sampleSize: items.length,
    periodLabel: range.label,
    periodFrom: new Date(start).toISOString().slice(0, 10),
    periodTo: new Date(end).toISOString().slice(0, 10),
    days: Math.round(days),
    trend: trendOf(items),
    tierId: tier.id,
    tierLabel: tier.label,
    strengths: strengthsOf(items),
  };
}

export function trendOf(items: Item[]): Trend {
  const sorted = [...items].sort((a, b) => a.timestamp - b.timestamp);
  const mid = Math.floor(sorted.length / 2);
  const early = sorted.slice(0, mid);
  const late = sorted.slice(mid);
  if (early.length < 8 || late.length < 8) return "flat";
  const delta = directnessOf(late) - directnessOf(early);
  if (delta >= 4) return "up";
  if (delta <= -4) return "down";
  return "flat";
}

export function strengthsOf(items: Item[]): string[] {
  const rates = STRENGTHS.map((strength) => {
    const hits = items.filter((item) => item.findings.some((finding) => finding.tactic === strength.tactic)).length;
    return { label: strength.label, rate: hits / items.length };
  });
  return rates
    .filter((strength) => strength.rate <= 0.25)
    .sort((a, b) => a.rate - b.rate)
    .slice(0, 3)
    .map((strength) => strength.label);
}

export function rankScore(directness: number, sampleSize: number): number {
  const prior = 40;
  const priorMean = 50;
  return Math.round(((directness * sampleSize + priorMean * prior) / (sampleSize + prior)) * 10) / 10;
}
