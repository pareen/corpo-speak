#!/usr/bin/env node
import { Command } from "commander";
import { parsePeriod } from "./commands.js";
import { loadConfig } from "./config.js";
import { analyzeText } from "./core/detect.js";
import { formatScan, scanTarget } from "./docs/scan.js";
import { formatAnalysis } from "./format.js";
import { startMcpHttp, startMcpStdio } from "./mcp/server.js";
import { buildReport } from "./reports/build.js";
import { renderLeaderboardCsv } from "./reports/csv.js";
import { renderHtml } from "./reports/html.js";
import { renderMarkdown } from "./reports/markdown.js";
import { writeReport, type ReportFormat } from "./reports/write.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildCultureCard, readLogo } from "./card/render.js";
import { loadOrCreateListingKey } from "./card/sign.js";
import { deleteListing, listingFromCard, postListing } from "./board/client.js";
import { seedDatabase } from "./seed.js";
import { startSlack } from "./slack/app.js";
import { openDatabase } from "./storage/open.js";
import { startTelegram } from "./telegram/app.js";
import { CorpoError, log } from "./util.js";

loadEnvFile();

const program = new Command();
program
  .name("corpo")
  .description("Score corporate jargon, keep a record of who uses it, and report on it.")
  .version("1.0.0");

program
  .command("check")
  .description("Score a message for evasion and print a direct rewrite")
  .argument("[text...]", "text to score; use - or omit it to read stdin")
  .option("-t, --threshold <number>", "flag line from 0 to 100", parseThreshold)
  .option("--json", "print the analysis as JSON")
  .option("--no-llm", "stay on the rules scorer even if an API key is set")
  .action(async (parts: string[], options: { threshold?: number; json?: boolean; llm?: boolean }) => {
    const text = await takeText(parts);
    const analysis = await analyzeText(text, { threshold: options.threshold, useLlm: options.llm });
    if (options.json) console.log(JSON.stringify(analysis, null, 2));
    else console.log(formatAnalysis(analysis, process.stdout.isTTY));
  });

program
  .command("scan")
  .description("Score a local file (.md, .txt, .docx, .pdf) or a Google Docs URL")
  .argument("<file-or-url>", "path or https://docs.google.com/document/d/…")
  .option("-a, --author <name>", "attribute the file to this person")
  .option("--no-save", "do not write passages into the database")
  .option("--json", "print the scan as JSON")
  .option("--no-llm", "stay on the rules scorer")
  .action(async (target: string, options: { author?: string; save?: boolean; json?: boolean; llm?: boolean }) => {
    const store = options.save === false ? undefined : await openDatabase();
    const result = await scanTarget(target, {
      author: options.author,
      save: options.save,
      store,
      useLlm: options.llm,
    });
    if (options.json) console.log(JSON.stringify(result, null, 2));
    else console.log(formatScan(result));
  });

program
  .command("report")
  .description("Print or write a leaderboard for the stored messages")
  .option("-p, --platform <name>", "slack, telegram, document, cli, or mcp")
  .option("-c, --channel <id-or-name>", "channel id or name")
  .option("--person <name>", "author id or part of a display name")
  .option("--from <date>", "YYYY-MM-DD")
  .option("--to <date>", "YYYY-MM-DD")
  .option("-f, --format <format>", "md, html, csv, json, or all", "md")
  .option("-o, --out <path>", "file or basename to write")
  .option("--no-seed", "do not load the demo corpus when the database is empty")
  .action(
    async (options: {
      platform?: string;
      channel?: string;
      person?: string;
      from?: string;
      to?: string;
      format: string;
      out?: string;
      seed?: boolean;
    }) => {
      const format = parseFormat(options.format);
      const store = await openDatabase();
      if (options.seed !== false && (await Promise.resolve(store.countItems())) === 0) {
        const count = await seedDatabase(store);
        log(`Database was empty. Loaded ${count} demo messages. Pass --no-seed to skip that.`);
      }
      const filter = {
        platform: options.platform,
        channel: options.channel,
        person: options.person,
        from: parseBoundary(options.from, false),
        to: parseBoundary(options.to, true),
      };
      const items = await Promise.resolve(store.listItems(filter));
      const report = buildReport(items, { filter, threshold: loadConfig().threshold });
      const out = format === "all" && !options.out ? "reports/corpo-report" : options.out;
      if (out) {
        const written = writeReport(report, items, format, out);
        console.log(written.join("\n"));
        return;
      }
      if (format === "html") console.log(renderHtml(report));
      else if (format === "csv") console.log(renderLeaderboardCsv(report));
      else if (format === "json") console.log(JSON.stringify(report, null, 2));
      else console.log(renderMarkdown(report));
    },
  );

