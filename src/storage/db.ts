import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { loadConfig } from "../config.js";
import { forStorage } from "./retain.js";
import { CorpoError } from "../util.js";
import type { ChannelSetting, Finding, Item, ItemFilter, NewItem, Platform, Verdict } from "../types.js";
import { isTactic } from "../types.js";
import { likePrefix } from "../util.js";

interface ItemRow {
  id: number;
  platform: string;
  channel_id: string;
  channel_name: string;
  author_id: string;
  author_name: string;
  timestamp: number;
  text: string;
  score: number;
  flagged: number;
  threshold: number;
  phrases_json: string;
  translation: string;
  tier: string;
  source_ref: string | null;
}

export class Store {
  private readonly db: DatabaseSync;

  constructor(filePath: string) {
    if (filePath !== ":memory:") {
      mkdirSync(path.dirname(filePath), { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec("PRAGMA busy_timeout = 5000;");
    try {
      this.db.exec("PRAGMA journal_mode = WAL;");
    } catch {
      // :memory: databases reject WAL on some builds. The default journal is fine there.
    }
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS scored_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        platform TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        timestamp INTEGER NOT NULL,
        text TEXT NOT NULL,
        score INTEGER NOT NULL,
        flagged INTEGER NOT NULL,
        threshold INTEGER NOT NULL,
        phrases_json TEXT NOT NULL,
        translation TEXT NOT NULL,
        tier TEXT NOT NULL,
        source_ref TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_scored_time ON scored_items(timestamp);
      CREATE INDEX IF NOT EXISTS idx_scored_author ON scored_items(platform, author_id);
      CREATE INDEX IF NOT EXISTS idx_scored_source ON scored_items(platform, source_ref);
      CREATE TABLE IF NOT EXISTS channel_settings (
        platform TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        reactions_enabled INTEGER NOT NULL DEFAULT 0,
        threshold INTEGER,
        PRIMARY KEY (platform, channel_id)
      );
      CREATE TABLE IF NOT EXISTS opt_outs (
        platform TEXT NOT NULL,
        author_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (platform, author_id)
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS seen_events (
        id TEXT PRIMARY KEY,
        seen_at INTEGER NOT NULL
      );
    `);
  }

  close(): void {
    this.db.close();
  }

  countItems(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS count FROM scored_items").get() as { count: number };
    return Number(row.count);
  }

  upsertItem(item: NewItem): { id: number; inserted: boolean } {
    const config = loadConfig();
    const stored = forStorage(item, config.retention);
    if (!stored) return { id: 0, inserted: true };
    if (config.retentionDays > 0) {
      const cutoff = Date.now() - config.retentionDays * 24 * 60 * 60 * 1000;
      this.db.prepare("DELETE FROM scored_items WHERE timestamp < ?").run(cutoff);
    }
    const existing = stored.sourceRef
      ? (this.db
          .prepare("SELECT id FROM scored_items WHERE platform = $platform AND source_ref = $ref")
          .get({ $platform: stored.platform, $ref: stored.sourceRef }) as { id: number } | undefined)
      : undefined;
    const values = [
      stored.platform,
      stored.channelId,
      stored.channelName,
      stored.authorId,
      stored.authorName,
      stored.timestamp,
      stored.text,
      stored.score,
      stored.flagged ? 1 : 0,
      stored.threshold,
      JSON.stringify({ findings: stored.findings, hiding: stored.hiding, questions: stored.questions, verdict: stored.verdict }),
      stored.rewrite,
      stored.tier,
      stored.sourceRef ?? null,
    ];
    if (existing) {
      this.db
        .prepare(
          `UPDATE scored_items SET
            platform = ?, channel_id = ?, channel_name = ?, author_id = ?, author_name = ?,
            timestamp = ?, text = ?, score = ?, flagged = ?, threshold = ?, phrases_json = ?,
            translation = ?, tier = ?, source_ref = ?
          WHERE id = ?`,
        )
        .run(...values, existing.id);
      return { id: existing.id, inserted: false };
    }
    const result = this.db
      .prepare(
        `INSERT INTO scored_items (
          platform, channel_id, channel_name, author_id, author_name, timestamp, text,
          score, flagged, threshold, phrases_json, translation, tier, source_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(...values);
    return { id: Number(result.lastInsertRowid), inserted: true };
  }

  deleteBySourcePrefix(platform: string, prefix: string): number {
    const result = this.db
      .prepare("DELETE FROM scored_items WHERE platform = ? AND source_ref LIKE ? ESCAPE '\\'")
      .run(platform, likePrefix(prefix));
    return Number(result.changes);
  }

  deleteSeed(): number {
    const result = this.db.prepare("DELETE FROM scored_items WHERE source_ref LIKE 'seed:%'").run();
    return Number(result.changes);
  }

  reset(): void {
    this.db.exec("DELETE FROM scored_items; DELETE FROM channel_settings; DELETE FROM opt_outs; DELETE FROM meta; DELETE FROM seen_events;");
  }

  /** True the first time this id is stored. A repeat is a duplicate across processes. */
  claimEvent(id: string, now = Date.now()): { fresh: boolean } {
    const cutoff = now - 7 * 24 * 60 * 60 * 1000;
    this.db.prepare("DELETE FROM seen_events WHERE seen_at < ?").run(cutoff);
    const result = this.db.prepare("INSERT INTO seen_events (id, seen_at) VALUES (?, ?) ON CONFLICT(id) DO NOTHING").run(id, now);
    return { fresh: Number(result.changes) === 1 };
  }

  listItems(filter: ItemFilter = {}): Item[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM scored_items
         WHERE (? IS NULL OR platform = ?)
           AND (? IS NULL OR timestamp >= ?)
           AND (? IS NULL OR timestamp <= ?)
           AND (
             ? IS NULL
             OR channel_id = ?
             OR lower(channel_name) = lower(?)
             OR lower(channel_name) = lower('#' || ?)
           )
           AND (
             ? IS NULL
             OR author_id = ?
             OR lower(author_name) LIKE '%' || lower(?) || '%' ESCAPE '\\'
           )
           AND (
             ? = 1
             OR NOT EXISTS (
               SELECT 1 FROM opt_outs
               WHERE opt_outs.platform = scored_items.platform
                 AND opt_outs.author_id = scored_items.author_id
             )
           )
         ORDER BY timestamp ASC, id ASC`,
      )
      .all(
        filter.platform ?? null,
        filter.platform ?? null,
        filter.from ?? null,
        filter.from ?? null,
        filter.to ?? null,
        filter.to ?? null,
        filter.channel ?? null,
        filter.channel ?? null,
        filter.channel ?? null,
        filter.channel ?? null,
        filter.person ?? null,
        filter.person ?? null,
        escapeLike(filter.person),
        filter.includeOptedOut ? 1 : 0,
      ) as unknown as ItemRow[];
    return rows.map(mapItem);
  }

  getChannel(platform: string, channelId: string): ChannelSetting {
    const row = this.db
      .prepare("SELECT reactions_enabled, threshold FROM channel_settings WHERE platform = ? AND channel_id = ?")
      .get(platform, channelId) as { reactions_enabled: number; threshold: number | null } | undefined;
    return {
      platform,
      channelId,
      reactionsEnabled: row ? row.reactions_enabled === 1 : true,
      threshold: row?.threshold ?? null,
    };
  }

  setReactions(platform: string, channelId: string, enabled: boolean): void {
    this.db
      .prepare(
        `INSERT INTO channel_settings (platform, channel_id, reactions_enabled, threshold)
         VALUES (?, ?, ?, NULL)
         ON CONFLICT(platform, channel_id) DO UPDATE SET reactions_enabled = excluded.reactions_enabled`,
      )
      .run(platform, channelId, enabled ? 1 : 0);
  }

  setChannelThreshold(platform: string, channelId: string, threshold: number | null): void {
    this.db
      .prepare(
        `INSERT INTO channel_settings (platform, channel_id, reactions_enabled, threshold)
         VALUES (?, ?, 0, ?)
         ON CONFLICT(platform, channel_id) DO UPDATE SET threshold = excluded.threshold`,
      )
      .run(platform, channelId, threshold);
  }

  isOptedOut(platform: string, authorId: string): boolean {
    if (platform === "slack") return false;
    const row = this.db
      .prepare("SELECT 1 AS present FROM opt_outs WHERE platform = ? AND author_id = ?")
      .get(platform, authorId) as { present: number } | undefined;
    return Boolean(row);
  }

  optOut(platform: string, authorId: string, now = Date.now()): void {
    if (platform === "slack") {
      throw new CorpoError("Slack has no personal opt-out. Turn reactions off for the channel.");
    }
    this.db.prepare("DELETE FROM scored_items WHERE platform = ? AND author_id = ?").run(platform, authorId);
    this.db
      .prepare("INSERT INTO opt_outs (platform, author_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .run(platform, authorId, now);
  }

  optIn(platform: string, authorId: string): void {
    this.db.prepare("DELETE FROM opt_outs WHERE platform = ? AND author_id = ?").run(platform, authorId);
  }

  getMeta(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.db
      .prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(key, value);
  }
}

function escapeLike(value: string | undefined): string | null {
  if (!value) return null;
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function mapItem(row: ItemRow): Item {
  return {
    id: row.id,
    platform: row.platform as Platform,
    channelId: row.channel_id,
    channelName: row.channel_name,
    authorId: row.author_id,
    authorName: row.author_name,
    timestamp: row.timestamp,
    text: row.text,
    score: row.score,
    flagged: row.flagged === 1,
    threshold: row.threshold,
    ...unpack(row.phrases_json, row.translation),
    tier: row.tier === "llm" ? "llm" : "heuristic",
    sourceRef: row.source_ref,
  };
}

function unpack(json: string, rewrite: string): Pick<Item, "findings" | "rewrite" | "hiding" | "questions" | "verdict"> {
  try {
    const parsed = JSON.parse(json) as { findings?: Finding[]; hiding?: string; questions?: string[]; verdict?: Verdict };
    const findings = (parsed.findings ?? []).filter(
      (finding) => finding && typeof finding.text === "string" && typeof finding.start === "number" && isTactic(finding.tactic),
    );
    return {
      findings,
      rewrite,
      hiding: parsed.hiding ?? "",
      questions: parsed.questions ?? [],
      verdict: parsed.verdict === "direct" || parsed.verdict === "mixed" || parsed.verdict === "evasive" ? parsed.verdict : "mixed",
    };
  } catch {
    return { findings: [], rewrite, hiding: "", questions: [], verdict: "mixed" };
  }
}

const openStores = new Map<string, Store>();

export function openStore(filePath?: string): Store {
  if (filePath) return remember(filePath);
  const config = loadConfig();
  if (config.storage === "sqlite" && !config.dbPath) {
    throw new CorpoError("CORPO_STORAGE=sqlite needs CORPO_DB_PATH.");
  }
  if (!config.dbPath || config.storage === "none" || config.storage === "postgres") {
    throw new CorpoError("No SQLite path is configured. Use openDatabase().");
  }
  return remember(config.dbPath);
}

function remember(filePath: string): Store {
  if (filePath === ":memory:") return new Store(filePath);
  const existing = openStores.get(filePath);
  if (existing) return existing;
  const store = new Store(filePath);
  openStores.set(filePath, store);
  return store;
}

export function closeStores(): void {
  for (const store of openStores.values()) store.close();
  openStores.clear();
}
