import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMcpServer, startMcpHttp } from "../src/mcp/server.js";
import { seedDatabase } from "../src/seed.js";
import { Store } from "../src/storage/db.js";

describe("MCP server", () => {
  it("scores text and returns a leaderboard over stdio-equivalent in-memory transport", async () => {
    const store = new Store(":memory:");
    await seedDatabase(store);
    const server = createMcpServer(store);
    const client = new Client({ name: "test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    const scored = await client.callTool({
      name: "score_text",
      arguments: { text: "Let's circle back and leverage our synergies to move the needle" },
    });
    const scoredText = textOf(scored);
    expect(scoredText).toContain("heuristic");
    expect(scoredText).toContain("circle back");
    const board = await client.callTool({
      name: "get_leaderboard",
      arguments: { platform: "slack" },
    });
    expect(textOf(board)).toContain("Dana Cho");
    const report = await client.callTool({
      name: "get_report",
      arguments: { person: "Evan", format: "markdown" },
    });
    expect(textOf(report)).toContain("Evan Brooks");
    await client.close();
    await server.close();
    store.close();
  });

  it("scans a local file through the scan_document tool", async () => {
    const store = new Store(":memory:");
    const dir = mkdtempSync(path.join(tmpdir(), "corpo-mcp-"));
    const file = path.join(dir, "note.txt");
    writeFileSync(file, "Let's circle back and leverage our synergies to move the needle");
    const server = createMcpServer(store);
    const client = new Client({ name: "test", version: "0.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
    const scanned = await client.callTool({ name: "scan_document", arguments: { path: file, save: true } });
    expect(textOf(scanned)).toContain("move the needle");
    expect(store.countItems()).toBe(1);
    await client.close();
    store.close();
  });

});

describe("MCP HTTP", () => {
  let server: Server;
  let store: Store;
  let port = 0;

  beforeAll(async () => {
    store = new Store(":memory:");
    server = await startMcpHttp({ port: 0, host: "127.0.0.1", store });
    const address = server.address();
    port = typeof address === "object" && address ? address.port : 0;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    store.close();
  });

  it("answers /health on an ephemeral port", async () => {
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ ok: true });
  });
});

function textOf(result: { content?: Array<{ type: string; text?: string }> }): string {
  return (result.content ?? []).map((part) => part.text ?? "").join("\n");
}
