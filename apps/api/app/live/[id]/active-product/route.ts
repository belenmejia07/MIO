import { json, options, readJson } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockSetActiveProduct } from "@/lib/mock/handlers";
import { setActiveProduct } from "@/lib/services/orders";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  void id;
  const body = await readJson<{ productId: string }>(request);
  if (isMockApi()) {
    return json(mockSetActiveProduct(body.productId));
  }
  const result = await setActiveProduct(body.productId);
  return json(result.body, result.status);
}
