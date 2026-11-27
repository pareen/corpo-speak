import { handleTelegramUpdate } from "../src/http/slack-webhook.js";

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!expected) {
    return Response.json({ error: "Set TELEGRAM_WEBHOOK_SECRET, then setWebhook to /api/telegram with that secret_token." }, { status: 503 });
  }
  if (request.headers.get("x-telegram-bot-api-secret-token") !== expected) {
    return Response.json({ error: "Invalid Telegram secret token." }, { status: 401 });
  }
  const update = await request.json().catch(() => null);
  await handleTelegramUpdate(update);
  return Response.json({ ok: true });
}
