import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import mammoth from "mammoth";
import { extractText, getDocumentProxy, getMeta } from "unpdf";
import { CorpoError } from "../util.js";

export interface LocalDocument {
  title: string;
  text: string;
  author?: string;
}

const TEXT_EXTENSIONS = new Set([".txt", ".md", ".markdown"]);

export async function readLocalDocument(filePath: string): Promise<LocalDocument> {
  const resolved = path.resolve(filePath);
  const extension = path.extname(resolved).toLowerCase();
  const title = path.basename(resolved);
  try {
    if (TEXT_EXTENSIONS.has(extension)) {
      return { title, text: await readFile(resolved, "utf8") };
    }
    if (extension === ".docx") return readDocx(resolved, title);
    if (extension === ".pdf") return readPdf(resolved, title);
  } catch (error) {
    if (error instanceof CorpoError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("ENOENT")) throw new CorpoError(`File not found: ${resolved}`);
    throw new CorpoError(`Could not read ${resolved}: ${message}`);
  }
  throw new CorpoError(`Unsupported file type ${extension || "(none)"}. Use .md, .txt, .docx, or .pdf.`);
}

async function readDocx(filePath: string, title: string): Promise<LocalDocument> {
  const buffer = await readFile(filePath);
  const extracted = await mammoth.extractRawText({ buffer });
  const zip = await JSZip.loadAsync(buffer);
  const core = await zip.file("docProps/core.xml")?.async("string");
  const author = core?.match(/<dc:creator>([^<]*)<\/dc:creator>/)?.[1]?.trim();
  return { title, text: extracted.value, author: author || undefined };
}

async function readPdf(filePath: string, title: string): Promise<LocalDocument> {
  const data = new Uint8Array(await readFile(filePath));
  const pdf = await getDocumentProxy(data);
  const extracted = await extractText(pdf, { mergePages: true });
  let author: string | undefined;
  try {
    const meta = await getMeta(pdf);
    const info = meta.info as Record<string, unknown>;
    const value = info.Author ?? info.author;
    if (typeof value === "string" && value.trim()) author = value.trim();
  } catch {
    author = undefined;
  }
  return { title, text: extracted.text, author };
}
