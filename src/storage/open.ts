import { loadConfig } from "../config.js";
import { CorpoError } from "../util.js";
import { openStore, type Store } from "./db.js";
import { NullStore } from "./null-store.js";
import { PostgresStore } from "./postgres.js";

export type AnyStore = Store | NullStore | PostgresStore;

let singleton: AnyStore | null = null;

export async function openDatabase(): Promise<AnyStore> {
  if (singleton) return singleton;
  const config = loadConfig();
  if (config.storage === "none") {
    singleton = new NullStore();
    return singleton;
  }
  const usePostgres = config.storage === "postgres" || (config.storage === "auto" && Boolean(config.databaseUrl));
  if (usePostgres) {
    if (!config.databaseUrl) throw new CorpoError("Postgres storage needs CORPO_DATABASE_URL or DATABASE_URL.");
    singleton = await PostgresStore.connect(config.databaseUrl);
    return singleton;
  }
  if (config.storage === "sqlite" || (config.storage === "auto" && config.dbPath)) {
    singleton = openStore();
    return singleton;
  }
  singleton = new NullStore();
  return singleton;
}

const webhookPools = new Map<string, PostgresStore>();

/** Postgres when CORPO_DATABASE_URL is set on this request. Otherwise nothing is stored. */
export async function openWebhookStore(env: NodeJS.ProcessEnv = process.env): Promise<AnyStore> {
  if (env.CORPO_STORAGE?.trim() === "none") return new NullStore();
  const url = env.CORPO_DATABASE_URL?.trim() || env.DATABASE_URL?.trim();
  if (!url) return new NullStore();
  const existing = webhookPools.get(url);
  if (existing) return existing;
  const store = await PostgresStore.connect(url);
  webhookPools.set(url, store);
  return store;
}
