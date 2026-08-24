import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockGetOrder } from "@/lib/mock/handlers";
import { getOrder } from "@/lib/services/orders";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (isMockApi()) {
    try {
      return json(mockGetOrder(id));
    } catch {
      return json({ error: "NOT_FOUND" }, 404);
    }
  }
  const order = await getOrder(id);
  if (!order) {
    return json({ error: "NOT_FOUND" }, 404);
  }
  return json(order);
}
