import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockFeed } from "@/lib/mock/handlers";
import { getLiveFeed } from "@/lib/services/live";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const since = new URL(request.url).searchParams.get("since");
  if (isMockApi()) {
    return json(mockFeed(since));
  }
  return json(await getLiveFeed(id, since));
}
