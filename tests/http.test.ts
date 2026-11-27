import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleMcpRpc } from "../src/http/mcp-http.js";
import { seedReport } from "../src/http/report-data.js";
import {
  handleSlackCommand,
  handleSlackEvent,
  handleTelegramUpdate,
  slackReactionsAllowed,
  verifySlackSignature,
} from "../src/http/slack-webhook.js";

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
