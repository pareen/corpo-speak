import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import type { Server } from "node:http";
import { z } from "zod";
import { openDatabase, type AnyStore } from "../storage/open.js";
import { CorpoError, log } from "../util.js";
import { cultureCardTool, reportFromStore, scanDocumentTool, scoreTextTool, translateTool } from "./tools.js";

export function createMcpServer(store: AnyStore): McpServer {
  const server = new McpServer({ name: "corpo-speak", version: "1.0.0" });

  server.registerTool(
    "score_text",
    {
      title: "Score text",
      description:
        "Score a workplace message for evasion: missing owner, date, number, buried news, or a reply that dodges the question. Returns a score, the tactics, and a direct rewrite. Uses an OpenAI-compatible model when CORPO_LLM_API_KEY is set, otherwise a structural heuristic.",
      inputSchema: {
        text: z.string().describe("The message or paragraph to score"),
        threshold: z.number().min(0).max(100).optional().describe("Score at or above this is flagged"),
      },
    },
    async ({ text, threshold }) => jsonResult(await scoreTextTool(text, threshold)),
  );

  server.registerTool(
    "translate_corpo_speak",
    {
      title: "Translate corpo speak",
      description: "Rewrite jargon-heavy workplace text into plain English and list what each phrase actually means.",
      inputSchema: {
        text: z.string().describe("Jargon-heavy text"),
      },
    },
    async ({ text }) => jsonResult(await translateTool(text)),
  );

  server.registerTool(
    "scan_document",
    {
      title: "Scan a document",
      description:
        "Score a local .md, .txt, .docx, or .pdf file, or a Google Docs URL. Attributes local files to the document author when the file has one, and Google Docs body text to the owner. Comments are attributed to their authors.",
      inputSchema: {
        path: z.string().describe("Filesystem path or Google Docs URL"),
        save: z.boolean().optional().describe("Store the passages for later reports. Defaults to true."),
      },
    },
    async ({ path, save }) => {
      try {
        return jsonResult(await scanDocumentTool(path, store, save !== false));
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "get_report",
    {
      title: "Get a report",
      description:
        "Leaderboard of who avoids being direct: average score, flag rate, avoidance pattern, worst examples and rewrites. Filter by platform, channel, person, and date range.",
      inputSchema: {
        platform: z.string().optional().describe("slack, telegram, document, cli, or mcp"),
        channel: z.string().optional().describe("Channel id or name"),
        person: z.string().optional().describe("Author id or part of a display name"),
        from: z.string().optional().describe("Start date, YYYY-MM-DD"),
        to: z.string().optional().describe("End date, YYYY-MM-DD"),
        format: z.enum(["json", "markdown"]).optional().describe("Defaults to JSON, with markdown included either way"),
      },
    },
    async (args) => {
      try {
        const { report, markdown } = await reportFromStore(store, args);
        if (args.format === "markdown") return jsonResult({ markdown, report });
        return jsonResult({ report, markdown });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "get_leaderboard",
    {
      title: "Get the leaderboard",
      description: "Per-person ranking for a platform, channel, person, or date range. Sorted by total score.",
      inputSchema: {
        platform: z.string().optional(),
        channel: z.string().optional(),
        person: z.string().optional(),
        from: z.string().optional(),
        to: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const { report } = await reportFromStore(store, args);
        return jsonResult({
          filter: report.filterLabel,
          people: report.people.map((person) => ({
            name: person.authorName,
            id: person.authorId,
            messages: person.count,
            average: person.avgScore,
            flagRate: person.flagRate,
            load: person.load,
            pattern: person.pattern,
            topTactic: person.topTactics[0]?.tactic ?? null,
          })),
        });
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  server.registerTool(
    "culture_card",
    {
      title: "Culture card",
      description:
        "Aggregate culture card for the stored window: directness, flag rate, strengths, trend, tier. Optional publish posts the signed totals and card image to the board. Message text and names are not included.",
      inputSchema: {
        period: z.string().optional().describe("7d, 30d, 90d, quarter, or ever. Default 30d."),
        publish: z.boolean().optional().describe("Post the signed aggregate to the board."),
      },
    },
    async ({ period, publish }) => {
      try {
        const card = await cultureCardTool(store, period ?? "30d", publish === true);
        return {
          content: [
            { type: "text" as const, text: JSON.stringify({ caption: card.caption, xIntent: card.xIntent, linkedInIntent: card.linkedInIntent, stats: card.stats, published: card.published }, null, 2) },
            { type: "image" as const, data: card.pngX.toString("base64"), mimeType: "image/png" },
          ],
        };
      } catch (error) {
        return errorResult(error);
      }
    },
  );

  return server;
}

export async function startMcpStdio(store?: AnyStore): Promise<void> {
  const server = createMcpServer(store ?? (await openDatabase()));
  const transport = new StdioServerTransport();
  await server.connect(transport);
  log("MCP server is speaking stdio. Logs stay on stderr.");
}

export function startMcpHttp(options: { port: number; host?: string; store?: AnyStore }): Promise<Server> {
  const host = options.host ?? "127.0.0.1";
  const allowedHosts = (process.env.CORPO_MCP_HOSTS ?? "localhost,127.0.0.1,::1")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const app = createMcpExpressApp({ host, allowedHosts });
  app.get("/health", (_req, res) => {
    res.status(200).json({ ok: true, service: "corpo-speak" });
  });
  app.post("/mcp", async (req, res) => {
    const server = createMcpServer(options.store ?? (await openDatabase()));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      res.on("close", () => {
        void transport.close();
        void server.close();
      });
    } catch (error) {
      log(error instanceof Error ? error.message : String(error));
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "MCP request failed" }, id: null });
      }
      void transport.close();
      void server.close();
    }
  });
  return new Promise((resolve, reject) => {
    const listening = app.listen(options.port, host, () => {
      log(`MCP HTTP listening on http://${host}:${options.port}/mcp`);
      resolve(listening);
    });
    listening.on("error", reject);
  });
}

function jsonResult(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function errorResult(error: unknown) {
  const message = error instanceof CorpoError ? error.message : error instanceof Error ? error.message : String(error);
  return { isError: true, content: [{ type: "text" as const, text: message }] };
}
