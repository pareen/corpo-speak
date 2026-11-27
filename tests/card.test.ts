import { createHash, generateKeyPairSync, createPrivateKey, createPublicKey } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildCultureCard } from "../src/card/render.js";
import { cultureStats, pickTier } from "../src/card/model.js";
import { canonicalDelete, signDelete, signListing, verifyDelete, verifyListing, type ListingBody } from "../src/card/sign.js";
import { listingFromCard } from "../src/board/client.js";
import { memoryBoardStore } from "../src/board/store.js";
import { removeListing, submitListing } from "../src/board/submit.js";
import { validateListing } from "../src/rankings/validate.js";
import type { Item } from "../src/types.js";

function item(index: number, score: number, text = "SECRET_MESSAGE_BODY"): Item {
  const day = 86_400_000;
  return {
    id: index,
    platform: "slack",
    channelId: "C1",
    channelName: "general",
    authorId: "U1",
    authorName: "SECRET_NAME_ADA",
    timestamp: Date.UTC(2026, 9, 1) + index * day,
    text,
    score,
    flagged: score >= 40,
    threshold: 40,
    findings: [],
    rewrite: "SECRET_REWRITE",
    hiding: "",
    questions: [],
    verdict: score >= 60 ? "evasive" : score >= 35 ? "mixed" : "direct",
    tier: "heuristic",
    sourceRef: null,
  };
}

function sample(count = 40, score = 12): Item[] {
  return Array.from({ length: count }, (_, index) => item(index, score));
}

describe("culture card", () => {
  it("refuses a sample that is too small to brag", () => {
    expect(() => cultureStats(sample(12), { label: "last 30 days", from: Date.UTC(2026, 9, 1), to: Date.UTC(2026, 10, 1) }, Date.UTC(2026, 10, 1))).toThrow(/40 scored messages/);
  });

  it("keeps message text and names out of the aggregate and the PNG", async () => {
    const card = await buildCultureCard(sample(), { label: "last 90 days", from: Date.UTC(2026, 8, 1), to: Date.UTC(2026, 10, 27) }, {
      orgName: "Harbor Kiln",
      website: "https://example.com",
      sector: "software",
      hiring: true,
      careersUrl: "https://example.com/jobs",
    }, Date.UTC(2026, 10, 27));
    const dumped = JSON.stringify(card.stats) + card.svgs.x + card.pngs.x.toString("utf8");
    expect(dumped).not.toContain("SECRET_MESSAGE_BODY");
    expect(dumped).not.toContain("SECRET_NAME_ADA");
    expect(dumped).not.toContain("SECRET_REWRITE");
    expect(card.stats.directness).toBe(88);
    expect(card.stats.tierId).toBe("musk");
    expect(card.pngs.x.readUInt32BE(16)).toBe(1200);
    expect(card.pngs.x.readUInt32BE(20)).toBe(675);
    expect(card.pngs.linkedin.readUInt32BE(20)).toBe(627);
    expect(card.pngs.og.readUInt32BE(20)).toBe(630);
    expect(card.caption).toContain("Harbor Kiln");
    expect(card.caption).toContain("We're hiring");
    expect(card.xIntent).toContain("https://twitter.com/intent/tweet");
  });

  it("does not give the top badge to a high flag rate", () => {
    expect(pickTier(90, 0.5).id).not.toBe("musk");
    expect(pickTier(20, 0.8).id).toBe("fog");
    expect(pickTier(72, 0.2).id).toBe("paypal");
  });
});

describe("board submit", () => {
  function signed(extra: Partial<ListingBody> = {}) {
    const pair = generateKeyPairSync("ed25519");
    const publicKey = Buffer.from(pair.publicKey.export({ type: "spki", format: "der" })).toString("base64");
    const body: ListingBody = {
      v: 1,
      example: false,
      company: "Northline",
      website: "https://example.com",
      sector: "fintech",
      hiring: false,
      periodLabel: "last 30 days",
      periodFrom: "2026-10-01",
      periodTo: "2026-11-01",
      generatedAt: "2026-11-27T00:00:00.000Z",
      sampleSize: 80,
      directness: 74,
      flaggedPct: 18,
      trend: "flat",
      tier: "paypal",
      tierLabel: "PayPal blunt",
      strengths: ["owners named"],
      publicKey,
      ...extra,
    };
    const signature = signListing(body, pair.privateKey);
    return { listing: { ...body, signature }, privateKey: pair.privateKey, publicKey };
  }

  it("rejects message text and accepts a signed aggregate", async () => {
    const store = memoryBoardStore();
    const bad = signed();
    const dirty = { ...bad.listing, text: "the actual message" };
    expect(validateListing(dirty)[0]).toMatch(/unexpected field/);
    const refused = await submitListing(store, { listing: dirty });
    expect(refused.status).toBe(400);

    const ok = await submitListing(store, { listing: bad.listing }, Date.parse("2026-11-27T00:00:00.000Z"));
    expect(ok.status).toBe(200);
    expect((await store.list())[0]?.listing.company).toBe("Northline");

    const again = await submitListing(store, { listing: bad.listing }, Date.parse("2026-11-27T00:05:00.000Z"));
    expect(again.status).toBe(429);

    const at = "2026-11-27T01:00:00.000Z";
    const removed = await removeListing(store, {
      publicKey: bad.publicKey,
      at,
      signature: signDelete(bad.publicKey, at, bad.privateKey),
    }, Date.parse(at));
    expect(removed.status).toBe(200);
    expect(await store.list()).toEqual([]);
  });

  it("rejects a delete signed by a different key", async () => {
    const store = memoryBoardStore();
    const first = signed();
    await submitListing(store, { listing: first.listing }, Date.parse("2026-11-27T00:00:00.000Z"));
    const other = generateKeyPairSync("ed25519");
    const at = "2026-11-27T02:00:00.000Z";
    const result = await removeListing(store, {
      publicKey: first.publicKey,
      at,
      signature: signDelete(first.publicKey, at, other.privateKey),
    }, Date.parse(at));
    expect(result.status).toBe(401);
    expect(verifyDelete(first.publicKey, at, signDelete(first.publicKey, at, first.privateKey))).toBe(true);
    expect(verifyListing(first.listing)).toBe(true);
    expect(canonicalDelete(first.publicKey, at)).toContain("delete");
  });

  it("signs the card image hash into the listing", async () => {
    const card = await buildCultureCard(sample(), { label: "last 90 days", from: Date.UTC(2026, 8, 1), to: Date.UTC(2026, 10, 27) }, {
      orgName: "Harbor Kiln",
      website: "https://example.com",
      sector: "software",
      hiring: false,
    });
    const pair = generateKeyPairSync("ed25519");
    const privateKey = createPrivateKey({ key: pair.privateKey.export({ type: "pkcs8", format: "pem" }), format: "pem" });
    const publicKey = Buffer.from(createPublicKey(privateKey).export({ type: "spki", format: "der" })).toString("base64");
    const listing = listingFromCard(card, publicKey, privateKey);
    expect(listing.cardSha256).toBe(createHash("sha256").update(card.pngs.x).digest("hex"));
    expect(verifyListing(listing)).toBe(true);
    const store = memoryBoardStore();
    const posted = await submitListing(store, { listing, cardPng: card.pngs.x.toString("base64") });
    expect(posted.status).toBe(200);
    expect((await store.readCard(publicKey))?.readUInt32BE(16)).toBe(1200);
  });
});
