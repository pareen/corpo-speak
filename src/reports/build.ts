import type { Finding, Item, ItemFilter, Tactic } from "../types.js";
import { patternLabel, tacticLabel } from "../types.js";

export interface TacticCount {
  tactic: Tactic;
  label: string;
  count: number;
}

export interface Example {
  text: string;
  rewrite: string;
  hiding: string;
  score: number;
  findings: Finding[];
  authorName: string;
  authorId: string;
  platform: string;
  channelName: string;
  timestamp: number;
}

export interface TrendPoint {
  bucket: string;
  start: number;
  avgScore: number;
  count: number;
  flagged: number;
}

export interface PersonStats {
  authorId: string;
  authorName: string;
  platforms: string[];
  channels: string[];
  count: number;
  flagged: number;
  flagRate: number;
  avgScore: number;
  load: number;
  pattern: string;
  topTactics: TacticCount[];
  worst: Example[];
  trend: TrendPoint[];
}

export interface Report {
  generatedAt: string;
  filter: ItemFilter;
  filterLabel: string;
  threshold: number;
  totals: {
    messages: number;
    flagged: number;
    flagRate: number;
    avgScore: number;
    people: number;
    load: number;
  };
  people: PersonStats[];
  tactics: TacticCount[];
  trend: TrendPoint[];
  worst: Example[];
}

export function buildReport(items: Item[], options: { filter?: ItemFilter; threshold: number; generatedAt?: string }): Report {
  const filter = options.filter ?? {};
  const grouped = new Map<string, Item[]>();
  for (const item of items) {
    const key = item.authorName.trim().toLowerCase() || `${item.platform}:${item.authorId}`;
    const list = grouped.get(key);
    if (list) list.push(item);
    else grouped.set(key, [item]);
  }

  const people = [...grouped.values()].map((group) => personStats(group)).sort(comparePeople);
  const tacticMap = new Map<Tactic, TacticCount>();
  for (const item of items) countTactics(tacticMap, item.findings);
  const tactics = [...tacticMap.values()].sort(compareTactics).slice(0, 12);
  const timestamps = items.map((item) => item.timestamp);
  const trend =
    timestamps.length === 0
      ? []
      : fillWeeks(bucketItems(items), Math.min(...timestamps), Math.max(...timestamps));
  const flagged = items.filter((item) => item.flagged).length;
  const load = items.reduce((sum, item) => sum + item.score, 0);
  return {
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    filter,
    filterLabel: describeFilter(filter),
    threshold: options.threshold,
    totals: {
      messages: items.length,
      flagged,
      flagRate: items.length === 0 ? 0 : flagged / items.length,
      avgScore: items.length === 0 ? 0 : load / items.length,
      people: people.length,
      load,
    },
    people,
    tactics,
    trend,
    worst: [...items].sort(compareExamples).slice(0, 5).map(toExample),
  };
}

function personStats(items: Item[]): PersonStats {
  const first = items[0] as Item;
  const flagged = items.filter((item) => item.flagged).length;
  const load = items.reduce((sum, item) => sum + item.score, 0);
  const tacticMap = new Map<Tactic, TacticCount>();
  for (const item of items) countTactics(tacticMap, item.findings);
  const topTactics = [...tacticMap.values()].sort(compareTactics).slice(0, 5);
  const timestamps = items.map((item) => item.timestamp);
  const latest = [...items].sort((a, b) => a.timestamp - b.timestamp).at(-1) ?? first;
  return {
    authorId: latest.authorId,
    authorName: latest.authorName,
    platforms: unique(items.map((item) => item.platform)),
    channels: unique(items.map((item) => item.channelName)),
    count: items.length,
    flagged,
    flagRate: flagged / items.length,
    avgScore: load / items.length,
    load,
    pattern: topTactics[0] ? patternLabel(topTactics[0].tactic) : "no strong pattern",
    topTactics,
    worst: [...items].sort(compareExamples).slice(0, 3).map(toExample),
    trend: fillWeeks(bucketItems(items), Math.min(...timestamps), Math.max(...timestamps)),
  };
}

function countTactics(map: Map<Tactic, TacticCount>, findings: Finding[]): void {
  const seen = new Set<Tactic>();
  for (const finding of findings) {
    if (seen.has(finding.tactic)) continue;
    seen.add(finding.tactic);
    const current = map.get(finding.tactic);
    if (current) current.count += 1;
    else map.set(finding.tactic, { tactic: finding.tactic, label: tacticLabel(finding.tactic), count: 1 });
  }
}

function bucketItems(items: Item[]): Map<number, { score: number; flagged: number; count: number }> {
  const buckets = new Map<number, { score: number; flagged: number; count: number }>();
  for (const item of items) {
    const start = weekStart(item.timestamp);
    const bucket = buckets.get(start) ?? { score: 0, flagged: 0, count: 0 };
    bucket.score += item.score;
    bucket.flagged += item.flagged ? 1 : 0;
    bucket.count += 1;
    buckets.set(start, bucket);
  }
  return buckets;
}

export function fillWeeks(
  buckets: Map<number, { score: number; flagged: number; count: number }>,
  min: number,
  max: number,
): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (let cursor = weekStart(min); cursor <= weekStart(max); cursor += 7 * 24 * 60 * 60 * 1000) {
    const bucket = buckets.get(cursor);
    points.push({
      bucket: weekLabel(cursor),
      start: cursor,
      avgScore: bucket && bucket.count > 0 ? bucket.score / bucket.count : 0,
      count: bucket?.count ?? 0,
      flagged: bucket?.flagged ?? 0,
    });
  }
  return points;
}

export function weekStart(timestamp: number): number {
  const date = new Date(timestamp);
  const day = date.getUTCDay();
  const mondayOffset = (day + 6) % 7;
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - mondayOffset);
}

function weekLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

function toExample(item: Item): Example {
  return {
    text: item.text,
    rewrite: item.rewrite,
    hiding: item.hiding,
    score: item.score,
    findings: item.findings,
    authorName: item.authorName,
    authorId: item.authorId,
    platform: item.platform,
    channelName: item.channelName,
    timestamp: item.timestamp,
  };
}

function comparePeople(a: PersonStats, b: PersonStats): number {
  if (b.load !== a.load) return b.load - a.load;
  if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
  return a.authorName.localeCompare(b.authorName);
}

function compareTactics(a: TacticCount, b: TacticCount): number {
  if (b.count !== a.count) return b.count - a.count;
  return a.label.localeCompare(b.label);
}

function compareExamples(a: Item, b: Item): number {
  if (b.score !== a.score) return b.score - a.score;
  return b.timestamp - a.timestamp;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function describeFilter(filter: ItemFilter): string {
  const parts: string[] = [];
  parts.push(filter.platform ? filter.platform : "all platforms");
  if (filter.channel) parts.push(filter.channel);
  if (filter.person) parts.push(filter.person);
  if (filter.from || filter.to) {
    const from = filter.from ? new Date(filter.from).toISOString().slice(0, 10) : "the start";
    const to = filter.to ? new Date(filter.to).toISOString().slice(0, 10) : "now";
    parts.push(`${from} to ${to}`);
  } else {
    parts.push("all time");
  }
  return parts.join(" · ");
}
