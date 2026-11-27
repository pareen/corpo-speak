import { toPublic } from "../../src/board/submit.js";
import { boardStoreFromEnv } from "../../src/board/store.js";

export async function GET(): Promise<Response> {
  const store = boardStoreFromEnv();
  if (!store) {
    return Response.json({ storage: "unconfigured", listings: [] });
  }
  const listings = (await store.list()).map(toPublic).sort((a, b) => b.rankScore - a.rankScore);
  return Response.json({ storage: "blob", listings });
}
