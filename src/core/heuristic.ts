import type { Analysis, Dimensions, Finding, Tactic } from "../types.js";
import { tacticLabel } from "../types.js";
import { mergeFindings } from "../reports/highlight.js";
import { clamp } from "../util.js";

const HEDGE_PATTERNS: Array<{ re: RegExp; why: string }> = [
  { re: /\bexploring options\b/i, why: "Names no option. A direct note lists them." },
  { re: /\bwhen appropriate\b/i, why: "\"When appropriate\" is not a date." },
  { re: /\bas appropriate\b/i, why: "No standard for what appropriate means." },
  { re: /\bgoing forward\b/i, why: "A filler future. Say what changes on which day." },
  { re: /\bat this time\b/i, why: "Refuses the present fact." },
  { re: /\bmore to come\b/i, why: "Promises a later message instead of the fact." },
  { re: /\bcircle back\b/i, why: "Defers the conversation without a time." },
  { re: /\btake (this|that|it) offline\b/i, why: "Moves the decision out of the room." },
  { re: /\btouch base\b/i, why: "A meeting with no question." },
  { re: /\bto be determined\b|\btbd\b/i, why: "The missing fact is the decision." },
  { re: /\bas needed\b|\bif needed\b/i, why: "No test for when it is needed." },
  { re: /\bin due course\b/i, why: "No date." },
  { re: /\bwe'll see\b|\bwe will see\b/i, why: "Refuses a prediction you could make." },
  { re: /\bmight\b|\bmaybe\b|\bperhaps\b|\bpossibly\b|\bpotentially\b/i, why: "A hedge with no probability." },
  { re: /\bcould\b/i, why: "Could is not a commitment." },
  { re: /\b(try|trying) to\b/i, why: "Try is not a commitment." },
  { re: /\bshould be able\b/i, why: "Should be able keeps an exit." },
  { re: /\bbarring\b/i, why: "Barring is an unnamed exception." },
  { re: /\blooking into\b/i, why: "Looking into is not a result." },
  { re: /\blooking at options\b/i, why: "Options are not listed." },
  { re: /\bi think\b/i, why: "I think marks the claim as optional." },
  { re: /\bwhen i know more\b/i, why: "No time, and no fact yet." },
  { re: /\bto follow\b/i, why: "Promises a later message instead of the fact." },
  { re: /\bsoon\b|\bshortly\b/i, why: "Soon is not a deadline." },
  { re: /\bvarious\b|\ba number of\b|\bsome challenges\b/i, why: "A pile of things with none of them named." },
];

/** A few fixed hedges. The model path covers every other language. */
const FOREIGN_HEDGES: Array<{ re: RegExp; why: string }> = [
  ["zeitnah", "Zeitnah is not a date."],
  ["gegebenenfalls", "Gegebenenfalls names no condition."],
  ["wir melden uns", "A promise to write later, with no fact."],
  ["soweit möglich", "Soweit möglich is an unnamed exception."],
  ["wir prüfen", "Prüfen is not a result."],
  ["zu gegebener zeit", "Zu gegebener Zeit is not a date."],
  ["mal schauen", "Mal schauen refuses a decision."],
  ["éventuellement", "Éventuellement is not a commitment."],
  ["le cas échéant", "Le cas échéant names no case."],
  ["dans les meilleurs délais", "That is not a date."],
  ["prochainement", "Prochainement is not a date."],
  ["on verra", "On verra refuses a decision."],
  ["en cours d'analyse", "Analysis is not a result."],
  ["si possible", "Si possible is an unnamed exception."],
  ["explorons les options", "The options are not listed."],
  ["explorons des options", "The options are not listed."],
  ["le moment venu", "Le moment venu is not a date."],
  ["partagerons davantage", "A later share is not the fact."],
  ["a lo mejor", "A lo mejor is not a probability."],
  ["en su momento", "En su momento is not a date."],
  ["próximamente", "Próximamente is not a date."],
  ["ya veremos", "Ya veremos refuses a decision."],
  ["lo estamos viendo", "Looking is not a result."],
  ["en principio", "En principio keeps an exit."],
  ["a la brevedad", "A la brevedad is not a date."],
  ["estamos explorando opciones", "The options are not listed."],
  ["exploramos las opciones", "The options are not listed."],
  ["exploramos opciones", "The options are not listed."],
  ["en su debido momento", "En su debido momento is not a date."],
].map(([text, why]) => foreignPhrase(text, why));

function foreignPhrase(text: string, why: string): { re: RegExp; why: string } {
  const body = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { re: new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "iu"), why };
}

