import pg from "pg";
import type { ChannelSetting, Finding, Item, ItemFilter, NewItem, Platform, Verdict } from "../types.js";
import { isTactic } from "../types.js";
import { loadConfig } from "../config.js";
import { forStorage } from "./retain.js";
import { CorpoError, likePrefix } from "../util.js";

export class PostgresStore {
  constructor(private readonly pool: pg.Pool) {}

  static async connect(connectionString: string): Promise<PostgresStore> {
    const pool = new pg.Pool({ connectionString, max: 3 });
    const store = new PostgresStore(pool);
    await store.pool.query(`
      CREATE TABLE IF NOT EXISTS scored_items (
        id SERIAL PRIMARY KEY,
        platform TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        channel_name TEXT NOT NULL,
        author_id TEXT NOT NULL,
        author_name TEXT NOT NULL,
        timestamp BIGINT NOT NULL,
        text TEXT NOT NULL,
        score INTEGER NOT NULL,
        flagged INTEGER NOT NULL,
        threshold INTEGER NOT NULL,
        phrases_json TEXT NOT NULL,
        translation TEXT NOT NULL,
        tier TEXT NOT NULL,
        source_ref TEXT
      );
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
        created_at BIGINT NOT NULL,
        PRIMARY KEY (platform, author_id)
      );
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS seen_events (
        id TEXT PRIMARY KEY,
        seen_at BIGINT NOT NULL
      );
    `);
    return store;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async countItems(): Promise<number> {
    const result = await this.pool.query("SELECT COUNT(*)::int AS count FROM scored_items");
    return Number(result.rows[0].count);
  }

  async upsertItem(item: NewItem): Promise<{ id: number; inserted: boolean }> {
    const config = loadConfig();
    const stored = forStorage(item, config.retention);
    if (!stored) return { id: 0, inserted: true };
    if (config.retentionDays > 0) {
      const cutoff = Date.now() - config.retentionDays * 24 * 60 * 60 * 1000;
      await this.pool.query("DELETE FROM scored_items WHERE timestamp < $1", [cutoff]);
    }
    const payload = JSON.stringify({ findings: stored.findings, hiding: stored.hiding, questions: stored.questions, verdict: stored.verdict });
    if (stored.sourceRef) {
      const existing = await this.pool.query("SELECT id FROM scored_items WHERE platform = $1 AND source_ref = $2", [stored.platform, stored.sourceRef]);
      if (existing.rows[0]) {
        await this.pool.query(
          `UPDATE scored_items SET channel_id=$1, channel_name=$2, author_id=$3, author_name=$4, timestamp=$5, text=$6, score=$7, flagged=$8, threshold=$9, phrases_json=$10, translation=$11, tier=$12 WHERE id=$13`,
          [stored.channelId, stored.channelName, stored.authorId, stored.authorName, stored.timestamp, stored.text, stored.score, stored.flagged ? 1 : 0, stored.threshold, payload, stored.rewrite, stored.tier, existing.rows[0].id],
        );
        return { id: Number(existing.rows[0].id), inserted: false };
      }
    }
    const inserted = await this.pool.query(
      `INSERT INTO scored_items (platform, channel_id, channel_name, author_id, author_name, timestamp, text, score, flagged, threshold, phrases_json, translation, tier, source_ref)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      [stored.platform, stored.channelId, stored.channelName, stored.authorId, stored.authorName, stored.timestamp, stored.text, stored.score, stored.flagged ? 1 : 0, stored.threshold, payload, stored.rewrite, stored.tier, stored.sourceRef ?? null],
    );
    return { id: Number(inserted.rows[0].id), inserted: true };
  }

  async listItems(filter: ItemFilter = {}): Promise<Item[]> {
    const result = await this.pool.query(
      `SELECT * FROM scored_items
       WHERE ($1::text IS NULL OR platform = $1)
         AND ($2::bigint IS NULL OR timestamp >= $2)
         AND ($3::bigint IS NULL OR timestamp <= $3)
       ORDER BY timestamp ASC, id ASC`,
      [filter.platform ?? null, filter.from ?? null, filter.to ?? null],
    );
    return result.rows.map(mapRow).filter((item) => matches(item, filter));
  }

  async getChannel(platform: string, channelId: string): Promise<ChannelSetting> {
    const result = await this.pool.query("SELECT reactions_enabled, threshold FROM channel_settings WHERE platform = $1 AND channel_id = $2", [platform, channelId]);
    const row = result.rows[0];
    return { platform, channelId, reactionsEnabled: row ? row.reactions_enabled === 1 : true, threshold: row?.threshold ?? null };
  }

  async setReactions(platform: string, channelId: string, enabled: boolean): Promise<void> {
    await this.pool.query(
      `INSERT INTO channel_settings (platform, channel_id, reactions_enabled, threshold) VALUES ($1,$2,$3,NULL)
       ON CONFLICT (platform, channel_id) DO UPDATE SET reactions_enabled = EXCLUDED.reactions_enabled`,
      [platform, channelId, enabled ? 1 : 0],
    );
  }

  async setChannelThreshold(platform: string, channelId: string, threshold: number | null): Promise<void> {
    await this.pool.query(
      `INSERT INTO channel_settings (platform, channel_id, reactions_enabled, threshold) VALUES ($1,$2,0,$3)
       ON CONFLICT (platform, channel_id) DO UPDATE SET threshold = EXCLUDED.threshold`,
      [platform, channelId, threshold],
    );
  }

  async isOptedOut(platform: string, authorId: string): Promise<boolean> {
    if (platform === "slack") return false;
    const result = await this.pool.query("SELECT 1 FROM opt_outs WHERE platform = $1 AND author_id = $2", [platform, authorId]);
    return result.rows.length > 0;
  }

  async optOut(platform: string, authorId: string, now = Date.now()): Promise<void> {
    if (platform === "slack") throw new CorpoError("Slack has no personal opt-out. Turn reactions off for the channel.");
    await this.pool.query("DELETE FROM scored_items WHERE platform = $1 AND author_id = $2", [platform, authorId]);
    await this.pool.query("INSERT INTO opt_outs (platform, author_id, created_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [platform, authorId, now]);
  }

  async optIn(platform: string, authorId: string): Promise<void> {
    await this.pool.query("DELETE FROM opt_outs WHERE platform = $1 AND author_id = $2", [platform, authorId]);
  }

  async getMeta(key: string): Promise<string | null> {
    const result = await this.pool.query("SELECT value FROM meta WHERE key = $1", [key]);
    return result.rows[0]?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    await this.pool.query("INSERT INTO meta (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [key, value]);
  }

  async deleteBySourcePrefix(platform: string, prefix: string): Promise<number> {
    const result = await this.pool.query("DELETE FROM scored_items WHERE platform = $1 AND source_ref LIKE $2", [platform, likePrefix(prefix)]);
    return result.rowCount ?? 0;
  }

  async deleteSeed(): Promise<number> {
    const result = await this.pool.query("DELETE FROM scored_items WHERE source_ref LIKE 'seed:%'");
    return result.rowCount ?? 0;
  }

  async reset(): Promise<void> {
    await this.pool.query("DELETE FROM scored_items; DELETE FROM channel_settings; DELETE FROM opt_outs; DELETE FROM meta; DELETE FROM seen_events;");
  }

  async claimEvent(id: string, now = Date.now()): Promise<{ fresh: boolean }> {
    const cutoff = now - 7 * 24 * 60 * 60 * 1000;
    await this.pool.query("DELETE FROM seen_events WHERE seen_at < $1", [cutoff]);
    const inserted = await this.pool.query(
      "INSERT INTO seen_events (id, seen_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING RETURNING id",
      [id, now],
    );
    return { fresh: inserted.rows.length > 0 };
  }
}

function mapRow(row: Record<string, unknown>): Item {
  const packed = unpack(String(row.phrases_json ?? ""), String(row.translation ?? ""));
  return {
    id: Number(row.id),
    platform: String(row.platform) as Platform,
    channelId: String(row.channel_id),
    channelName: String(row.channel_name),
    authorId: String(row.author_id),
    authorName: String(row.author_name),
    timestamp: Number(row.timestamp),
    text: String(row.text ?? ""),
    score: Number(row.score),
    flagged: Number(row.flagged) === 1,
    threshold: Number(row.threshold),
    tier: row.tier === "llm" ? "llm" : "heuristic",
    sourceRef: row.source_ref ? String(row.source_ref) : null,
    ...packed,
  };
}

function unpack(json: string, rewrite: string): Pick<Item, "findings" | "rewrite" | "hiding" | "questions" | "verdict"> {
  try {
    const parsed = JSON.parse(json) as { findings?: Finding[]; hiding?: string; questions?: string[]; verdict?: Verdict };
    return {
      findings: (parsed.findings ?? []).filter((finding) => isTactic(finding.tactic)),
      rewrite,
      hiding: parsed.hiding ?? "",
      questions: parsed.questions ?? [],
      verdict: parsed.verdict === "direct" || parsed.verdict === "mixed" || parsed.verdict === "evasive" ? parsed.verdict : "mixed",
    };
  } catch {
    return { findings: [], rewrite, hiding: "", questions: [], verdict: "mixed" };
  }
}

function matches(item: Item, filter: ItemFilter): boolean {
  if (filter.channel) {
    const wanted = filter.channel.toLowerCase().replace(/^#/, "");
    const name = item.channelName.toLowerCase().replace(/^#/, "");
    if (item.channelId !== filter.channel && name !== wanted) return false;
  }
  if (filter.person) {
    const person = filter.person.toLowerCase();
    if (item.authorId !== filter.person && !item.authorName.toLowerCase().includes(person)) return false;
  }
  return true;
}
