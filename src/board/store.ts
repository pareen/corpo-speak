import { createHash } from "node:crypto";
import { del, get, list, put } from "@vercel/blob";
import type { ListingFile } from "../rankings/validate.js";

export interface BoardRecord {
  listing: ListingFile;
  submittedAt: number;
  hasCard: boolean;
}

export interface BoardStore {
  get(publicKey: string): Promise<BoardRecord | undefined>;
  put(record: BoardRecord, cardPng?: Buffer): Promise<void>;
  delete(publicKey: string): Promise<void>;
  list(): Promise<BoardRecord[]>;
  readCard(publicKey: string): Promise<Buffer | undefined>;
}

export function entryId(publicKey: string): string {
  return createHash("sha256").update(publicKey).digest("hex").slice(0, 32);
}

export function memoryBoardStore(): BoardStore {
  const rows = new Map<string, { record: BoardRecord; card?: Buffer }>();
  return {
    async get(publicKey) {
      return rows.get(publicKey)?.record;
    },
    async put(record, cardPng) {
      rows.set(record.listing.publicKey, { record: { ...record, hasCard: Boolean(cardPng) }, card: cardPng });
    },
    async delete(publicKey) {
      rows.delete(publicKey);
    },
    async list() {
      return [...rows.values()].map((row) => row.record);
    },
    async readCard(publicKey) {
      return rows.get(publicKey)?.card;
    },
  };
}

export function blobBoardStore(token: string): BoardStore {
  const jsonPath = (publicKey: string) => `board/${entryId(publicKey)}.json`;
  const pngPath = (publicKey: string) => `board/${entryId(publicKey)}.png`;
  return {
    async get(publicKey) {
      return readJson(jsonPath(publicKey), token);
    },
    async put(record, cardPng) {
      const stored: BoardRecord = { ...record, hasCard: Boolean(cardPng) };
      await put(jsonPath(record.listing.publicKey), JSON.stringify(stored), {
        access: "private",
        token,
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: "application/json",
      });
      if (cardPng) {
        await put(pngPath(record.listing.publicKey), cardPng, {
          access: "private",
          token,
          addRandomSuffix: false,
          allowOverwrite: true,
          contentType: "image/png",
        });
      }
    },
    async delete(publicKey) {
      await del(jsonPath(publicKey), { token }).catch(() => undefined);
      await del(pngPath(publicKey), { token }).catch(() => undefined);
    },
    async list() {
      const records: BoardRecord[] = [];
      let cursor: string | undefined;
      do {
        const page = await list({ prefix: "board/", token, cursor, limit: 1000 });
        for (const blob of page.blobs) {
          if (!blob.pathname.endsWith(".json")) continue;
          const record = await readJson(blob.pathname, token);
          if (record) records.push(record);
        }
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
      return records;
    },
    async readCard(publicKey) {
      const result = await get(pngPath(publicKey), { access: "private", token, useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) return undefined;
      return Buffer.from(await new Response(result.stream).arrayBuffer());
    },
  };
}

export function boardStoreFromEnv(env: NodeJS.ProcessEnv = process.env): BoardStore | undefined {
  const token = env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) return undefined;
  return blobBoardStore(token);
}

async function readJson(pathname: string, token: string): Promise<BoardRecord | undefined> {
  try {
    const result = await get(pathname, { access: "private", token, useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return undefined;
    const text = Buffer.from(await new Response(result.stream).arrayBuffer()).toString("utf8");
    const parsed = JSON.parse(text) as BoardRecord;
    if (!parsed?.listing?.publicKey) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}