HEDGE_PATTERNS.push(...FOREIGN_HEDGES);

const PASSIVE: Array<{ re: RegExp; why: string; tactic: Tactic }> = [
  { re: /\bit was (decided|felt|determined|agreed)\b/i, why: "Someone decided. The sentence hides who.", tactic: "no_owner" },
  { re: /\b(mistakes|errors) were made\b/i, why: "The actor is missing. Name who did it.", tactic: "no_owner" },
  { re: /\blessons were learned\b/i, why: "A lesson with no owner and no change.", tactic: "buried_news" },
  { re: /\bsteps are being taken\b/i, why: "Process language instead of the step.", tactic: "buried_news" },
  { re: /\b(is|are) being (looked into|reviewed|assessed|evaluated)\b/i, why: "Review is not a result.", tactic: "no_commitment" },
  { re: /\bwill be shared\b/i, why: "The fact exists and is being withheld.", tactic: "buried_news" },
  { re: /\bwas felt\b/i, why: "A feeling with no person attached.", tactic: "no_owner" },
  { re: /\b(was|were) made\b/i, why: "Passive. Name who did it.", tactic: "no_owner" },
];

const PADDING = /\b(just wanted to|hope this (email )?finds you|thanks for your patience|as you know|per my last|circling back|gentle reminder|friendly reminder|at the end of the day)\b/i;

const BAD_NEWS = /\b(failed|missed|late|wrong|broken|lost|cut|fired|slipped|bug|outage|no)\b/i;

const DATE = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|today|tomorrow|eod|next week|this week|end of (the )?week|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|heute|morgen|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|aujourd'hui|demain|lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|hoy|mañana|manana|q[1-4]|\d{1,2}\/\d{1,2}|\d{1,2}:\d{2}(\s*(am|pm))?|\d{1,2}\s*(am|pm))\b/iu;

const NUMBER = /\$\s?\d|\b\d+(\.\d+)?\s?(%|ms|s|k|m|x)?\b/i;

const OWNER_I = /\b(i'll|i will|i own|i'm owning|i am owning|i am on it|i'm on it|i missed|i cut|i approved|i shipped|i haven't|i have not|i don't have|i do not have|ich|j'envoie|je vais|yo voy|yo envío|yo envio)\b/iu;

