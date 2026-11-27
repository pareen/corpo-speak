import { analyzeText } from "./core/detect.js";
import type { AnyStore } from "./storage/open.js";
import type { Item, Platform } from "./types.js";

export interface SeedMessage {
  platform: Platform;
  channelId: string;
  channelName: string;
  authorId: string;
  authorName: string;
  timestamp: number;
  text: string;
}

const SEED_ORIGIN = Date.UTC(2026, 9, 13);
const SEED_END = Date.UTC(2026, 10, 24);

/** Map the original October–November dates into the last 29 days, ending today. */
function at(month: number, day: number, hour = 15, minute = 0): number {
  const original = Date.UTC(2026, month - 1, day, hour, minute);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour, minute);
  const windowMs = 29 * 24 * 60 * 60 * 1000;
  const ratio = (original - SEED_ORIGIN) / (SEED_END - SEED_ORIGIN);
  const clamped = Math.min(1, Math.max(0, ratio));
  return today - windowMs + Math.round(clamped * windowMs);
}

export const SEED: SeedMessage[] = [
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(10, 13, 15, 5),
    text: "Team, let's align on the north star before we socialize this with stakeholders.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(10, 20, 16, 10),
    text: "We should leverage the ecosystem and ideate on a more holistic story.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(10, 27, 14, 40),
    text: "Let's circle back and take this offline so we can do a deep dive on the low-hanging fruit.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 3, 15, 15),
    text: "Going forward I need the team to operationalize the learnings and drive alignment.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 10, 18, 5),
    text: "Per my last email, we should double-click on the paradigm shift and find bandwidth.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 17, 13, 45),
    text: "Net-net, if we don't lean in we will fail to productize the flywheel.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 24, 16, 20),
    text: "Let's circle back and leverage our synergies to move the needle.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(10, 13, 11, 5),
    text: "Shipped the export fix. Numbers are in the sheet.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(10, 15, 9, 30),
    text: "Can we sync up tomorrow and close the loop on the action items?",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(10, 21, 17, 0),
    text: "Let's put a pin in it and move pricing to the parking lot.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(10, 28, 10, 15),
    text: "Quick level set: the deliverable slips unless we touch base Friday.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(11, 5, 12, 0),
    text: "The spec is in the doc. Comments by Thursday would help.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(11, 12, 16, 40),
    text: "Can we table this until the cadence review?",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(11, 25, 9, 10),
    text: "I wrote the notes in plain language. The date is Friday.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_PRIYA",
    authorName: "Priya Shah",
    timestamp: at(10, 14, 13, 20),
    text: "The empty state now explains the next step in one sentence.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_PRIYA",
    authorName: "Priya Shah",
    timestamp: at(10, 22, 15, 50),
    text: "I want to ideate on a more holistic ecosystem story for the launch.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_PRIYA",
    authorName: "Priya Shah",
    timestamp: at(10, 29, 11, 25),
    text: "Users bounce when the modal stacks. One screen, plain language, no extra step.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_PRIYA",
    authorName: "Priya Shah",
    timestamp: at(11, 6, 14, 5),
    text: "Let's not boil the ocean. The useful change is the invite email, not a new platform.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_PRIYA",
    authorName: "Priya Shah",
    timestamp: at(11, 13, 16, 15),
    text: "Can we unpack the single source of truth for plan limits?",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_PRIYA",
    authorName: "Priya Shah",
    timestamp: at(11, 20, 10, 45),
    text: "I cut the hero line. It named no feature and asked for nothing.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_EVAN",
    authorName: "Evan Brooks",
    timestamp: at(10, 14, 18, 10),
    text: "The migration failed because the lock timeout is 30 seconds. I'll raise it and rerun.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_EVAN",
    authorName: "Evan Brooks",
    timestamp: at(10, 21, 13, 0),
    text: "PR is up. Tests cover the empty folder.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_EVAN",
    authorName: "Evan Brooks",
    timestamp: at(10, 28, 19, 30),
    text: "Latency p95 went from 420ms to 180ms after the index.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_EVAN",
    authorName: "Evan Brooks",
    timestamp: at(11, 6, 9, 40),
    text: "I can look on Thursday. I don't have the bandwidth before then.",
  },
  {
    platform: "slack",
    channelId: "C_PRODUCT",
    channelName: "#product",
    authorId: "U_EVAN",
    authorName: "Evan Brooks",
    timestamp: at(11, 18, 15, 5),
    text: "I don't have a strong opinion on the banner color.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(10, 16, 11, 0),
    text: "We are rightsizing the support org to address headwinds.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(10, 23, 14, 20),
    text: "Mistakes were made during the rollout, and lessons were learned.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(11, 2, 16, 0),
    text: "Alex is on a career transition after a mutual separation.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(11, 9, 10, 30),
    text: "Please wear many hats this quarter as we streamline the team.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(11, 16, 13, 15),
    text: "It was decided that the offsite will be paused.",
  },
  {
    platform: "slack",
    channelId: "C_LEADERSHIP",
    channelName: "#leadership",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(11, 24, 9, 50),
    text: "Thanks for your patience as steps are being taken on the payroll miss.",
  },
  {
    platform: "slack",
    channelId: "C_SALES",
    channelName: "#sales",
    authorId: "U_CHRIS",
    authorName: "Chris Adelman",
    timestamp: at(10, 20, 12, 10),
    text: "Happy to send the pricing sheet this afternoon.",
  },
  {
    platform: "slack",
    channelId: "C_SALES",
    channelName: "#sales",
    authorId: "U_CHRIS",
    authorName: "Chris Adelman",
    timestamp: at(10, 27, 17, 25),
    text: "This is a best-in-class, world-class, truly transformative platform.",
  },
  {
    platform: "slack",
    channelId: "C_SALES",
    channelName: "#sales",
    authorId: "U_CHRIS",
    authorName: "Chris Adelman",
    timestamp: at(11, 3, 15, 35),
    text: "Our secret sauce is a game changer that will 10x pipeline.",
  },
  {
    platform: "slack",
    channelId: "C_SALES",
    channelName: "#sales",
    authorId: "U_CHRIS",
    authorName: "Chris Adelman",
    timestamp: at(11, 10, 11, 55),
    text: "Let's run it up the flagpole and get mindshare with the buyer.",
  },
  {
    platform: "slack",
    channelId: "C_SALES",
    channelName: "#sales",
    authorId: "U_CHRIS",
    authorName: "Chris Adelman",
    timestamp: at(11, 17, 14, 5),
    text: "We create a win-win by leveraging the whitespace in mid-market.",
  },
  {
    platform: "telegram",
    channelId: "-100200",
    channelName: "Design Guild",
    authorId: "T_SAMIRA",
    authorName: "Samira Qureshi",
    timestamp: at(10, 22, 18, 40),
    text: "The new type ramp is in Figma. I dropped the red.",
  },
  {
    platform: "telegram",
    channelId: "-100200",
    channelName: "Design Guild",
    authorId: "T_SAMIRA",
    authorName: "Samira Qureshi",
    timestamp: at(11, 5, 19, 5),
    text: "Can we circle back on the logo after critique?",
  },
  {
    platform: "telegram",
    channelId: "-100200",
    channelName: "Design Guild",
    authorId: "T_SAMIRA",
    authorName: "Samira Qureshi",
    timestamp: at(11, 12, 20, 15),
    text: "The hero line is vague. I rewrote it to say what the product does.",
  },
  {
    platform: "telegram",
    channelId: "-100200",
    channelName: "Design Guild",
    authorId: "T_SAMIRA",
    authorName: "Samira Qureshi",
    timestamp: at(11, 19, 18, 0),
    text: "Let's take this offline. I don't want to boil the ocean in the group chat.",
  },
  {
    platform: "document",
    channelId: "gdoc:q3-strategy",
    channelName: "Q3 Strategy Memo",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 4, 8, 0),
    text: "This quarter we will leverage our synergies to move the needle on retention and operationalize the learnings.",
  },
  {
    platform: "document",
    channelId: "gdoc:q3-strategy",
    channelName: "Q3 Strategy Memo",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 4, 8, 5),
    text: "The concrete work is three things: fix the invite email, publish the pricing page, and cut the unused report.",
  },
  {
    platform: "document",
    channelId: "gdoc:q3-strategy",
    channelName: "Q3 Strategy Memo",
    authorId: "U_DANA",
    authorName: "Dana Cho",
    timestamp: at(11, 4, 8, 10),
    text: "Going forward, leaders should socialize this with stakeholders and align on the north star.",
  },
  {
    platform: "document",
    channelId: "gdoc:all-hands",
    channelName: "All-hands script",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(11, 11, 8, 0),
    text: "Welcome. The product team shipped exports, and support response time is down by a day.",
  },
  {
    platform: "document",
    channelId: "gdoc:all-hands",
    channelName: "All-hands script",
    authorId: "U_MARCUS",
    authorName: "Marcus Hale",
    timestamp: at(11, 11, 8, 5),
    text: "We'll circle back on hiring after we close the loop with finance.",
  },
  {
    platform: "document",
    channelId: "gdoc:hiring",
    channelName: "Hiring plan",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(11, 18, 8, 30),
    text: "We are evaluating a workforce reduction in support and will right-size the contractor pool.",
  },
  {
    platform: "document",
    channelId: "gdoc:hiring",
    channelName: "Hiring plan",
    authorId: "U_LINA",
    authorName: "Lina Ortega",
    timestamp: at(11, 18, 8, 35),
    text: "Open roles stay open. The engineering team does not change.",
  },
];

