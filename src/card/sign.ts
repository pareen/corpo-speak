import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const LISTING_FIELDS = [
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
] as const;

export interface ListingBody {
  v: 1;
  example: boolean;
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
  trend: "up" | "down" | "flat";
  tier: string;
  tierLabel: string;
  strengths: string[];
  cardSha256?: string;
  publicKey: string;
  signature?: string;
}

export function canonicalDelete(publicKey: string, at: string): string {
  return JSON.stringify({ action: "delete", at, publicKey });
}

export function signDelete(publicKey: string, at: string, privateKey: KeyObject): string {
  return sign(null, Buffer.from(canonicalDelete(publicKey, at)), privateKey).toString("base64");
}

export function verifyDelete(publicKey: string, at: string, signature: string): boolean {
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, "base64"), format: "der", type: "spki" });
    return verify(null, Buffer.from(canonicalDelete(publicKey, at)), key, Buffer.from(signature, "base64"));
  } catch {
    return false;
  }
}

export function canonicalListing(listing: ListingBody): string {
  const body: Record<string, unknown> = {};
  for (const key of LISTING_FIELDS) {
    const value = listing[key];
    if (value !== undefined) body[key] = value;
  }
  return JSON.stringify(body);
}

export function generateListingKey(): { publicKey: string; privateKeyPem: string } {
  const pair = generateKeyPairSync("ed25519");
  const spki = pair.publicKey.export({ type: "spki", format: "der" });
  const pem = pair.privateKey.export({ type: "pkcs8", format: "pem" });
  return { publicKey: Buffer.from(spki).toString("base64"), privateKeyPem: Buffer.isBuffer(pem) ? pem.toString("utf8") : pem };
}

export function loadOrCreateListingKey(filePath: string): { publicKey: string; privateKey: KeyObject } {
  mkdirSync(path.dirname(filePath), { recursive: true });
  let pem: string;
  try {
    pem = readFileSync(filePath, "utf8");
  } catch {
    const created = generateListingKey();
    writeFileSync(filePath, created.privateKeyPem, { mode: 0o600 });
    pem = created.privateKeyPem;
  }
  const privateKey = createPrivateKey({ key: pem, format: "pem" });
  const derived = createPublicKey(privateKey);
  const spki = derived.export({ type: "spki", format: "der" });
  return { publicKey: Buffer.from(spki).toString("base64"), privateKey };
}

export function signListing(listing: ListingBody, privateKey: KeyObject): string {
  const signature = sign(null, Buffer.from(canonicalListing(listing)), privateKey);
  return signature.toString("base64");
}

export function verifyListing(listing: ListingBody): boolean {
  if (!listing.signature || !listing.publicKey) return false;
  try {
    const publicKey = createPublicKey({ key: Buffer.from(listing.publicKey, "base64"), format: "der", type: "spki" });
    return verify(null, Buffer.from(canonicalListing(listing)), publicKey, Buffer.from(listing.signature, "base64"));
  } catch {
    return false;
  }
}