export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function evaluateHeuristic(text: string, options: { threshold?: number; context?: string } = {}): Analysis {
  const threshold = options.threshold ?? 40;
  const trimmed = text.trim();
  const words = wordCount(trimmed);
  if (!trimmed) {
    return finish(trimmed, 0, threshold, "heuristic", [], "Nothing to hide in a fragment this short.", [], trimmed, options.context, emptyDimensions(80));
  }

  const findings: Finding[] = [];
  const add = (re: RegExp, tactic: Tactic, why: string) => {
    const match = re.exec(trimmed);
    if (!match || match.index === undefined) return;
    const start = match.index;
    const end = start + match[0].length;
    if (findings.some((item) => start < item.end && item.start < end)) return;
    findings.push({ text: trimmed.slice(start, end), start, end, tactic, why });
  };

  for (const hedge of HEDGE_PATTERNS) add(hedge.re, hedge.re.source.includes("circle") || hedge.re.source.includes("offline") ? "hedge" : "hedge", hedge.why);
  for (const passive of PASSIVE) add(passive.re, passive.tactic, passive.why);
  add(PADDING, "padding", "Throat-clearing before the point. Start with the point.");

  const number = hasNumber(trimmed);
  const date = DATE.test(trimmed);
  const owner = hasOwner(trimmed);
  const candour = BAD_NEWS.test(trimmed);
  const passive = PASSIVE.some((item) => item.re.test(trimmed));
  const nominals = (trimmed.match(/\b\w+(tion|sion|ment|ness|ance|ence|ity)\b/gi) ?? []).length;
  const nominalRatio = words === 0 ? 0 : nominals / words;
  if (nominalRatio >= 0.18 && words >= 8) {
    findings.push({
      text: trimmed.slice(0, Math.min(trimmed.length, 80)),
      start: 0,
      end: Math.min(trimmed.length, 48),
      tactic: "vagueness",
      why: "Noun piles (-tion, -ment) stand in for a concrete thing.",
    });
  }
  const hedgeCount = findings.filter((item) => item.tactic === "hedge").length;
  const needsQuantity = !owner || !date || hedgeCount > 0 || Boolean(options.context && /\bhow (much|many)\b/i.test(options.context));
  if (!number && words >= 8 && needsQuantity) {
    findings.push({ text: trimmed, start: 0, end: trimmed.length, tactic: "no_commitment", why: "No quantity. A direct note has a number." });
  }
  if (!date && words >= 8 && (!owner || !number || hedgeCount > 0)) {
    findings.push({ text: trimmed, start: 0, end: trimmed.length, tactic: "no_commitment", why: "No date. \"Soon\" and \"when appropriate\" are not deadlines." });
  }
  if (!owner && words >= 4) {
    findings.push({ text: trimmed, start: 0, end: trimmed.length, tactic: "no_owner", why: "No one is on the hook. Name the person who does the next action." });
  }

  const unanswered = unansweredQuestion(trimmed, options.context);
  if (unanswered) {
    findings.push({ text: trimmed, start: 0, end: trimmed.length, tactic: "deflection", why: unanswered });
  }

  const patternCommitment = findings.filter((item) => item.tactic === "no_commitment" && item.end - item.start < trimmed.length).length;
  let score = words < 5 && findings.length === 0 && !unanswered ? 0 : 8;
  score += hedgeCount * 20;
  score += findings.filter((item) => item.tactic === "no_owner").length * 8;
  score += findings.filter((item) => item.tactic === "buried_news" || item.tactic === "padding").length * 8;
  score += findings.filter((item) => item.tactic === "deflection").length * 18;
  score += findings.filter((item) => item.tactic === "vagueness").length * 8;
  score += patternCommitment * 8;
  if (!number && words >= 8 && needsQuantity) score += 10;
  if (!date && words >= 8 && (!owner || !number || hedgeCount > 0)) score += 6;
  if (!number && !date && !owner && words >= 8 && !candour) score += 28;
  if (hedgeCount > 0 && (date || owner) && !number) score += 18;
  if (words < 8 && hedgeCount > 0 && !number && !date && !owner) score += 36;
  if (number && !owner && !date && words < 10 && !(options.context && /\bhow (much|many)\b|\bwhat .*cost\b/i.test(options.context))) {
    score += 28;
  } else if (number && hedgeCount === 0) score -= 16;
  else if (number && owner) score -= 12;
  if (date && hedgeCount === 0) score -= 12;
  if (owner && hedgeCount === 0) score -= 14;
  else if (owner && hedgeCount > 0) score -= 6;
  if (candour && (number || owner) && hedgeCount === 0 && owner) score -= 8;
  if (!owner && passive) score += 22;
  score = clamp(Math.round(score), 0, 100);

  const concreteAct = /\b(pause|failed|shipped|cut|decided|raised|hired|fired|launched|broke)\b/i.test(trimmed);
  const askNumber = !number && score >= threshold && !(owner && date && hedgeCount === 0) && !(date && hedgeCount === 0 && concreteAct);
  const questions = directQuestions({ number, date, owner, context: options.context, askNumber });
  const hiding = hidingLine(trimmed, findings, { number, date, owner, askNumber }, score, threshold);
  const rewrite = cleanRewrite(trimmed, { number, date, owner, askNumber }, score);
  const dimensions = dimensionsFrom(score, { number, date, owner, candour, nominalRatio, deflection: Boolean(unanswered) });
  return finish(trimmed, score, threshold, "heuristic", mergeFindings(trimmed, dedupe(findings)), hiding, questions, rewrite, options.context, dimensions);
}

function hasNumber(text: string): boolean {
  const withoutTimes = text.replace(/\b\d{1,2}:\d{2}\b/g, " ");
  return NUMBER.test(withoutTimes);
}

function hasOwner(text: string): boolean {
  if (OWNER_I.test(text)) return true;
  const stop = new Set(["The", "This", "That", "There", "We", "Our", "Let", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]);
  return text
    .split(/\s+/)
    .slice(1)
    .some((token) => {
      if (token.includes("'") || token.includes("’")) return false;
      const after = text.slice(text.indexOf(token) + token.length);
      if (/^\s+(were|was)\b/i.test(after)) return false;
      const word = token.replace(/[^A-Za-z]/g, "");
      return /^[A-Z][a-z]{2,}$/.test(word) && !stop.has(word);
    });
}

