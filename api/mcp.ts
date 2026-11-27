import { emptyCors, PUBLIC_CORS } from "../src/http/cors.js";
import { handleMcpRpc } from "../src/http/mcp-http.js";

export function OPTIONS(): Response {
  return emptyCors();
}

export async function GET(): Promise<Response> {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "POST JSON-RPC to this URL. Stateless Streamable HTTP." }, id: null },
    { status: 405, headers: PUBLIC_CORS },
  );
}

export async function POST(request: Request): Promise<Response> {
  const message = (await request.json().catch(() => null)) as { id?: number | string | null; method?: string } | null;
  if (!message || typeof message !== "object") {
    return Response.json({ jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null }, { status: 400, headers: PUBLIC_CORS });
  }
  const result = await handleMcpRpc(message);
  if (result.body === null) return new Response(null, { status: result.status, headers: PUBLIC_CORS });
  return Response.json(result.body, { status: result.status, headers: PUBLIC_CORS });
}