export async function seedDatabase(store: AnyStore, options: { reset?: boolean } = {}): Promise<number> {
  if (options.reset) await Promise.resolve(store.reset());
  else await Promise.resolve(store.deleteSeed());
  for (const [index, message] of SEED.entries()) {
    const analysis = await analyzeText(message.text, { useLlm: false });
    await Promise.resolve(store.upsertItem({
      platform: message.platform,
      channelId: message.channelId,
      channelName: message.channelName,
      authorId: message.authorId,
      authorName: message.authorName,
      timestamp: message.timestamp,
      text: message.text,
      score: analysis.score,
      flagged: analysis.flagged,
      threshold: analysis.threshold,
      findings: analysis.findings,
      rewrite: analysis.rewrite,
      hiding: analysis.hiding,
      questions: analysis.questions,
      verdict: analysis.verdict,
      tier: analysis.tier,
      sourceRef: `seed:${String(index + 1).padStart(3, "0")}`,
    }));
  }
  return SEED.length;
}

export const SEED_SIZE = SEED.length;

let scoredSeed: Item[] | null = null;

/** Scores the demo corpus in memory. Nothing is written, so it works on a stateless host. */
export async function seedItems(): Promise<Item[]> {
  if (scoredSeed) return scoredSeed;
  const items: Item[] = [];
  for (const [index, message] of SEED.entries()) {
    const analysis = await analyzeText(message.text, { useLlm: false });
    items.push({
      id: index + 1,
      platform: message.platform,
      channelId: message.channelId,
      channelName: message.channelName,
      authorId: message.authorId,
      authorName: message.authorName,
      timestamp: message.timestamp,
      text: message.text,
      score: analysis.score,
      flagged: analysis.flagged,
      threshold: analysis.threshold,
      findings: analysis.findings,
      rewrite: analysis.rewrite,
      hiding: analysis.hiding,
      questions: analysis.questions,
      verdict: analysis.verdict,
      tier: analysis.tier,
      sourceRef: `seed:${String(index + 1).padStart(3, "0")}`,
    });
  }
  scoredSeed = items;
  return items;
}