function unansweredQuestion(text: string, context?: string): string | null {
  if (!context) return null;
  const asksWho = /\bwho\b/i.test(context);
  const asksWhen = /\bwhen\b|\bby when\b/i.test(context);
  const asksHowMuch = /\bhow (much|many)\b|\bwhat .*cost\b/i.test(context);
  const asksWhat = /\bwhat (happened|broke|failed|changed)\b|\bwhy did\b/i.test(context);
  if (asksWho && !hasOwner(text)) return "The question asked who. This reply does not name a person.";
  if (asksWhen && !DATE.test(text)) return "The question asked when. This reply has no date.";
  if (asksHowMuch && !hasNumber(text)) return "The question asked for a quantity. This reply has no number.";
  if (asksWhat && !BAD_NEWS.test(text) && !hasNumber(text)) {
    return "The question asked what happened. This reply describes a posture, not an event.";
  }
  const asksYesNo = /\b(did you|do you|will you|can you|are you|have you)\b/i.test(context);
  const answersYesNo = /\b(yes|no|yeah|yep|nope|can't|cannot|won't|will not)\b/i.test(text);
  if (asksYesNo && !answersYesNo && !asksWho && !asksWhen && !asksHowMuch && !asksWhat) {
    return "The question asked for a yes or no. This reply does not give one.";
  }
  return null;
}

function directQuestions(facts: { number: boolean; date: boolean; owner: boolean; context?: string; askNumber: boolean }): string[] {
  const questions: string[] = [];
  if (!facts.owner) questions.push("Who does the next action?");
  if (!facts.date) questions.push("By when?");
  if (facts.askNumber) questions.push("How much, or how many?");
  if (facts.context && /\bwhat (happened|broke|failed)\b/i.test(facts.context)) questions.push("What actually happened?");
  return questions.slice(0, 4);
}

function hidingLine(
  text: string,
  findings: Finding[],
  facts: { number: boolean; date: boolean; owner: boolean; askNumber: boolean },
  score: number,
  threshold: number,
): string {
  if (score < threshold) {
    return facts.owner || facts.number || facts.date ? "The message states a fact." : "";
  }
  const quoted = new Map<Tactic, string[]>();
  for (const finding of findings) {
    if (finding.start === 0 && finding.end === text.length) continue;
    const quote = text.slice(finding.start, finding.end).trim();
    if (!quote) continue;
    const list = quoted.get(finding.tactic) ?? [];
    if (!list.includes(quote)) list.push(quote);
    quoted.set(finding.tactic, list);
  }
  const parts = [...quoted.entries()].map(([tactic, quotes]) => `${tacticLabel(tactic)} (${quotes.map((quote) => `"${quote}"`).join(", ")})`);
  const missing = [!facts.owner ? "the owner" : "", !facts.date ? "the date" : "", facts.askNumber ? "the number" : ""].filter(Boolean);
  if (missing.length > 0) parts.push(`Missing ${missing.join(", ")}.`);
  if (parts.length === 0) return "The message does not name a decision.";
  return parts.join(". ").replace(/\.\./g, ".");
}

function cleanRewrite(text: string, facts: { number: boolean; date: boolean; owner: boolean; askNumber: boolean }, score: number): string {
  const original = text.trim().replace(/\s+/g, " ");
  if (score < 40) return original;
  const passive = passiveTemplate(original);
  if (passive) return finishRewrite(passive, facts, original);
  const action = original.match(/\bdo (a|an|the) ([a-z][a-z]+(?: [a-z][a-z]+){0,3})\b/i);
  if (action) {
    const topic = action[2].replace(/[.!?].*$/, "").trim();
    if (topic && !/^(it|this|that)$/i.test(topic)) {
      return finishRewrite(`[owner] will do ${action[1].toLowerCase()} ${topic} by [date].`, facts, original);
    }
  }
  const hedged = HEDGE_PATTERNS.some((hedge) => hedge.re.test(original)) || PADDING.test(original);
  if (!hedged && !PASSIVE.some((item) => item.re.test(original))) return original;
  if (!hedged) return original;
  const object = decisionObject(original);
  if (object) return finishRewrite(`[owner] will decide on ${object} by [date].`, facts, original);
  return finishRewrite("[owner] will decide by [date].", facts, original);
}

const OBJECT_STOP = new Set([
  "options", "option", "synergies", "synergy", "needle", "appropriate", "more", "this", "that", "it",
  "base", "loop", "something", "things", "stuff", "coming", "later", "soon", "time", "course", "moment",
]);

