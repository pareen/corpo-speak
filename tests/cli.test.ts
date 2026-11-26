import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createSlackApp } from "../src/slack/app.js";
import { createTelegramBot, resolveTelegramReaction } from "../src/telegram/app.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsx = path.join(root, "node_modules/tsx/dist/cli.mjs");

function run(args: string[], env: NodeJS.ProcessEnv = {}) {
  return spawnSync(process.execPath, [tsx, "src/cli.ts", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, CORPO_LLM_API_KEY: "", ...env },
  });
}

describe("CLI", () => {
  it("flags the canonical sentence in rules-only mode", () => {
    const result = run(["check", "Let's circle back and leverage our synergies to move the needle"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("FLAGGED");
    expect(result.stdout).toContain("circle back");
    expect(result.stdout).toContain("move the needle");
    expect(result.stdout).toContain("Let's talk again later and use our teamwork to make a real difference");
    expect(result.stdout).toContain("via rules");
  });

  it("writes a demo report when the database is empty", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "corpo-cli-"));
    const db = path.join(dir, "corpo.sqlite");
    const out = path.join(dir, "demo");
    const result = run(["report", "--format", "all", "--out", out], { CORPO_DB_PATH: db });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`${out}.md`);
    expect(result.stdout).toContain(`${out}.html`);
    expect(result.stderr).toContain("demo messages");
  });
});

describe("bot entrypoints", () => {
  it("constructs Slack and Telegram clients without connecting", () => {
    const slack = createSlackApp({ botToken: "xoxb-test", appToken: "xapp-test" });
    expect(slack).toBeTruthy();
    const telegram = createTelegramBot("123456:ABC-DEF");
    expect(telegram).toBeTruthy();
    telegram.stop();
    expect(resolveTelegramReaction("💩")).toBe("💩");
    expect(resolveTelegramReaction("nope")).toBe("🤡");
  });
});
