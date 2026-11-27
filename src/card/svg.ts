import type { CultureStats } from "./model.js";

export interface CardFace {
  orgName: string;
  stats: CultureStats;
  hiring: boolean;
  careersUrl?: string;
  logoDataUri?: string;
}

export interface CardSize {
  id: "x" | "linkedin" | "og";
  width: number;
  height: number;
  file: string;
}

export const CARD_SIZES: CardSize[] = [
  { id: "x", width: 1200, height: 675, file: "card-x.png" },
  { id: "linkedin", width: 1200, height: 627, file: "card-linkedin.png" },
  { id: "og", width: 1200, height: 630, file: "card-og.png" },
];

export function renderCardSvg(face: CardFace, size: CardSize): string {
  const compact = size.height < 660;
  const pad = compact ? 40 : 48;
  const tierColor = face.stats.tierId === "fog" ? "#e24b32" : "#e2a53a";
  const orgSize = compact ? 46 : 54;
  const tierSize = compact ? 34 : 40;
  const statSize = compact ? 64 : 76;
  const yOrg = compact ? 118 : 132;
  const yTier = yOrg + (compact ? 52 : 62);
  const yStats = yTier + (compact ? 108 : 124);
  const yPills = yStats + (compact ? 88 : 100);
  const monogram = esc(face.orgName.trim().slice(0, 1).toUpperCase() || "C");
  const strengths = face.stats.strengths.length > 0 ? face.stats.strengths : ["no strength cleared the bar"];
  const pills = strengths
    .map((label, index) => {
      const x = pad + index * 250;
      return `<g>
        <rect x="${x}" y="${yPills}" width="230" height="40" rx="20" fill="#1b1915" stroke="#2c2822"/>
        <text x="${x + 115}" y="${yPills + 26}" text-anchor="middle" fill="#f3ecdf" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="16">${esc(label)}</text>
      </g>`;
    })
    .join("");
  const hiring =
    face.hiring && face.careersUrl
      ? `<text x="${size.width - pad}" y="${size.height - 28}" text-anchor="end" fill="#e2a53a" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="16" font-weight="700">We're hiring · ${esc(trimUrl(face.careersUrl))}</text>`
      : "";
  const logo = face.logoDataUri
    ? `<image href="${face.logoDataUri}" x="${pad}" y="${yOrg - 46}" width="52" height="52" clip-path="url(#logoClip)"/>`
    : `<circle cx="${pad + 26}" cy="${yOrg - 20}" r="26" fill="#1b1915" stroke="#e2a53a"/>
       <text x="${pad + 26}" y="${yOrg - 12}" text-anchor="middle" fill="#e2a53a" font-family="Liberation Serif, DejaVu Serif, serif" font-size="26">${monogram}</text>`;
  const nameX = pad + 68;
  const trend = face.stats.trend === "up" ? "Up" : face.stats.trend === "down" ? "Down" : "Flat";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">
  <defs>
    <radialGradient id="glow" cx="92%" cy="-10%" r="60%">
      <stop offset="0%" stop-color="#e2a53a" stop-opacity="0.22"/>
      <stop offset="60%" stop-color="#e2a53a" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="logoClip"><circle cx="${pad + 26}" cy="${yOrg - 20}" r="26"/></clipPath>
  </defs>
  <rect width="${size.width}" height="${size.height}" fill="#12110e"/>
  <rect width="${size.width}" height="${size.height}" fill="url(#glow)"/>
  <text x="${pad}" y="42" fill="#e2a53a" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="13" letter-spacing="3">CORPO SPEAK</text>
  <text x="${size.width - pad}" y="42" text-anchor="end" fill="#b7ab9a" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="13" letter-spacing="2">SELF-REPORTED · ${esc(face.stats.periodLabel.toUpperCase())}</text>
  <line x1="${pad}" y1="58" x2="${size.width - pad}" y2="58" stroke="#2c2822"/>
  ${logo}
  <text x="${nameX}" y="${yOrg}" fill="#f3ecdf" font-family="Liberation Serif, DejaVu Serif, serif" font-size="${orgSize}">${esc(face.orgName)}</text>
  <text x="${pad}" y="${yTier}" fill="${tierColor}" font-family="Liberation Serif, DejaVu Serif, serif" font-size="${tierSize}" font-style="italic">${esc(face.stats.tierLabel)}</text>
  ${stat(pad, yStats, String(face.stats.directness), "Directness", statSize)}
  ${stat(pad + 280, yStats, `${face.stats.flaggedPct}%`, "Flagged", statSize)}
  ${stat(pad + 560, yStats, trend, "Trend", statSize)}
  ${pills}
  <text x="${pad}" y="${size.height - 28}" fill="#b7ab9a" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="15">${face.stats.sampleSize} messages · ${esc(face.stats.periodFrom)} to ${esc(face.stats.periodTo)} · Aggregate only. No message text.</text>
  ${hiring}
</svg>`;
}

function stat(x: number, y: number, value: string, label: string, size: number): string {
  return `<text x="${x}" y="${y}" fill="#f3ecdf" font-family="Liberation Serif, DejaVu Serif, serif" font-size="${size}">${esc(value)}</text>
    <text x="${x}" y="${y + 28}" fill="#b7ab9a" font-family="Liberation Sans, DejaVu Sans, sans-serif" font-size="14" letter-spacing="1.5">${esc(label.toUpperCase())}</text>`;
}

function trimUrl(value: string): string {
  return value.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
