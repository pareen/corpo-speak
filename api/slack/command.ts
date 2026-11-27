import { handleSlackCommand, verifySlackSignature } from "../../src/http/slack-webhook.js";

export async function POST(request: Request): Promise<Response> {
  const raw = await request.text();
  const secret = process.env.SLACK_SIGNING_SECRET?.trim();
  if (!secret) {
    return Response.json({ response_type: "ephemeral", text: "Set SLACK_SIGNING_SECRET, then point the /corpo request URL at /api/slack/command." }, { status: 503 });
  }
  const ok = verifySlackSignature(raw, request.headers.get("x-slack-request-timestamp"), request.headers.get("x-slack-signature"), secret);
  if (!ok) return Response.json({ response_type: "ephemeral", text: "Invalid Slack signature." }, { status: 401 });
  const text = await handleSlackCommand(new URLSearchParams(raw));
  return Response.json({ response_type: "ephemeral", text });
}
