import { afterEach, describe, expect, it } from "vitest";
import { runBotCommand } from "../src/bot-actions.js";
import { parseBotCommand } from "../src/commands.js";
import { evaluateMessage } from "../src/pipeline.js";
import { clearSeen } from "../src/seen.js";
import { NullStore } from "../src/storage/null-store.js";
import { Store } from "../src/storage/db.js";

afterEach(() => {
  clearSeen();
  delete process.env.CORPO_RETENTION;
  delete process.env.SLACK_REACTION_CHANNELS;
});

const text = "Let's circle back and leverage our synergies to move the needle";

describe("privacy and reactions", () => {
  it("reacts by default, stops after an admin disables the channel, and ignores a duplicate", async () => {
    const store = new Store(":memory:");
    const first = await evaluateMessage(incoming("1"), store, { useLlm: false });
    expect(first.analysis.flagged).toBe(true);
    expect(first.recorded).toBe(true);
    expect(first.react).toBe(true);
    expect(first.reason).toBe("flagged");
    expect(store.countItems()).toBe(1);

    store.setReactions("slack", "C1", false);
    const held = await evaluateMessage(incoming("2"), store, { useLlm: false });
    expect(held.react).toBe(false);
    expect(held.reason).toBe("reactions_disabled");

    store.setReactions("slack", "C1", true);
    const second = await evaluateMessage(incoming("3"), store, { useLlm: false });
    expect(second.react).toBe(true);

    const repeat = await evaluateMessage(incoming("3"), store, { useLlm: false });
    expect(repeat.react).toBe(false);
    expect(repeat.reason).toBe("duplicate");
    expect(store.countItems()).toBe(3);
    store.close();
  });

  it("still reacts when nothing is stored, and dedupes on the message id", async () => {
    const empty = new NullStore();
    const first = await evaluateMessage(incoming("n1"), empty, { useLlm: false });
    expect(first.recorded).toBe(false);
    expect(first.react).toBe(true);
    expect(first.reason).toBe("flagged");
    const again = await evaluateMessage(incoming("n1"), empty, { useLlm: false });
    expect(again.reason).toBe("duplicate");
    expect(again.react).toBe(false);

    process.env.CORPO_RETENTION = "none";
    const store = new Store(":memory:");
    const scored = await evaluateMessage(incoming("n2"), store, { useLlm: false });
    expect(scored.react).toBe(true);
    expect(scored.recorded).toBe(false);
    expect(store.countItems()).toBe(0);
    store.close();
  });

  it("keeps the author and a short span when retention is scores, not the message", async () => {
    process.env.CORPO_RETENTION = "scores";
    const store = new Store(":memory:");
    const decision = await evaluateMessage(incoming("s1"), store, { useLlm: false });
    expect(decision.recorded).toBe(true);
    const row = store.listItems()[0];
    expect(row?.authorName).toBe("Dana Cho");
    expect(row?.text).toBe("");
    expect(row?.rewrite).toBe("");
    const span = (row?.findings ?? []).map((finding) => finding.text).join("");
    expect(span.length).toBeLessThanOrEqual(80);
    expect(span).not.toBe(text);
    store.close();
  });

  it("does not flag a clean message", async () => {
    const store = new Store(":memory:");
    const decision = await evaluateMessage(
      { ...incoming("3"), text: "Please send the Q3 numbers by Friday." },
      store,
      { useLlm: false },
    );
    expect(decision.react).toBe(false);
    expect(decision.reason).toBe("below_threshold");
    store.close();
  });

  it("refuses a Slack opt-out and still scores the person", async () => {
    const store = new Store(":memory:");
    const reply = await runBotCommand(command("optout"), store);
    expect(reply.text).toContain("no personal opt-out");
    expect(store.isOptedOut("slack", "U1")).toBe(false);
    store.setReactions("slack", "C1", true);
    const decision = await evaluateMessage(incoming("4"), store, { useLlm: false });
    expect(decision.reason).not.toBe("opted_out");
    expect(decision.recorded).toBe(true);
    store.close();
  });

  it("deletes Telegram history after opt-out", async () => {
    const store = new Store(":memory:");
    store.setReactions("telegram", "C1", true);
    await evaluateMessage({ ...incoming("4"), platform: "telegram" }, store, { useLlm: false });
    expect(store.countItems()).toBe(1);
    store.optOut("telegram", "U1");
    expect(store.countItems()).toBe(0);
    const hidden = await evaluateMessage({ ...incoming("5"), platform: "telegram" }, store, { useLlm: false });
    expect(hidden.reason).toBe("opted_out");
    expect(hidden.recorded).toBe(false);
    expect(store.listItems().map((item) => item.authorId)).not.toContain("U1");
    const back = await runBotCommand({ ...command("optin"), platform: "telegram" }, store);
    expect(back.text).toContain("opted back in");
    expect(store.isOptedOut("telegram", "U1")).toBe(false);
    store.close();
  });

  it("refuses to enable reactions in a direct message and requires an admin", async () => {
    const store = new Store(":memory:");
    store.setReactions("slack", "C1", false);
    const direct = await runBotCommand({ ...command("enable"), isDirect: true }, store);
    expect(direct.text).toContain("channels and groups");
    expect(store.getChannel("slack", "C1").reactionsEnabled).toBe(false);
    const denied = await runBotCommand({ ...command("enable"), platform: "telegram", isAdmin: false }, store);
    expect(denied.text).toContain("admin");
    const slackDenied = await runBotCommand({ ...command("enable"), isAdmin: false }, store);
    expect(slackDenied.text).toContain("admin");
    const allowed = await runBotCommand({ ...command("enable"), platform: "telegram", isAdmin: true }, store);
    expect(allowed.text).toContain("Reactions are on");
    expect(store.getChannel("telegram", "C1").reactionsEnabled).toBe(true);
    const missing = await runBotCommand({ ...command("card") }, new NullStore());
    expect(missing.text).toContain("neon.tech");
    store.close();
  });
});

describe("command parsing", () => {
  const now = Date.UTC(2026, 10, 26, 12);

  it("reads report channel and period in either order", () => {
    const report = parseBotCommand("report #leadership 7d", now);
    expect(report).toMatchObject({ kind: "report", channel: "leadership", allChannels: false });
    if (report.kind === "report") expect(report.range.label).toBe("last 7 days");
    const all = parseBotCommand("report all ever", now);
    expect(all).toMatchObject({ kind: "report", allChannels: true });
    if (all.kind === "report") expect(all.range.label).toBe("all time");
  });

  it("treats a bare sentence as a check", () => {
    expect(parseBotCommand("circle back tomorrow", now)).toMatchObject({
      kind: "check",
      text: "circle back tomorrow",
    });
  });
});

function incoming(id: string) {
  return {
    platform: "slack" as const,
    channelId: "C1",
    channelName: "#leadership",
    authorId: "U1",
    authorName: "Dana Cho",
    text,
    timestamp: Date.UTC(2026, 10, 26, 15),
    sourceRef: `slack:${id}`,
  };
}

function command(text: string) {
  return {
    platform: "slack" as const,
    channelId: "C1",
    channelName: "#leadership",
    userId: "U1",
    userName: "Dana Cho",
    isDirect: false,
    isAdmin: true,
    text,
    now: Date.UTC(2026, 10, 26, 15),
  };
}
