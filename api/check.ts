import { analyzeText } from "../src/core/detect.js";
import { emptyCors, jsonResponse } from "../src/http/cors.js";
import { clientIp, rateLimited } from "../src/http/rate-limit.js";

export function OPTIONS(): Response {
  return emptyCors();
}

export async function GET(request: Request): Promise<Response> {
  if (rateLimited(`check:${clientIp(request)}`)) return jsonResponse({ error: "Too many scores from this address. Wait a minute." }, 429);
  const text = new URL(request.url).searchParams.get("text") ?? "";
  if (!text.trim()) return jsonResponse({ error: "Pass ?text= or POST {\"text\":\"...\"}." }, 400);
  return jsonResponse(await analyzeText(text));
}

export async function POST(request: Request): Promise<Response> {
  if (rateLimited(`check:${clientIp(request)}`)) return jsonResponse({ error: "Too many scores from this address. Wait a minute." }, 429);
  const body = (await request.json().catch(() => null)) as { text?: string; threshold?: number } | null;
  const text = body?.text ?? "";
  if (!text.trim()) return jsonResponse({ error: "JSON body needs a text field." }, 400);
  const threshold = typeof body?.threshold === "number" ? body.threshold : undefined;
  return jsonResponse(await analyzeText(text, { threshold }));
}
