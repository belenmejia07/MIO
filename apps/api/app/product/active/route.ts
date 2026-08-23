import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockActiveProduct } from "@/lib/mock/handlers";
import { getActiveProduct } from "@/lib/services/orders";

export function OPTIONS() {
  return options();
}

export async function GET(request: Request) {
  const liveSessionId = new URL(request.url).searchParams.get("liveSessionId") ?? "";
  if (isMockApi()) {
    return json(mockActiveProduct());
  }
  const product = await getActiveProduct(liveSessionId);
  if (!product) {
    return json({ error: "NO_ACTIVE_PRODUCT" }, 404);
  }
  return json(product);
}
