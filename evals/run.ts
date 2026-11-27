import { readFileSync } from "node:fs";
import { analyzeText } from "../src/core/detect.js";
import { TACTICS, type Tactic, type Verdict } from "../src/types.js";

interface Case {
  id: string;
  kind: string;
  text: string;
  context?: string;
  verdict: Verdict;
  tactics: Tactic[];
  rationale: string;
  split: "train" | "test";
  note?: string;
}

const VERDICTS: Verdict[] = ["direct", "mixed", "evasive"];
const KINDS = ["slack", "telegram", "email", "status", "incident", "investor", "reply"];

const cases = JSON.parse(readFileSync(new URL("./corpus.json", import.meta.url), "utf8")) as Case[];

export function validateCorpus(items: Case[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  if (items.length < 100) errors.push(`corpus has ${items.length} items, want at least 100`);
  for (const item of items) {
    if (ids.has(item.id)) errors.push(`duplicate id ${item.id}`);
    ids.add(item.id);
    if (!VERDICTS.includes(item.verdict)) errors.push(`${item.id} bad verdict`);
    if (item.split !== "train" && item.split !== "test") errors.push(`${item.id} bad split`);
    if (!KINDS.includes(item.kind)) errors.push(`${item.id} bad kind ${item.kind}`);
    if (!item.text.trim() || !item.rationale.trim()) errors.push(`${item.id} missing text or rationale`);
    for (const tactic of item.tactics) {
      if (!(TACTICS as readonly string[]).includes(tactic)) errors.push(`${item.id} bad tactic ${tactic}`);
    }
    if (item.verdict === "direct" && item.tactics.length > 0) errors.push(`${item.id} direct must have no tactics`);
    if (item.verdict !== "direct" && item.tactics.length === 0) errors.push(`${item.id} ${item.verdict} needs a tactic`);
    if (item.tactics.includes("deflection") && !item.context) errors.push(`${item.id} deflection needs context`);
    if (item.kind === "reply" && !item.context) errors.push(`${item.id} reply needs the question in context`);
  }
  for (const split of ["train", "test"] as const) {
    const slice = items.filter((item) => item.split === split);
    for (const verdict of VERDICTS) {
      if (!slice.some((item) => item.verdict === verdict)) errors.push(`${split} has no ${verdict} items`);
    }
  }
  return errors;
}

function predictedVerdict(score: number): Verdict {
  if (score >= 60) return "evasive";
  if (score >= 35) return "mixed";
  return "direct";
}

function round(value: number): string {
  return value.toFixed(2);
}

function f1(precision: number, recall: number): number {
  if (precision + recall === 0) return 0;
  return (2 * precision * recall) / (precision + recall);
}

interface Row {
  item: Case;
  score: number;
  verdict: Verdict;
  tactics: Tactic[];
  tier: string;
}

function binary(rows: Row[]) {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const row of rows) {
    const gold = row.item.verdict !== "direct";
    const pred = row.verdict !== "direct";
    if (pred && gold) tp += 1;
    else if (pred && !gold) fp += 1;
    else if (!pred && !gold) tn += 1;
    else fn += 1;
  }
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  return { tp, fp, tn, fn, precision, recall, f1: f1(precision, recall) };
}

function confusion(rows: Row[]): number[][] {
  const matrix = VERDICTS.map(() => VERDICTS.map(() => 0));
  for (const row of rows) {
    matrix[VERDICTS.indexOf(row.item.verdict)][VERDICTS.indexOf(row.verdict)] += 1;
  }
  return matrix;
}

function classScores(rows: Row[]) {
  return VERDICTS.map((verdict) => {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const row of rows) {
      const gold = row.item.verdict === verdict;
      const pred = row.verdict === verdict;
      if (pred && gold) tp += 1;
      else if (pred && !gold) fp += 1;
      else if (gold && !pred) fn += 1;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    return { verdict, tp, fp, fn, precision, recall, f1: f1(precision, recall) };
  });
}

function tacticScores(rows: Row[]) {
  return TACTICS.map((tactic) => {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const row of rows) {
      const gold = row.item.tactics.includes(tactic);
      const pred = row.tactics.includes(tactic);
      if (pred && gold) tp += 1;
      else if (pred && !gold) fp += 1;
      else if (gold && !pred) fn += 1;
    }
    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    return { tactic, tp, fp, fn, precision, recall, f1: f1(precision, recall), support: tp + fn };
  });
}

function bandDistance(row: Row): number {
  const score = row.score;
  if (row.item.verdict === "direct") return Math.max(0, score - 34);
  if (row.item.verdict === "mixed") {
    if (score < 35) return 35 - score;
    if (score > 59) return score - 59;
    return 0;
  }
  return Math.max(0, 60 - score);
}

