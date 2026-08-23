import { json, options, readJson } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockGetQvac, mockPostQvac } from "@/lib/mock/handlers";
import { getQvacSuggestion, saveQvacSuggestion } from "@/lib/services/live";
import type { QvacMode, QvacSuggestionPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (isMockApi()) {
    return json(mockGetQvac());
  }
  return json(await getQvacSuggestion(id));
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await readJson<{
    mode: QvacMode;
    candidate_products: QvacSuggestionPayload["candidate_products"];
  }>(request);

  if (isMockApi()) {
    return json(mockPostQvac(id, body));
  }
  return json(await saveQvacSuggestion(id, { mode: body.mode, candidate_products: body.candidate_products }));
}
