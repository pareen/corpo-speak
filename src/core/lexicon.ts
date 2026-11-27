import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isCategory, type Category } from "../types.js";
import { CorpoError } from "../util.js";

export interface LexiconForm {
  text: string;
  plain: string;
  regex: RegExp;
}

export interface LexiconEntry {
  id: string;
  category: Category;
  weight: number;
  forms: LexiconForm[];
}

export interface Lexicon {
  version: number;
  description?: string;
  phrases: LexiconEntry[];
}

interface RawForm {
  text?: unknown;
  plain?: unknown;
}

interface RawPhrase {
  id?: unknown;
  category?: unknown;
  weight?: unknown;
  forms?: unknown;
}

const cache = new Map<string, Lexicon>();

export function defaultLexiconPath(): string {
  return fileURLToPath(new URL("../../config/lexicon.json", import.meta.url));
}

export function resolveLexiconPath(explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim();
  const fromEnv = process.env.CORPO_LEXICON_PATH?.trim();
  if (fromEnv) return fromEnv;
  return defaultLexiconPath();
}

export function clearLexiconCache(): void {
  cache.clear();
}

export function loadLexicon(filePath = resolveLexiconPath()): Lexicon {
  const cached = cache.get(filePath);
  if (cached) return cached;
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    const lexicon = compileLexicon(parsed, filePath);
    cache.set(filePath, lexicon);
    return lexicon;
  } catch (error) {
    const fromCwd = path.join(process.cwd(), "config", "lexicon.json");
    if (fromCwd !== filePath) {
      try {
        const parsed = JSON.parse(readFileSync(fromCwd, "utf8"));
        const lexicon = compileLexicon(parsed, fromCwd);
        cache.set(filePath, lexicon);
        return lexicon;
      } catch {
        // The deployment bundle may not sit next to the source tree. Try cwd next, then fail.
      }
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new CorpoError(`Could not read lexicon at ${filePath}: ${message}`);
  }
}

export function compileLexicon(raw: unknown, source = "lexicon"): Lexicon {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { phrases?: unknown }).phrases)) {
    throw new CorpoError(`${source} must be an object with a phrases array.`);
  }
  const body = raw as { version?: unknown; description?: unknown; phrases: unknown[] };
  const seen = new Set<string>();
  const phrases: LexiconEntry[] = body.phrases.map((entry, index) => {
    const phrase = entry as RawPhrase;
    const id = typeof phrase.id === "string" ? phrase.id.trim() : "";
    if (!id) throw new CorpoError(`${source} phrase #${index + 1} is missing an id.`);
    if (seen.has(id)) throw new CorpoError(`${source} has a duplicate phrase id "${id}".`);
    seen.add(id);
    if (typeof phrase.category !== "string" || !isCategory(phrase.category)) {
      throw new CorpoError(`${source} phrase "${id}" has an unknown category.`);
    }
    if (typeof phrase.weight !== "number" || !Number.isFinite(phrase.weight) || phrase.weight <= 0) {
      throw new CorpoError(`${source} phrase "${id}" needs a positive weight.`);
    }
    if (!Array.isArray(phrase.forms) || phrase.forms.length === 0) {
      throw new CorpoError(`${source} phrase "${id}" needs at least one form.`);
    }
    const forms = phrase.forms.map((form) => compileForm(form, id, source));
    return { id, category: phrase.category, weight: phrase.weight, forms };
  });
  return {
    version: typeof body.version === "number" ? body.version : 1,
    description: typeof body.description === "string" ? body.description : undefined,
    phrases,
  };
}

function compileForm(raw: unknown, id: string, source: string): LexiconForm {
  const form = raw as RawForm;
  const text = typeof form.text === "string" ? form.text.trim() : "";
  const plain = typeof form.plain === "string" ? form.plain.trim() : "";
  if (!text || !plain) {
    throw new CorpoError(`${source} phrase "${id}" has a form missing text or plain.`);
  }
  return { text, plain, regex: formToRegex(text) };
}

export function formToRegex(form: string): RegExp {
  const parts = normalize(form).split(/\s+/).filter(Boolean).map(escapeRegex);
  const body = parts.join("\\s+");
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "giu");
}

export function normalize(text: string): string {
  return text.replace(/[\u2018\u2019\u2032]/g, "'").replace(/[\u201C\u201D]/g, '"');
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
