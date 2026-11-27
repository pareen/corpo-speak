import { boardStoreFromEnv, entryId } from "../../src/board/store.js";

export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[a-f0-9]{32}$/.test(id)) return new Response("Missing card id.", { status: 400 });
  const store = boardStoreFromEnv();
  if (!store) return new Response("Board storage is not configured.", { status: 503 });
  const records = await store.list();
  const match = records.find((record) => entryId(record.listing.publicKey) === id);
  if (!match) return new Response("No card.", { status: 404 });
  const png = await store.readCard(match.listing.publicKey);
  if (!png) return new Response("No card image.", { status: 404 });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=300" } });
}
