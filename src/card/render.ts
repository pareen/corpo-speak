import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import type { Item } from "../types.js";
import { CorpoError } from "../util.js";
import { cultureStats, type CultureStats } from "./model.js";
import { CARD_SIZES, renderCardSvg, type CardFace, type CardSize } from "./svg.js";

export interface CardProfile {
  orgName: string;
  website?: string;
  sector: string;
  hiring: boolean;
  careersUrl?: string;
  publicUrl?: string;
  logoBytes?: Buffer;
  logoMime?: string;
}

export interface BuiltCard {
  stats: CultureStats;
  profile: CardProfile;
  caption: string;
  xIntent: string;
  linkedInIntent?: string;
  pngs: Record<CardSize["id"], Buffer>;
  svgs: Record<CardSize["id"], string>;
}

export async function buildCultureCard(
  items: Item[],
  range: { from?: number; to?: number; label: string },
  profile: CardProfile,
  now = Date.now(),
): Promise<BuiltCard> {
  const stats = cultureStats(items, range, now);
  const logo = profile.logoBytes ? await logoDataUri(profile.logoBytes, profile.logoMime) : undefined;
  const face: CardFace = {
    orgName: profile.orgName,
    stats,
    hiring: profile.hiring,
    careersUrl: profile.careersUrl,
    logoDataUri: logo,
  };
  const svgs = {} as BuiltCard["svgs"];
  const pngs = {} as BuiltCard["pngs"];
  for (const size of CARD_SIZES) {
    const svg = renderCardSvg(face, size);
    svgs[size.id] = svg;
    pngs[size.id] = renderPng(svg);
  }
  const caption = captionFor(profile, stats);
  const xIntent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(profile.publicUrl ? `${caption}\n${profile.publicUrl}` : caption)}`;
  const linkedInIntent = profile.publicUrl
    ? `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(profile.publicUrl)}`
    : undefined;
  return { stats, profile, caption, xIntent, linkedInIntent, pngs, svgs };
}

export function captionFor(profile: CardProfile, stats: CultureStats): string {
  const trend =
    stats.trend === "up" ? "Directness is up over the window." : stats.trend === "down" ? "Directness is down over the window." : "Directness held flat.";
  const strengths = stats.strengths.length > 0 ? `Strengths: ${stats.strengths.join(", ")}.` : "No strength cleared the bar.";
  const hiring = profile.hiring && profile.careersUrl ? `We're hiring: ${profile.careersUrl}` : "";
  return [
    `${profile.orgName} — ${stats.tierLabel}. Directness ${stats.directness}/100 over ${stats.sampleSize} messages (${stats.periodLabel}). ${stats.flaggedPct}% flagged. ${trend}`,
    strengths,
    "Self-reported from our own Corpo Speak instance. Aggregate only. No message text.",
    hiring,
  ]
    .filter(Boolean)
    .join("\n");
}

export function renderPng(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: "original" },
    font: { loadSystemFonts: true },
  });
  return Buffer.from(resvg.render().asPng());
}

async function logoDataUri(bytes: Buffer, mime?: string): Promise<string | undefined> {
  const kind = mime ?? sniff(bytes);
  if (!kind) return undefined;
  return `data:${kind};base64,${bytes.toString("base64")}`;
}

function sniff(bytes: Buffer): string | undefined {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.subarray(0, 64).toString("utf8").includes("<svg")) return "image/svg+xml";
  return undefined;
}

export async function readLogo(source: string | undefined): Promise<{ bytes: Buffer; mime?: string } | undefined> {
  if (!source) return undefined;
  if (source.startsWith("https://") || source.startsWith("http://")) {
    const response = await fetch(source, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new CorpoError(`Could not fetch the logo (${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    const mime = response.headers.get("content-type")?.split(";")[0]?.trim();
    return { bytes, mime };
  }
  return { bytes: readFileSync(source) };
}
