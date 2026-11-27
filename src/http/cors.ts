export const PUBLIC_CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: PUBLIC_CORS });
}

export function emptyCors(status = 204): Response {
  return new Response(null, { status, headers: PUBLIC_CORS });
}
