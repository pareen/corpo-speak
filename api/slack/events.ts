import { handleSlackEvent, verifySlackSignature } from "../../src/http/slack-webhook.js";

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  const secret = process.env.SLACK_SIGNING_SECRET?.trim();
  if (!secret) {
    return Response.json({ error: "Set SLACK_SIGNING_SECRET on the Vercel project, then set the Events API request URL to /api/slack/events." }, { status: 503 });
  }
  const ok = verifySlackSignature(raw, request.headers.get("x-slack-request-timestamp"), request.headers.get("x-slack-signature"), secret);
  if (!ok) return Response.json({ error: "Invalid Slack signature." }, { status: 401 });
  if (request.headers.get("x-slack-retry-num")) {
    return Response.json({ ok: true, duplicate: true });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const result = await handleSlackEvent(body);
  return Response.json(result.json, { status: result.status });
}
