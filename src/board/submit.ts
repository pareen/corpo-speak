import { createHash } from "node:crypto";
import { validateListing, type ListingFile } from "../rankings/validate.js";
import { verifyDelete } from "../card/sign.js";
import { entryId, type BoardRecord, type BoardStore } from "./store.js";

export const PUBLISH_INTERVAL_MS = 10 * 60 * 1000;
const MAX_PNG = 1_200_000;

export interface PublicListing {
  id: string;
  company: string;
  website: string;
  logoUrl?: string;
  sector: string;
  hiring: boolean;
  careersUrl?: string;
  periodLabel: string;
  periodFrom: string;
  periodTo: string;
  generatedAt: string;
  sampleSize: number;
  directness: number;
  flaggedPct: number;
  trend: string;
  tier: string;
  tierLabel: string;
  strengths: string[];
  example: boolean;
  hasCard: boolean;
  rankScore: number;
}

export function toPublic(record: BoardRecord): PublicListing {
  const listing = record.listing;
  const prior = 40;
  const rankScore = Math.round(((listing.directness * listing.sampleSize + 50 * prior) / (listing.sampleSize + prior)) * 10) / 10;
  return {
    id: entryId(listing.publicKey),
    company: listing.company,
    website: listing.website,
    logoUrl: listing.logoUrl,
    sector: listing.sector,
    hiring: listing.hiring,
    careersUrl: listing.careersUrl,
    periodLabel: listing.periodLabel,
    periodFrom: listing.periodFrom,
    periodTo: listing.periodTo,
    generatedAt: listing.generatedAt,
    sampleSize: listing.sampleSize,
    directness: listing.directness,
    flaggedPct: listing.flaggedPct,
    trend: listing.trend,
    tier: listing.tier,
    tierLabel: listing.tierLabel,
    strengths: listing.strengths,
    example: listing.example,
    hasCard: record.hasCard,
    rankScore,
  };
}

export async function submitListing(
  store: BoardStore,
  body: unknown,
  now = Date.now(),
): Promise<{ status: number; json: Record<string, unknown> }> {
  if (!body || typeof body !== "object") return { status: 400, json: { error: "JSON body required." } };
  const record = body as { listing?: unknown; cardPng?: unknown };
  const errors = validateListing(record.listing, "listing");
  if (errors.length) return { status: 400, json: { error: errors[0], errors } };
  const listing = record.listing as ListingFile;
  let card: Buffer | undefined;
  if (record.cardPng !== undefined) {
    if (typeof record.cardPng !== "string") return { status: 400, json: { error: "cardPng must be base64." } };
    card = Buffer.from(record.cardPng, "base64");
    if (card.length === 0 || card.length > MAX_PNG) return { status: 400, json: { error: "Card image must be a PNG under 1.2MB." } };
    if (card[0] !== 0x89 || card[1] !== 0x50 || card[2] !== 0x4e || card[3] !== 0x47) {
      return { status: 400, json: { error: "Card image must be a PNG." } };
    }
    const digest = createHash("sha256").update(card).digest("hex");
    if (listing.cardSha256 !== digest) return { status: 400, json: { error: "cardSha256 does not match the image." } };
  } else if (listing.cardSha256) {
    return { status: 400, json: { error: "cardSha256 was set but no image was sent." } };
  }
  const existing = await store.get(listing.publicKey);
  if (existing && now - existing.submittedAt < PUBLISH_INTERVAL_MS) {
    const wait = Math.ceil((PUBLISH_INTERVAL_MS - (now - existing.submittedAt)) / 1000);
    return { status: 429, json: { error: `This instance published recently. Wait ${wait}s and try again.` } };
  }
  await store.put({ listing, submittedAt: now, hasCard: Boolean(card) }, card);
  return { status: 200, json: { ok: true, id: entryId(listing.publicKey), updated: Boolean(existing) } };
}

export async function removeListing(
  store: BoardStore,
  body: unknown,
  now = Date.now(),
): Promise<{ status: number; json: Record<string, unknown> }> {
  if (!body || typeof body !== "object") return { status: 400, json: { error: "JSON body required." } };
  const record = body as { publicKey?: unknown; at?: unknown; signature?: unknown };
  if (typeof record.publicKey !== "string" || typeof record.at !== "string" || typeof record.signature !== "string") {
    return { status: 400, json: { error: "Delete needs publicKey, at, and signature." } };
  }
  const at = Date.parse(record.at);
  if (Number.isNaN(at) || Math.abs(now - at) > PUBLISH_INTERVAL_MS) {
    return { status: 401, json: { error: "Delete signature is outside the 10 minute window." } };
  }
  if (!verifyDelete(record.publicKey, record.at, record.signature)) {
    return { status: 401, json: { error: "Delete signature does not match the instance key." } };
  }
  const existing = await store.get(record.publicKey);
  if (!existing) return { status: 404, json: { error: "No listing for this key." } };
  await store.delete(record.publicKey);
  return { status: 200, json: { ok: true, deleted: entryId(record.publicKey) } };
}
