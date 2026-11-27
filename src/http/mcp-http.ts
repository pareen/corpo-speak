import { analyzeText } from "../core/detect.js";
import { parseGoogleDocId } from "../docs/google.js";
import { formatScan, scanTarget } from "../docs/scan.js";
import { databaseRequired } from "../copy.js";
import { cultureCardTool } from "../mcp/tools.js";
import { openWebhookStore } from "../storage/open.js";
import { NullStore } from "../storage/null-store.js";
import { seedReport } from "./report-data.js";

const PROTOCOL = "2025-03-26";

const TOOLS = [
  {
    name: "score_text",
    description: "Score a message for evasion. Returns 0-100, tactics, what it hides, and a direct rewrite.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        threshold: { type: "number" },
      },
      required: ["text"],
    },
  },
  {
    name: "translate_corpo_speak",
    description: "Rewrite jargon-heavy workplace text into plain English.",
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  },
  {
    name: "get_report",
    description: "Leaderboard from the built-in demo corpus. Live bot traffic is not stored on this serverless deployment. Filters: platform, channel, person, from, to.",
    inputSchema: {
      type: "object",
      properties: {
        platform: { type: "string" },
        channel: { type: "string" },
        person: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
      },
    },
  },
  {
    name: "get_leaderboard",
    description: "Per-person ranking from the demo corpus. Same filters as get_report.",
    inputSchema: {
      type: "object",
      properties: {
        platform: { type: "string" },
        channel: { type: "string" },
        person: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
      },
    },
  },
  {
    name: "scan_document",
    description: "Score a Google Docs URL. Local files are not available on this host; use the CLI for those.",
    inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  },
  {
    name: "culture_card",
    description: "Aggregate culture card from messages stored on this deployment. Needs CORPO_DATABASE_URL. Does not include message text.",
    inputSchema: {
      type: "object",
      properties: {
        period: { type: "string" },
        publish: { type: "boolean" },
      },
    },
  },
];

interface RpcMessage {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown>; protocolVersion?: string };
}

export async function handleMcpRpc(message: RpcMessage): Promise<{ status: number; body: unknown | null }> {
  if (message.id === undefined || message.id === null) return { status: 202, body: null };
  try {
    const result = await dispatch(message);
    return { status: 200, body: { jsonrpc: "2.0", id: message.id, result } };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return { status: 200, body: { jsonrpc: "2.0", id: message.id, error: { code: -32603, message: text } } };
  }
}

async function dispatch(message: RpcMessage): Promise<unknown> {
  switch (message.method) {
    case "initialize":
      return {
        protocolVersion: message.params?.protocolVersion || PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "corpo-speak", version: "1.0.0" },
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: TOOLS };
    case "tools/call":
      return callTool(message.params?.name ?? "", message.params?.arguments ?? {});
    default:
      throw new Error(`Unknown method ${message.method ?? ""}`);
  }
}

async function callTool(name: string, args: Record<string, unknown>) {
  if (name === "score_text" || name === "translate_corpo_speak") {
    const text = String(args.text ?? "");
    const threshold = typeof args.threshold === "number" ? args.threshold : undefined;
    const analysis = await analyzeText(text, { threshold });
    const payload =
      name === "score_text"
        ? analysis
        : {
            rewrite: analysis.rewrite,
            score: analysis.score,
            verdict: analysis.verdict,
            hiding: analysis.hiding,
            questions: analysis.questions,
            findings: analysis.findings.map((finding) => ({ text: finding.text, tactic: finding.tactic, why: finding.why })),
          };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
  }
  if (name === "get_report" || name === "get_leaderboard") {
    const { report, markdown, note } = await seedReport({
      platform: stringArg(args.platform),
      channel: stringArg(args.channel),
      person: stringArg(args.person),
      from: dateArg(args.from),
      to: dateArg(args.to),
    });
    const payload =
      name === "get_leaderboard"
        ? {
            note,
            people: report.people.map((person) => ({
              name: person.authorName,
              messages: person.count,
              average: person.avgScore,
              flagRate: person.flagRate,
              load: person.load,
              pattern: person.pattern,
            })),
          }
        : { note, markdown, report };
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
  }
  if (name === "culture_card") {
    const store = await openWebhookStore();
    if (store instanceof NullStore) {
      return { isError: true, content: [{ type: "text", text: databaseRequired() }] };
    }
    try {
      const card = await cultureCardTool(store, typeof args.period === "string" ? args.period : "30d", args.publish === true);
      return {
        content: [
          { type: "text", text: JSON.stringify({ caption: card.caption, xIntent: card.xIntent, linkedInIntent: card.linkedInIntent, stats: card.stats, published: card.published }, null, 2) },
          { type: "image", data: card.pngX.toString("base64"), mimeType: "image/png" },
        ],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { isError: true, content: [{ type: "text", text: message }] };
    }
  }
  if (name === "scan_document") {
    const target = String(args.path ?? "");
    if (!parseGoogleDocId(target)) {
      return {
        isError: true,
        content: [{ type: "text", text: "This host only scans Google Docs URLs. Local files stay on the CLI: corpo scan <file>." }],
      };
    }
    const result = await scanTarget(target, { save: false, useLlm: false });
    return { content: [{ type: "text", text: formatScan(result) }] };
  }
  throw new Error(`Unknown tool ${name}`);
}

function stringArg(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function dateArg(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day);
}
