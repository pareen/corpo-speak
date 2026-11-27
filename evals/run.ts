import { readFileSync } from "node:fs";
import { analyzeText } from "../src/core/detect.js";

interface Case {
  id: string;
  text: string;
  context?: string;
  evasive: boolean;
}

const cases = JSON.parse(readFileSync(new URL("./corpus.json", import.meta.url), "utf8")) as Case[];
const threshold = 40;
let tp = 0;
let fp = 0;
let tn = 0;
let fn = 0;
const misses: string[] = [];

for (const item of cases) {
  const analysis = await analyzeText(item.text, { useLlm: false, threshold, context: item.context });
  const predicted = analysis.flagged;
  if (predicted && item.evasive) tp += 1;
  else if (predicted && !item.evasive) fp += 1;
  else if (!predicted && !item.evasive) tn += 1;
  else fn += 1;
  const ok = predicted === item.evasive;
  if (!ok) misses.push(`${item.id} expected ${item.evasive ? "evasive" : "direct"} got ${analysis.score} ${analysis.verdict}`);
  console.log(`${ok ? "ok" : "MISS"}  ${analysis.score.toString().padStart(3)}  ${item.id}`);
}

const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
console.log("");
console.log(`threshold ${threshold}  heuristic only`);
console.log(`precision ${precision.toFixed(2)}  recall ${recall.toFixed(2)}  tp ${tp} fp ${fp} tn ${tn} fn ${fn}`);
if (misses.length) {
  console.log(misses.join("\n"));
  process.exitCode = 1;
}
