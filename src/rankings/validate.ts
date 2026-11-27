import { TIERS, type TierId, type Trend } from "../card/model.js";
import { verifyListing, type ListingBody } from "../card/sign.js";

const TIER_IDS = new Set<string>(TIERS.map((tier) => tier.id));
const TRENDS = new Set<Trend>(["up", "down", "flat"]);

export interface ListingFile extends ListingBody {
  signature: string;
}

export function validateListing(raw: unknown, fileName = "listing.json"): string[] {
  const errors: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return [`${fileName} is not an object`];
  const record = raw as Record<string, unknown>;
  const allowed = new Set([
    "v",
    "example",
    "company",
    "website",
    "logoUrl",
    "sector",
    "hiring",
    "careersUrl",
    "periodLabel",
    "periodFrom",
    "periodTo",
    "generatedAt",
    "sampleSize",
    "directness",
    "flaggedPct",
    "trend",
    "tier",
    "tierLabel",
    "strengths",
    "cardSha256",
    "publicKey",
    "signature",
  ]);
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) errors.push(`${fileName} has an unexpected field "${key}". Listings are aggregate only.`);
  }
  if (record.v !== 1) errors.push(`${fileName} v must be 1`);
  if (typeof record.example !== "boolean") errors.push(`${fileName} example must be true or false`);
  if (fileName.startsWith("example-") && record.example !== true) errors.push(`${fileName} must be marked example`);
  const company = stringField(record.company);
  if (!company || company.length < 2 || company.length > 60 || /[\n\r]/.test(company)) errors.push(`${fileName} company name is missing or too long`);
  if (!isHttps(record.website)) errors.push(`${fileName} website must be an https URL`);
  if (record.logoUrl !== undefined && !isHttps(record.logoUrl)) errors.push(`${fileName} logoUrl must be an https URL`);
  const sector = stringField(record.sector);
  if (!sector || sector.length < 2 || sector.length > 40) errors.push(`${fileName} sector is missing`);
  if (typeof record.hiring !== "boolean") errors.push(`${fileName} hiring must be true or false`);
  if (record.hiring === true && !isHttps(record.careersUrl)) errors.push(`${fileName} hiring listings need an https careersUrl`);
  if (record.hiring === false && record.careersUrl !== undefined && !isHttps(record.careersUrl)) errors.push(`${fileName} careersUrl must be https`);
  if (!stringField(record.periodLabel)) errors.push(`${fileName} periodLabel is missing`);
  const from = day(record.periodFrom);
  const to = day(record.periodTo);
  if (!from || !to || to.getTime() - from.getTime() < 7 * 86_400_000) errors.push(`${fileName} period must cover at least 7 days`);
  if (!day(record.generatedAt)) errors.push(`${fileName} generatedAt must be an ISO date`);
  else if (Date.parse(String(record.generatedAt)) > Date.now() + 86_400_000) errors.push(`${fileName} generatedAt is in the future`);
  if (!integer(record.sampleSize) || Number(record.sampleSize) < 40) errors.push(`${fileName} sampleSize must be an integer of at least 40`);
  if (!numberIn(record.directness, 0, 100)) errors.push(`${fileName} directness must be 0-100`);
  if (!numberIn(record.flaggedPct, 0, 100)) errors.push(`${fileName} flaggedPct must be 0-100`);
  if (!TRENDS.has(record.trend as Trend)) errors.push(`${fileName} trend must be up, down, or flat`);
  if (!TIER_IDS.has(String(record.tier))) errors.push(`${fileName} tier is not a known badge`);
  if (!stringField(record.tierLabel)) errors.push(`${fileName} tierLabel is missing`);
  if (!Array.isArray(record.strengths) || record.strengths.length > 3 || record.strengths.some((item) => typeof item !== "string" || item.length > 40)) {
    errors.push(`${fileName} strengths must be up to 3 short labels`);
  }
  if (record.cardSha256 !== undefined && (typeof record.cardSha256 !== "string" || !/^[a-f0-9]{64}$/.test(record.cardSha256))) {
    errors.push(`${fileName} cardSha256 must be a sha256 hex digest`);
  }
  if (typeof record.publicKey !== "string" || typeof record.signature !== "string") errors.push(`${fileName} needs a publicKey and signature`);
  if (errors.length === 0 && !verifyListing(record as unknown as ListingBody)) errors.push(`${fileName} signature does not match the public key`);
  return errors;
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isHttps(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function day(value: unknown): Date | undefined {
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) return undefined;
  return new Date(value);
}

function integer(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value);
}

function numberIn(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function isStale(generatedAt: string, now = Date.now()): boolean {
  const then = Date.parse(generatedAt);
  if (Number.isNaN(then)) return true;
  return now - then > 90 * 86_400_000;
}

export type { TierId };
