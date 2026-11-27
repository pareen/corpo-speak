import { describe, expect, it } from "vitest";
import { runBotCommand } from "../src/bot-actions.js";
import { parseBotCommand } from "../src/commands.js";
import { evaluateMessage } from "../src/pipeline.js";
import { Store } from "../src/storage/db.js";

const text = "Let's circle back and leverage our synergies to move the needle";

describe("privacy and reactions", () => {
  it("records a flagged message but does not react until the channel opts in", async () => {
    const store = new Store(":memory:");
    const first = await evaluateMessage(incoming("1"), store, { useLlm: false });
    expect(first.analysis.flagged).toBe(true);
    expect(first.recorded).toBe(true);
    expect(first.react).toBe(false);
    expect(first.reason).toBe("reactions_disabled");
    expect(store.countItems()).toBe(1);

    store.setReactions("slack", "C1", true);
    const second = await evaluateMessage(incoming("2"), store, { useLlm: false });
    expect(second.react).toBe(true);
    expect(second.reason).toBe("flagged");

    const repeat = await evaluateMessage(incoming("2"), store, { useLlm: false });
    expect(repeat.react).toBe(false);
    expect(repeat.reason).toBe("duplicate");
    expect(store.countItems()).toBe(2);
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

  it("refuses to enable reactions in a direct message and requires a telegram admin", async () => {
    const store = new Store(":memory:");
    const direct = await runBotCommand({ ...command("enable"), isDirect: true }, store);
    expect(direct.text).toContain("channels and groups");
    expect(store.getChannel("slack", "C1").reactionsEnabled).toBe(false);
    const denied = await runBotCommand({ ...command("enable"), platform: "telegram", isAdmin: false }, store);
    expect(denied.text).toContain("admin");
    const allowed = await runBotCommand({ ...command("enable"), platform: "telegram", isAdmin: true }, store);
    expect(allowed.text).toContain("Reactions are on");
    expect(store.getChannel("telegram", "C1").reactionsEnabled).toBe(true);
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
