export const CATEGORIES = [
  "buzzword",
  "empty_intensifier",
  "euphemism",
  "passive_deflection",
  "meeting_speak",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const PLATFORMS = ["slack", "telegram", "document", "cli", "mcp"] as const;

export type Platform = (typeof PLATFORMS)[number];

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function categoryLabel(category: Category): string {
  switch (category) {
    case "buzzword":
      return "buzzword";
    case "empty_intensifier":
      return "empty intensifier";
    case "euphemism":
      return "euphemism";
    case "passive_deflection":
      return "passive deflection";
    case "meeting_speak":
      return "meeting-speak";
  }
}

export interface FlaggedPhrase {
  phrase: string;
  canonical: string;
  category: Category;
  start: number;
  end: number;
  weight: number;
  plain: string;
}

export interface ScoreComponents {
  heaviness: number;
  coverage: number;
  stack: number;
}

export interface Analysis {
  text: string;
  score: number;
  rulesScore: number;
  flagged: boolean;
  threshold: number;
  phrases: FlaggedPhrase[];
  translation: string;
  tier: "rules" | "llm";
  components: ScoreComponents;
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
  phrases: FlaggedPhrase[];
  translation: string;
  tier: "rules" | "llm";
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
  phrases: FlaggedPhrase[];
  translation: string;
  tier: "rules" | "llm";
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
