import { seedReport } from "../src/http/report-data.js";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const from = dateArg(url.searchParams.get("from"), false);
  const to = dateArg(url.searchParams.get("to"), true);
  const payload = await seedReport({
    platform: url.searchParams.get("platform") ?? undefined,
    channel: url.searchParams.get("channel") ?? undefined,
    person: url.searchParams.get("person") ?? undefined,
    from,
    to,
  });
  if (url.searchParams.get("format") === "md") {
    return new Response(payload.markdown, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
  }
  return Response.json(payload);
}

function dateArg(value: string | null, end: boolean): number | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  return end ? Date.UTC(year, month - 1, day, 23, 59, 59, 999) : Date.UTC(year, month - 1, day);
}