program
  .command("card")
  .description("Render a culture card from stored aggregates, and optionally publish it")
  .argument("[period]", "7d, 30d, 90d, quarter, or ever", "30d")
  .option("-o, --out <dir>", "directory for the PNGs and caption", "reports/card")
  .option("--from <date>", "YYYY-MM-DD")
  .option("--to <date>", "YYYY-MM-DD")
  .option("--publish", "post the signed aggregate to the board")
  .option("--unpublish", "remove this instance's listing")
  .option("--hiring", "mark the org as hiring")
  .option("--no-hiring", "do not mark the org as hiring")
  .action(async (period: string, options: { out: string; from?: string; to?: string; publish?: boolean; unpublish?: boolean; hiring?: boolean; noHiring?: boolean }) => {
    const config = loadConfig();
    const keys = loadOrCreateListingKey(config.listingKeyPath);
    if (options.unpublish) {
      console.log(await deleteListing(config.boardUrl, keys.publicKey, keys.privateKey));
      return;
    }
    const now = Date.now();
    const range = options.from || options.to
      ? {
          from: parseBoundary(options.from, false),
          to: parseBoundary(options.to, true),
          label: `${options.from ?? "start"} to ${options.to ?? "now"}`,
        }
      : parsePeriod(period, now);
    if (!range) throw new CorpoError("Period must be 7d, 30d, 90d, quarter, or ever.");
    const store = await openDatabase();
    const items = await Promise.resolve(store.listItems({ from: range.from, to: range.to }));
    const logo = config.orgLogo ? await readLogo(config.orgLogo).catch(() => undefined) : undefined;
    const hiring = options.noHiring ? false : options.hiring === true ? true : config.hiring;
    const card = await buildCultureCard(items, range, {
      orgName: config.orgName,
      website: config.orgWebsite,
      sector: config.orgSector,
      hiring,
      careersUrl: config.careersUrl,
      publicUrl: config.publicUrl,
      logoBytes: logo?.bytes,
      logoMime: logo?.mime,
    }, now);
    mkdirSync(options.out, { recursive: true });
    writeFileSync(path.join(options.out, "card-x.png"), card.pngs.x);
    writeFileSync(path.join(options.out, "card-linkedin.png"), card.pngs.linkedin);
    writeFileSync(path.join(options.out, "card-og.png"), card.pngs.og);
    writeFileSync(path.join(options.out, "caption.txt"), `${card.caption}\n\nX: ${card.xIntent}\n${card.linkedInIntent ? `LinkedIn: ${card.linkedInIntent}\n` : "LinkedIn: set CORPO_PUBLIC_URL to the page that hosts this card.\n"}`);
    console.log(card.caption);
    console.log("");
    console.log(path.join(options.out, "card-x.png"));
    console.log(path.join(options.out, "card-linkedin.png"));
    console.log(path.join(options.out, "card-og.png"));
    console.log(card.xIntent);
    if (options.publish) {
      const listing = listingFromCard(card, keys.publicKey, keys.privateKey);
      console.log(await postListing(config.boardUrl, listing, card.pngs.x));
    } else {
      console.log("Publish to board: corpo card --publish. That sends the aggregate only.");
    }
  });

program
  .command("seed")
  .description("Load the demo corpus so reports have something to show")
  .option("--reset", "delete every stored row before loading the demo")
  .action(async (options: { reset?: boolean }) => {
    const count = await seedDatabase(await openDatabase(), { reset: options.reset });
    log(options.reset ? `Reset the database and loaded ${count} demo messages.` : `Loaded ${count} demo messages.`);
  });

program
  .command("slack")
  .description("Run the Slack bot in Socket Mode")
  .action(async () => {
    await startSlack();
  });

program
  .command("telegram")
  .description("Run the Telegram bot with long polling")
  .action(async () => {
    await startTelegram();
  });

program
  .command("mcp")
  .description("Serve the tools over MCP. Stdio by default; pass --http for Streamable HTTP.")
  .option("--http <port>", "listen for Streamable HTTP on this port")
  .option("--host <host>", "bind address when --http is set", "127.0.0.1")
  .action(async (options: { http?: string; host: string }) => {
    if (options.http) {
      const port = Number(options.http);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new CorpoError("--http needs a port from 1 to 65535.");
      await startMcpHttp({ port, host: options.host });
      return;
    }
    await startMcpStdio();
  });

program.parseAsync(process.argv).catch((error: unknown) => {
  if (error instanceof CorpoError) log(error.message);
  else log(error instanceof Error ? (error.stack ?? error.message) : String(error));
  process.exitCode = 1;
});

function loadEnvFile(): void {
  const file = process.env.CORPO_ENV_FILE || ".env";
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (process.env[key] !== undefined) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[key] = value;
  }
}

function parseThreshold(value: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    throw new CorpoError("--threshold must be a number from 0 to 100.");
  }
  return number;
}

function parseFormat(value: string): ReportFormat {
  const format = value.toLowerCase();
  if (format === "md" || format === "html" || format === "csv" || format === "json" || format === "all") return format;
  throw new CorpoError("--format must be md, html, csv, json, or all.");
}

async function takeText(parts: string[]): Promise<string> {
  if (parts.length === 0 || (parts.length === 1 && parts[0] === "-")) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    const text = Buffer.concat(chunks).toString("utf8").trim();
    if (!text) throw new CorpoError("No text to score. Pass a sentence or pipe one in.");
    return text;
  }
  return parts.join(" ").trim();
}

function parseBoundary(value: string | undefined, end: boolean): number | undefined {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split("-").map(Number) as [number, number, number];
    return end ? Date.UTC(year, month - 1, day, 23, 59, 59, 999) : Date.UTC(year, month - 1, day);
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) throw new CorpoError(`Could not parse date "${value}". Use YYYY-MM-DD.`);
  return parsed;
}
