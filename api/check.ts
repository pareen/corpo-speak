import { analyzeText } from "../src/core/detect.js";

export async function GET(request: Request): Promise<Response> {
  const text = new URL(request.url).searchParams.get("text") ?? "";
  if (!text.trim()) return Response.json({ error: "Pass ?text= or POST {\"text\":\"...\"}." }, { status: 400 });
  return Response.json(await analyzeText(text, { useLlm: false }));
}

export async function POST(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { text?: string; threshold?: number } | null;
  const text = body?.text ?? "";
  if (!text.trim()) return Response.json({ error: "JSON body needs a text field." }, { status: 400 });
  const threshold = typeof body?.threshold === "number" ? body.threshold : undefined;
  return Response.json(await analyzeText(text, { threshold, useLlm: false }));
}
