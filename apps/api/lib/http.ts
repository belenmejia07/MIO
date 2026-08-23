const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

export function options(): Response {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export async function readJson<T>(request: Request): Promise<T> {
  return (await request.json()) as T;
}
