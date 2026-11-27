import { removeListing, submitListing } from "../../src/board/submit.js";
import { boardStoreFromEnv } from "../../src/board/store.js";

export async function POST(request: Request): Promise<Response> {
  const store = boardStoreFromEnv();
  if (!store) return Response.json({ error: "Board storage is not configured." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const result = await submitListing(store, body);
  return Response.json(result.json, { status: result.status });
}

export async function DELETE(request: Request): Promise<Response> {
  const store = boardStoreFromEnv();
  if (!store) return Response.json({ error: "Board storage is not configured." }, { status: 503 });
  const body = await request.json().catch(() => null);
  const result = await removeListing(store, body);
  return Response.json(result.json, { status: result.status });
}
