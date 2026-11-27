import { createHash, type KeyObject } from "node:crypto";
import type { ListingFile } from "../rankings/validate.js";
import { signDelete, signListing, type ListingBody } from "../card/sign.js";
import type { BuiltCard } from "../card/render.js";
import { CorpoError } from "../util.js";

export const DEFAULT_BOARD_URL = "https://corpo-speak-blond.vercel.app";

export function listingFromCard(card: BuiltCard, publicKey: string, privateKey: KeyObject): ListingFile {
  if (!card.profile.website) throw new CorpoError("Set CORPO_ORG_WEBSITE to an https URL before publishing.");
  if (card.profile.hiring && !card.profile.careersUrl) {
    throw new CorpoError("Hiring is on. Set CORPO_CAREERS_URL, or publish with --no-hiring.");
  }
  const png = card.pngs.x;
  const body: ListingBody = {
    v: 1,
    example: false,
    company: card.profile.orgName,
    website: card.profile.website,
    sector: card.profile.sector,
    hiring: card.profile.hiring,
    periodLabel: card.stats.periodLabel,
    periodFrom: card.stats.periodFrom,
    periodTo: card.stats.periodTo,
    generatedAt: new Date().toISOString(),
    sampleSize: card.stats.sampleSize,
    directness: card.stats.directness,
    flaggedPct: card.stats.flaggedPct,
    trend: card.stats.trend,
    tier: card.stats.tierId,
    tierLabel: card.stats.tierLabel,
    strengths: card.stats.strengths,
    cardSha256: createHash("sha256").update(png).digest("hex"),
    publicKey,
  };
  if (card.profile.careersUrl && card.profile.hiring) body.careersUrl = card.profile.careersUrl;
  const signature = signListing(body, privateKey);
  return { ...body, signature };
}

export async function postListing(boardUrl: string, listing: ListingFile, cardPng?: Buffer): Promise<string> {
  const response = await fetch(new URL("/api/board/submit", boardUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ listing, cardPng: cardPng?.toString("base64") }),
  });
  const payload = (await response.json().catch(() => null)) as { error?: string; updated?: boolean } | null;
  if (!response.ok) throw new CorpoError(payload?.error || `Board refused the listing (${response.status}).`);
  return payload?.updated ? `Updated ${listing.company} on the board.` : `Published ${listing.company} to the board.`;
}

export async function deleteListing(boardUrl: string, publicKey: string, privateKey: KeyObject): Promise<string> {
  const at = new Date().toISOString();
  const response = await fetch(new URL("/api/board/submit", boardUrl), {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ publicKey, at, signature: signDelete(publicKey, at, privateKey) }),
  });
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) throw new CorpoError(payload?.error || `Board refused the delete (${response.status}).`);
  return "Removed this instance's listing from the board.";
}
