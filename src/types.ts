export const TACTICS = [
  "vagueness",
  "hedge",
  "no_owner",
  "no_commitment",
  "buried_news",
  "deflection",
  "padding",
] as const;

export type Tactic = (typeof TACTICS)[number];

export const PLATFORMS = ["slack", "telegram", "document", "cli", "mcp"] as const;

export type Platform = (typeof PLATFORMS)[number];

export type Verdict = "direct" | "mixed" | "evasive";

export function isTactic(value: string): value is Tactic {
  return (TACTICS as readonly string[]).includes(value);
}

export function tacticLabel(tactic: Tactic): string {
  switch (tactic) {
    case "vagueness":
      return "stays abstract";
    case "hedge":
      return "hedges the commitment";
    case "no_owner":
      return "avoids ownership";
    case "no_commitment":
      return "names no date or number";
    case "buried_news":
      return "buries the bad news";
    case "deflection":
      return "answers a different question";
    case "padding":
      return "pads instead of deciding";
  }
}

export function patternLabel(tactic: Tactic): string {
  switch (tactic) {
    case "no_owner":
      return "mostly avoids ownership";
    case "hedge":
    case "no_commitment":
      return "hedges commitments";
    case "buried_news":
      return "buries bad news";
    case "vagueness":
      return "stays abstract";
    case "deflection":
      return "dodges the question";
    case "padding":
      return "pads instead of deciding";
  }
}

export interface Finding {
  text: string;
  start: number;
  end: number;
  tactic: Tactic;
  why: string;
}

export interface Dimensions {
  specificity: number;
  directness: number;
  ownership: number;
  commitment: number;
  candour: number;
  evasion: number;
  signal: number;
}

export interface Analysis {
  text: string;
  score: number;
  flagged: boolean;
  threshold: number;
  verdict: Verdict;
  tier: "llm" | "heuristic";
  dimensions: Dimensions;
  findings: Finding[];
  hiding: string;
  questions: string[];
  rewrite: string;
  context?: string;
}

export interface Item {
  id: number;
  platform: Platform;
  channelId: string;
  channelName: string;
  authorId: string;
  authorName: string;
  timestamp: number;
  text: string;
  score: number;
  flagged: boolean;
  threshold: number;
  findings: Finding[];
  rewrite: string;
  hiding: string;
  questions: string[];
  verdict: Verdict;
  tier: "llm" | "heuristic";
  sourceRef: string | null;
}

export interface NewItem {
  platform: Platform;
  channelId: string;
  channelName: string;
  authorId: string;
  authorName: string;
  timestamp: number;
  text: string;
  score: number;
  flagged: boolean;
  threshold: number;
  findings: Finding[];
  rewrite: string;
  hiding: string;
  questions: string[];
  verdict: Verdict;
  tier: "llm" | "heuristic";
  sourceRef?: string | null;
}

export interface ItemFilter {
  platform?: string;
  channel?: string;
  person?: string;
  from?: number;
  to?: number;
  includeOptedOut?: boolean;
}

export interface ChannelSetting {
  platform: string;
  channelId: string;
  reactionsEnabled: boolean;
  threshold: number | null;
}
