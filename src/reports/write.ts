import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Item } from "../types.js";
import type { Report } from "./build.js";
import { renderItemsCsv, renderLeaderboardCsv } from "./csv.js";
import { renderHtml } from "./html.js";
import { renderMarkdown } from "./markdown.js";

export type ReportFormat = "md" | "html" | "csv" | "json" | "all";

export function writeReport(report: Report, items: Item[], format: ReportFormat, out: string): string[] {
  const ext = path.extname(out).toLowerCase();
  if (ext === ".md" || ext === ".html" || ext === ".csv" || ext === ".json") {
    mkdirSync(path.dirname(out), { recursive: true });
    const body = singleBody(report, ext);
    writeFileSync(out, body);
    if (ext === ".csv") {
      const itemsPath = out.replace(/\.csv$/i, "-items.csv");
      writeFileSync(itemsPath, renderItemsCsv(items));
      return [out, itemsPath];
    }
    return [out];
  }
  mkdirSync(path.dirname(`${out}.md`), { recursive: true });
  const formats: Array<"md" | "html" | "csv" | "json"> =
    format === "all" ? ["md", "html", "csv", "json"] : [format === "json" ? "json" : format];
  const written: string[] = [];
  for (const item of formats) {
    const target = `${out}.${item === "md" ? "md" : item}`;
    if (item === "md") writeFileSync(target, renderMarkdown(report));
    if (item === "html") writeFileSync(target, renderHtml(report));
    if (item === "json") writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`);
    if (item === "csv") {
      writeFileSync(target, renderLeaderboardCsv(report));
      const itemsPath = `${out}-items.csv`;
      writeFileSync(itemsPath, renderItemsCsv(items));
      written.push(itemsPath);
    }
    written.push(target);
  }
  return written;
}

function singleBody(report: Report, ext: string): string {
  if (ext === ".html") return renderHtml(report);
  if (ext === ".csv") return renderLeaderboardCsv(report);
  if (ext === ".json") return `${JSON.stringify(report, null, 2)}\n`;
  return renderMarkdown(report);
}