const OBJECT_FUNCTION = new Set(["and", "or", "to", "will", "we", "when", "so", "that", "with", "by", "of", "in", "the", "a", "an"]);

function decisionObject(text: string): string | null {
  const match = text.match(/\b(?:about|on|for|around|regarding)\s+((?:the|a|an)\s+)?([a-z0-9][a-z0-9'-]*)/i);
  if (!match) return null;
  const article = (match[1] ?? "").trim().toLowerCase();
  const head = match[2].toLowerCase();
  if (OBJECT_STOP.has(head) || OBJECT_FUNCTION.has(head)) return null;
  const rest = text.slice((match.index ?? 0) + match[0].length);
  const second = rest.match(/^\s+([a-z][a-z'-]*)/i);
  const extra = second?.[1].toLowerCase() ?? "";
  const phrase = extra && !OBJECT_STOP.has(extra) && !OBJECT_FUNCTION.has(extra) ? `${head} ${extra}` : head;
  return article ? `${article} ${phrase}` : phrase;
}

function passiveTemplate(text: string): string | null {
  const decision = text.match(/\b(?:a|the) decision was made to\s+([^.]*)/i);
  if (decision) {
    const after = text.slice((decision.index ?? 0) + decision[0].length).replace(/^\.\s*/, "").trim();
    const head = `[owner] decided to ${decision[1].trim()}.`;
    return after ? `${head} ${/[.!?]$/.test(after) ? after : `${after}.`}` : head;
  }
  const mistakes = text.match(/\b(mistakes|errors) were made(?: during ([^.]*))?/i);
  if (mistakes) {
    return mistakes[2]
      ? `[owner] made the ${mistakes[1].toLowerCase()} during ${mistakes[2].trim()}.`
      : `[owner] made the ${mistakes[1].toLowerCase()}.`;
  }
  const itWas = text.match(/\bit was (decided|determined|agreed|felt)(?: that)?\s+([^.]*)/i);
  if (itWas) return `[owner] ${itWas[1].toLowerCase()} ${itWas[2].trim()}.`;
  return null;
}

function finishRewrite(sentence: string, facts: { date: boolean; askNumber: boolean }, original: string): string {
  let body = sentence.replace(/\s+/g, " ").trim();
  if (!/[.!?]$/.test(body)) body += ".";
  if (!facts.date && !DATE.test(original) && !/\[date\]/.test(body)) body = `${body.replace(/[.!?]$/, "")} by [date].`;
  if (facts.askNumber && !/\[number\]/.test(body)) body += " The number is [number].";
  return body.replace(/\s+/g, " ").trim();
}

function dimensionsFrom(
  score: number,
  facts: { number: boolean; date: boolean; owner: boolean; candour: boolean; nominalRatio: number; deflection: boolean },
): Dimensions {
  const specificity = clamp((facts.number ? 40 : 0) + (facts.date ? 25 : 0) + (facts.owner ? 20 : 0) - Math.round(facts.nominalRatio * 40), 0, 100);
  return {
    specificity,
    directness: clamp(100 - score, 0, 100),
    ownership: facts.owner ? 80 : 15,
    commitment: facts.date && facts.number ? 80 : facts.date || facts.number ? 45 : 15,
    candour: facts.candour ? 75 : 40,
    evasion: facts.deflection ? Math.max(score, 70) : score,
    signal: clamp(100 - score, 0, 100),
  };
}

function emptyDimensions(specificity: number): Dimensions {
  return { specificity, directness: 80, ownership: 50, commitment: 50, candour: 50, evasion: 0, signal: 80 };
}

function dedupe(findings: Finding[]): Finding[] {
  const kept: Finding[] = [];
  for (const finding of findings.sort((a, b) => a.start - b.start)) {
    if (kept.some((item) => item.tactic === finding.tactic && item.why === finding.why)) continue;
    kept.push(finding);
  }
  return kept.slice(0, 8);
}

function finish(
  text: string,
  score: number,
  threshold: number,
  tier: Analysis["tier"],
  findings: Finding[],
  hiding: string,
  questions: string[],
  rewrite: string,
  context: string | undefined,
  dimensions: Dimensions,
): Analysis {
  return {
    text,
    score,
    flagged: score >= threshold,
    threshold,
    verdict: score >= 60 ? "evasive" : score >= 35 ? "mixed" : "direct",
    tier,
    dimensions,
    findings,
    hiding,
    questions,
    rewrite,
    context,
  };
}