function report(name: string, rows: Row[]): void {
  const clear = rows.filter((row) => !row.item.note);
  const bin = binary(rows);
  const binClear = binary(clear);
  console.log(`\n== ${name}  n=${rows.length}  clear=${clear.length}  noted=${rows.length - clear.length} ==`);
  console.log(
    `binary (not-direct)  precision ${round(bin.precision)}  recall ${round(bin.recall)}  f1 ${round(bin.f1)}  tp ${bin.tp} fp ${bin.fp} tn ${bin.tn} fn ${bin.fn}`,
  );
  console.log(
    `binary excluding noted items  precision ${round(binClear.precision)}  recall ${round(binClear.recall)}  f1 ${round(binClear.f1)}`,
  );
  const matrix = confusion(rows);
  console.log("confusion gold\\pred  direct  mixed  evasive");
  VERDICTS.forEach((verdict, index) => {
    console.log(`  ${verdict.padEnd(8)} ${matrix[index].map((value) => String(value).padStart(6)).join("  ")}`);
  });
  const classes = classScores(rows);
  const macro = classes.reduce((sum, row) => sum + row.f1, 0) / classes.length;
  console.log(`macro F1 ${round(macro)}`);
  for (const row of classes) {
    console.log(`  ${row.verdict.padEnd(8)} P ${round(row.precision)}  R ${round(row.recall)}  F1 ${round(row.f1)}  support ${row.tp + row.fn}`);
  }
  console.log("tactics");
  for (const row of tacticScores(rows)) {
    console.log(
      `  ${row.tactic.padEnd(14)} P ${round(row.precision)}  R ${round(row.recall)}  F1 ${round(row.f1)}  tp ${row.tp} fp ${row.fp} fn ${row.fn}`,
    );
  }
  const misses = rows
    .filter((row) => row.verdict !== row.item.verdict)
    .map((row) => ({ row, distance: bandDistance(row), severe: Math.abs(VERDICTS.indexOf(row.item.verdict) - VERDICTS.indexOf(row.verdict)) > 1 }))
    .sort((a, b) => Number(b.severe) - Number(a.severe) || b.distance - a.distance);
  console.log(`misses ${misses.length}`);
  for (const miss of misses.slice(0, 12)) {
    const note = miss.row.item.note ? "  NOTE" : "";
    const severe = miss.severe ? "  SEVERE" : "";
    console.log(
      `  ${miss.row.score.toString().padStart(3)} ${miss.row.item.verdict}→${miss.row.verdict}  ${miss.row.item.id}${severe}${note}  gold[${miss.row.item.tactics.join(",")}] pred[${miss.row.tactics.join(",")}]`,
    );
  }
}

async function scoreAll(items: Case[], useLlm: boolean): Promise<Row[]> {
  const rows: Row[] = [];
  for (const item of items) {
    const analysis = await analyzeText(item.text, {
      useLlm,
      prefilter: false,
      threshold: 40,
      context: item.context,
    });
    const tactics = [...new Set(analysis.findings.map((finding) => finding.tactic))];
    rows.push({
      item,
      score: analysis.score,
      verdict: analysis.verdict || predictedVerdict(analysis.score),
      tactics,
      tier: analysis.tier,
    });
  }
  return rows;
}

async function main(): Promise<void> {
  const errors = validateCorpus(cases);
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
    return;
  }
  const wantLlm = process.argv.includes("--llm");
  const splitArg = process.argv.find((arg) => arg.startsWith("--split="));
  const only = splitArg ? splitArg.slice("--split=".length) : "all";
  const heuristic = await scoreAll(cases, false);
  const splits = only === "all" ? (["train", "test"] as const) : ([only] as const);
  console.log("tier heuristic  verdict bands direct<35  mixed 35-59  evasive>=60");
  console.log("binary positive = mixed or evasive. Noted items are ambiguous and reported both ways.");
  for (const split of splits) {
    report(`${split} heuristic`, heuristic.filter((row) => row.item.split === split));
  }
  if (!wantLlm) {
    console.log("\nLLM path not run. Set CORPO_LLM_API_KEY and pass --llm. No key was required for the heuristic numbers above.");
    return;
  }
  if (!process.env.CORPO_LLM_API_KEY) {
    console.log("\nLLM path not run: CORPO_LLM_API_KEY is unset. The script is ready; pass --llm when a key is in the environment.");
    return;
  }
  console.log("\nLLM path: prefilter off, so every message is sent to the configured endpoint.");
  const llm = await scoreAll(cases, true);
  const used = llm.filter((row) => row.tier === "llm").length;
  console.log(`model answered ${used}/${llm.length}. The rest fell back to the heuristic.`);
  for (const split of splits) {
    report(`${split} llm`, llm.filter((row) => row.item.split === split));
  }
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop() ?? "run.ts");
if (isDirectRun || process.argv[1]?.endsWith("run.ts")) {
  main();
}
