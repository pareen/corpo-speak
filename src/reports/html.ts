import { tacticLabel } from "../types.js";
import { escapeHtml, formatNumber, formatPercent, formatStamp } from "../util.js";
import type { Report, TrendPoint } from "./build.js";
import { highlightHtml } from "./highlight.js";

export function renderHtml(report: Report): string {
  const hero = report.worst[0];
  const worstPerson = report.people[0];
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Corpo speak report</title>
<link rel="icon" href="/favicon.svg">
<style>
  :root {
    --paper: #f4efe4;
    --ink: #1b1814;
    --muted: #6d645b;
    --line: #d9d0c2;
    --card: #fbf7ef;
    --flag: #9c2c1a;
    --flag-soft: #f6d7cc;
    --brass: #8a5a2b;
    --ok: #24574a;
    --shadow: 0 18px 50px rgba(40, 28, 14, 0.08);
  }
  * { box-sizing: border-box; }
  html { background: #e7e0d2; }
  body {
    margin: 0;
    color: var(--ink);
    background:
      radial-gradient(1200px 400px at 10% -10%, rgba(156, 44, 26, 0.08), transparent 50%),
      var(--paper);
    font-family: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
    line-height: 1.45;
  }
  body::before {
    content: "";
    position: fixed;
    inset: 0 auto 0 0;
    width: 12px;
    background: var(--flag);
  }
  nav.report-nav { display: flex; gap: 16px; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; margin-bottom: 22px; }
  nav.report-nav a { color: var(--brass); text-decoration: none; }
  main {
    width: min(1080px, calc(100% - 48px));
    margin: 32px auto 64px;
    padding: 42px 48px 56px;
    background: var(--card);
    box-shadow: var(--shadow);
    border: 1px solid rgba(27, 24, 20, 0.06);
  }
  h1 {
    margin: 0;
    font-size: clamp(40px, 6vw, 68px);
    font-weight: 500;
    letter-spacing: -0.035em;
    line-height: 0.95;
  }
  h1 em { font-style: italic; font-weight: 500; }
  .dek {
    max-width: 62ch;
    margin: 18px 0 0;
    color: var(--muted);
    font-size: 18px;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    margin-top: 18px;
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 12px;
    color: var(--muted);
  }
  .kpis {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    margin: 32px 0 8px;
  }
  .kpi {
    padding: 14px 14px 12px;
    border-top: 2px solid var(--ink);
  }
  .kpi span {
    display: block;
    font-family: "Avenir Next", "Segoe UI", sans-serif;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .kpi strong {
    display: block;
    margin-top: 6px;
    font-size: 32px;
    font-weight: 500;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }
  .kpi em {
    display: block;
    margin-top: 2px;
    font-style: normal;
    color: var(--muted);
    font-size: 13px;
  }
  .hero {
    margin: 28px 0 10px;
    padding: 8px 0 8px 22px;
    border-left: 3px solid var(--flag);
  }
  .hero p { margin: 0; }
  .quote {
    font-size: clamp(22px, 3vw, 30px);
    line-height: 1.25;
    letter-spacing: -0.02em;
  }
  .means {
    margin-top: 12px !important;
    color: var(--ok);
    font-size: 16px;
  }
  .who {
    margin-top: 10px !important;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
    color: var(--muted);
  }
  h2 {
    margin: 42px 0 12px;
    font-size: 28px;
    font-weight: 500;
    letter-spacing: -0.03em;
  }
  .table-wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 15px; }
  th {
    text-align: left;
    font-family: "Avenir Next", "Segoe UI", sans-serif;
    font-size: 11px;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
    font-weight: 600;
    padding: 0 10px 8px 0;
    border-bottom: 1px solid var(--ink);
  }
  td {
    padding: 12px 10px 12px 0;
    border-bottom: 1px solid var(--line);
    vertical-align: middle;
    font-variant-numeric: tabular-nums;
  }
  td.rank {
    font-family: ui-monospace, Menlo, Consolas, monospace;
    color: var(--muted);
    width: 42px;
  }
  .person { font-size: 17px; }
  .sub {
    display: block;
    color: var(--muted);
    font-size: 12px;
    font-family: "Avenir Next", "Segoe UI", sans-serif;
  }
  .bar {
    display: block;
    height: 7px;
    margin-top: 6px;
    background: #efe6d6;
    border-radius: 99px;
    overflow: hidden;
    width: min(140px, 20vw);
  }
  .bar i {
    display: block;
    height: 100%;
    background: var(--ink);
  }
  .bar.hot i { background: var(--flag); }
  .chart { margin-top: 8px; }
  .chart svg { width: 100%; height: auto; display: block; }
  .phrases { display: grid; gap: 8px; margin-top: 8px; }
  .phrase {
    display: grid;
    grid-template-columns: minmax(140px, 220px) 1fr auto;
    gap: 12px;
    align-items: center;
  }
  .phrase b { font-weight: 560; }
  .phrase small {
    color: var(--muted);
    font-family: "Avenir Next", "Segoe UI", sans-serif;
    font-size: 12px;
  }
  .track { height: 8px; background: #efe6d6; border-radius: 99px; overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--brass); }
  .phrase em {
    font-style: normal;
    font-variant-numeric: tabular-nums;
    font-family: ui-monospace, Menlo, Consolas, monospace;
    font-size: 12px;
  }
  .examples { display: grid; gap: 16px; }
  article.example {
    padding: 16px 18px 14px;
    background: #f7f1e6;
    border: 1px solid var(--line);
  }
  article.example p { margin: 0; }
  article.example .line { font-size: 18px; }
  article.example .means { margin-top: 8px !important; }
  mark {
    background: linear-gradient(transparent 58%, var(--flag-soft) 58%);
    color: var(--flag);
    padding: 0 0.08em;
  }
  .colophon {
    margin-top: 42px;
    padding-top: 16px;
    border-top: 1px solid var(--line);
    color: var(--muted);
    font-size: 13px;
  }
  footer {
    width: min(1080px, calc(100% - 48px));
    margin: 0 auto 32px;
    color: var(--muted);
    font-size: 13px;
  }
  footer a { color: inherit; }
  .empty {
    padding: 18px 0 8px;
    color: var(--muted);
    font-size: 18px;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    border: 0;
  }
  @media (max-width: 800px) {
    main { width: min(100% - 20px, 1080px); padding: 28px 18px 36px; margin-top: 16px; }
    .kpis { grid-template-columns: 1fr 1fr; }
    .phrase { grid-template-columns: 1fr; gap: 4px; }
    body::before { width: 8px; }
  }
  @media print {
    html, body { background: white; }
    body::before { display: none; }
    main { box-shadow: none; width: auto; margin: 0; }
  }
</style>
</head>
<body>
<main>
  <nav class="report-nav"><a href="/">Home</a><a href="/board.html">Board</a><a href="/install.html">Install</a></nav>
  <h1>Who is actually <em>saying</em> something.</h1>
  <p class="dek">${escapeHtml(intro(report))}</p>
  <p class="meta">
    <span>${escapeHtml(report.filterLabel)}</span>
    <span>Threshold ${report.threshold}</span>
    <span>Generated ${escapeHtml(report.generatedAt.slice(0, 16).replace("T", " "))} UTC</span>
  </p>
  ${
    report.totals.messages === 0
      ? `<p class="empty">No scored messages in this range. Invite the bot, scan a file, or run <code>corpo seed</code> for the demo corpus.</p>`
      : `${kpis(report, worstPerson?.authorName)}${heroBlock(hero)}${leaderboard(report)}${trendBlock(report)}${phraseBlock(report)}${examples(report)}`
  }
  <p class="colophon">
    A high score means the message avoids being specific, direct, or owned. The structural heuristic looks for a missing owner, date, and number, plus hedges and passive constructions. With <code>CORPO_LLM_API_KEY</code> the model judges the whole message and writes the direct version.
    Reactions are on in channels the bot has joined, unless an admin turns them off for that channel. Telegram opt-out deletes that person's stored messages and leaves them out of this report. Slack has no personal opt-out.
  </p>
  <footer>Made by <a href="https://x.com/pareen" target="_blank" rel="noopener">@pareen</a></footer>
</main>
</body>
</html>
`;
}

function intro(report: Report): string {
  if (report.totals.messages === 0) return "Nothing has been scored in this range yet.";
  const rate = formatPercent(report.totals.flagRate);
  return `${report.totals.messages} messages from ${report.totals.people} people. ${report.totals.flagged} crossed the line (${rate}). The number under each name is how much jargon they carried, not a performance rating.`;
}

function kpis(report: Report, worstName?: string): string {
  const cells = [
    ["Messages", String(report.totals.messages), "scored in this range"],
    ["Flagged", String(report.totals.flagged), formatPercent(report.totals.flagRate)],
    ["Average", formatNumber(report.totals.avgScore), "score out of 100"],
    ["Heaviest", worstName ?? "—", "by total score"],
  ];
  return `<section class="kpis">${cells
    .map(
      ([label, value, note]) =>
        `<div class="kpi"><span>${escapeHtml(label ?? "")}</span><strong>${escapeHtml(value ?? "")}</strong><em>${escapeHtml(note ?? "")}</em></div>`,
    )
    .join("")}</section>`;
}

function heroBlock(hero: Report["worst"][number] | undefined): string {
  if (!hero) return "";
  return `<blockquote class="hero">
    <p class="quote">${highlightHtml(hero.text, hero.findings)}</p>
    <p class="means">Direct: ${escapeHtml(hero.rewrite)}</p>
    <p class="who">${escapeHtml(hero.authorName)} · ${escapeHtml(hero.platform)} · ${escapeHtml(hero.channelName)} · score ${hero.score} · ${escapeHtml(formatStamp(hero.timestamp))}</p>
  </blockquote>`;
}

function leaderboard(report: Report): string {
  const rows = report.people
    .map((person, index) => {
      const top = person.pattern;
      const width = Math.max(4, Math.min(100, person.avgScore));
      const hot = person.avgScore >= report.threshold ? " hot" : "";
      return `<tr>
        <td class="rank">${String(index + 1).padStart(2, "0")}</td>
        <td><span class="person">${escapeHtml(person.authorName)}</span><span class="sub">${escapeHtml(person.platforms.join(" · "))} · ${escapeHtml(person.channels.slice(0, 2).join(", "))}</span></td>
        <td>${person.count}</td>
        <td>${formatNumber(person.avgScore)}<span class="bar${hot}"><i style="width:${width}%"></i></span></td>
        <td>${formatPercent(person.flagRate)}</td>
        <td>${person.load}</td>
        <td>${escapeHtml(top)}</td>
      </tr>`;
    })
    .join("");
  return `<h2>Leaderboard</h2>
  <div class="table-wrap"><table>
    <thead><tr><th></th><th>Person</th><th>Messages</th><th>Avg</th><th>Flag rate</th><th>Load</th><th>Pattern</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

function trendBlock(report: Report): string {
  return `<h2>Over time</h2>
  <div class="chart">${trendSvg(report.trend)}</div>
  ${trendTable(report.trend)}`;
}

function trendTable(points: TrendPoint[]): string {
  const rows = points
    .map(
      (point) =>
        `<tr><td>${escapeHtml(point.bucket)}</td><td>${point.count}</td><td>${formatNumber(point.avgScore)}</td><td>${point.flagged}</td></tr>`,
    )
    .join("");
  return `<table class="sr-only"><caption>Weekly averages</caption><thead><tr><th>Week</th><th>Messages</th><th>Average</th><th>Flagged</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function trendSvg(points: TrendPoint[]): string {
  const width = 960;
  const height = 240;
  const pad = { top: 18, right: 16, bottom: 36, left: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  if (points.length === 0) return "";
  const xAt = (index: number) =>
    pad.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
  const yAt = (score: number) => pad.top + innerH - (Math.max(0, Math.min(100, score)) / 100) * innerH;
  const coords = points.map((point, index) => `${xAt(index).toFixed(1)},${yAt(point.avgScore).toFixed(1)}`);
  const grid = [0, 25, 50, 75, 100]
    .map((value) => {
      const y = yAt(value);
      return `<line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#e4dacb" stroke-width="1"/>
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#6d645b" font-family="ui-monospace, Menlo, monospace">${value}</text>`;
    })
    .join("");
  const labels = points
    .map((point, index) => {
      if (points.length > 8 && index % 2 === 1) return "";
      return `<text x="${xAt(index)}" y="${height - 12}" text-anchor="middle" font-size="11" fill="#6d645b" font-family="ui-monospace, Menlo, monospace">${escapeHtml(point.bucket)}</text>`;
    })
    .join("");
  const dots = points
    .map(
      (point, index) =>
        `<circle cx="${xAt(index)}" cy="${yAt(point.avgScore)}" r="4" fill="${point.avgScore >= 40 ? "#9c2c1a" : "#1b1814"}"><title>${escapeHtml(point.bucket)}: ${formatNumber(point.avgScore)}</title></circle>`,
    )
    .join("");
  const line = points.length > 1 ? `<polyline fill="none" stroke="#1b1814" stroke-width="2.5" points="${coords.join(" ")}"/>` : "";
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Average corpo score by week">${grid}${line}${dots}${labels}</svg>`;
}

function phraseBlock(report: Report): string {
  const max = report.tactics[0]?.count ?? 1;
  const rows = report.tactics
    .map((tactic) => {
      const width = Math.max(4, Math.round((tactic.count / max) * 100));
      return `<div class="phrase">
        <div><b>${escapeHtml(tactic.label)}</b><br><small>${escapeHtml(tacticLabel(tactic.tactic))}</small></div>
        <div class="track"><i style="width:${width}%"></i></div>
        <em>${tactic.count}</em>
      </div>`;
    })
    .join("");
  return `<h2>Tactics</h2><div class="phrases">${rows || "<p class=\"empty\">No avoidance tactics in this range.</p>"}</div>`;
}

function examples(report: Report): string {
  const cards = report.worst
    .map(
      (example) => `<article class="example">
        <p class="line">${highlightHtml(example.text, example.findings)}</p>
        <p class="means">Direct: ${escapeHtml(example.rewrite)}</p>
        <p class="who">${escapeHtml(example.hiding)}</p>
        <p class="who">${escapeHtml(example.authorName)} · ${escapeHtml(example.platform)} · ${escapeHtml(example.channelName)} · ${example.score} · ${escapeHtml(formatStamp(example.timestamp))}</p>
      </article>`,
    )
    .join("");
  return `<h2>Worst examples</h2><div class="examples">${cards}</div>`;
}
