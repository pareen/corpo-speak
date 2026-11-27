import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as slackEvents } from "../api/slack/events.js";
import { handleMcpRpc } from "../src/http/mcp-http.js";
import { seedReport } from "../src/http/report-data.js";
import { clearSeen } from "../src/seen.js";
import { Store } from "../src/storage/db.js";
import {
  handleSlackCommand,
  handleSlackEvent,
  handleTelegramUpdate,
  slackReactionsAllowed,
  verifySlackSignature,
} from "../src/http/slack-webhook.js";

afterEach(() => {
  clearSeen();
  delete process.env.SLACK_SIGNING_SECRET;
});

describe("serverless http", () => {
  it("verifies a Slack signature and rejects a stale one", () => {
    const secret = "signing-secret";
    const raw = '{"type":"url_verification","challenge":"abc"}';
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = `v0=${createHmac("sha256", secret).update(`v0:${timestamp}:${raw}`).digest("hex")}`;
    expect(verifySlackSignature(raw, timestamp, signature, secret)).toBe(true);
    expect(verifySlackSignature(raw, "1", signature, secret)).toBe(false);
  });

  it("answers the Slack URL challenge and reacts only inside the allow-list", async () => {
    const challenge = await handleSlackEvent({ type: "url_verification", challenge: "abc" }, {});
    expect(challenge.json).toEqual({ challenge: "abc" });
    const scored = await handleSlackEvent(
      {
        type: "event_callback",
        event: { type: "message", text: "Let's circle back and leverage our synergies to move the needle", user: "U1", channel: "C1", ts: "1.2" },
      },
      {},
    );
    expect(scored.json).toMatchObject({ flagged: true, reacted: false });
    expect(slackReactionsAllowed("C1", {})).toBe(true);
    expect(slackReactionsAllowed("C1", { SLACK_REACTION_CHANNELS: "C9" })).toBe(false);
    expect(slackReactionsAllowed("C1", { SLACK_REACTION_CHANNELS: "none" })).toBe(false);
    expect(slackReactionsAllowed("C1", { SLACK_REACTION_CHANNELS: "*" })).toBe(true);
  });

  it("acks a Slack retry before scoring", async () => {
    process.env.SLACK_SIGNING_SECRET = "signing-secret";
    const raw = JSON.stringify({
      type: "event_callback",
      event_id: "Ev-retry",
      event: { type: "message", text: "Let's circle back and leverage our synergies to move the needle", user: "U1", channel: "C1", ts: "4.4" },
    });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = `v0=${createHmac("sha256", "signing-secret").update(`v0:${timestamp}:${raw}`).digest("hex")}`;
    const response = await slackEvents(new Request("https://example.test/api/slack/events", {
      method: "POST",
      headers: {
        "x-slack-request-timestamp": timestamp,
        "x-slack-signature": signature,
        "x-slack-retry-num": "1",
      },
      body: raw,
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true, duplicate: true });
  });

  it("treats a repeated Slack message as a duplicate when the store already saw it", async () => {
    const store = new Store(":memory:");
    const body = {
      type: "event_callback",
      event_id: "Ev-1",
      event: { type: "message", text: "Let's circle back and leverage our synergies to move the needle", user: "U1", channel: "C1", ts: "9.1" },
    };
    const first = await handleSlackEvent(body, {}, { store });
    expect(first.json).toMatchObject({ flagged: true });
    clearSeen();
    const second = await handleSlackEvent(body, {}, { store });
    expect(second.status).toBe(200);
    expect(second.json).toEqual({ ok: true, duplicate: true });
    expect(store.countItems()).toBe(1);
    store.close();
  });

  it("logs a Slack reaction the API refuses", async () => {
    const errors: string[] = [];
    const logged = vi.spyOn(console, "error").mockImplementation((message?: unknown) => {
      errors.push(String(message));
    });
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: false, error: "invalid_name" }));
    const result = await handleSlackEvent(
      {
        type: "event_callback",
        event_id: "Ev-react",
        event: { type: "message", text: "Let's circle back and leverage our synergies to move the needle", user: "U1", channel: "C9", ts: "8.8" },
      },
      { SLACK_BOT_TOKEN: "xoxb-test", SLACK_REACTION: "not-an-emoji" },
    );
    expect(result.json).toMatchObject({ flagged: true, reacted: false });
    expect(errors.join("\n")).toContain("Slack reaction failed: invalid_name");
    logged.mockRestore();
    fetched.mockRestore();
  });

  it("logs a Telegram reaction the API refuses", async () => {
    const errors: string[] = [];
    const logged = vi.spyOn(console, "error").mockImplementation((message?: unknown) => {
      errors.push(String(message));
    });
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: false, description: "Bad Request: REACTION_INVALID" }));
    await handleTelegramUpdate(
      {
        message: {
          message_id: 8,
          text: "Let's circle back and leverage our synergies to move the needle",
          chat: { id: 42 },
          from: { is_bot: false, first_name: "Samira" },
        },
      },
      { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_REACTION: "👀" },
    );
    expect(errors.join("\n")).toContain("Telegram reaction failed: Bad Request: REACTION_INVALID");
    logged.mockRestore();
    fetched.mockRestore();
  });

  it("scores a slash-command check against the rules", async () => {
    const text = await handleSlackCommand(new URLSearchParams({ text: "check We're exploring options and will share more when appropriate.", channel_id: "C1", channel_name: "leadership" }), {});
    expect(text).toContain("EVASIVE");
    expect(text).toContain("exploring options");
  });

  it("answers Telegram /check without calling Telegram when no token is set", async () => {
    const result = await handleTelegramUpdate(
      { message: { message_id: 3, text: "/check circle back tomorrow", chat: { id: -100 }, from: { is_bot: false, first_name: "Samira" } } },
      {},
    );
    expect(result.status).toBe(200);
    expect(result.text.toLowerCase()).toContain("circle back");
  });

  it("serves the demo leaderboard without a database", async () => {
    const { report, note } = await seedReport({});
    expect(note).toContain("demo corpus");
    expect(report.people[0]?.authorName).toBe("Dana Cho");
    expect(report.totals.messages).toBeGreaterThan(10);
  });

  it("speaks stateless MCP JSON-RPC", async () => {
    const init = await handleMcpRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} });
    expect(init.body).toMatchObject({ result: { serverInfo: { name: "corpo-speak" } } });
    const listed = await handleMcpRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(JSON.stringify(listed.body)).toContain("score_text");
    const scored = await handleMcpRpc({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "score_text", arguments: { text: "Let's circle back and leverage our synergies to move the needle" } },
    });
    expect(JSON.stringify(scored.body)).toContain("heuristic");
    const notice = await handleMcpRpc({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notice.status).toBe(202);
  });
});
