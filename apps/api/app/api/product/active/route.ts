import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockActiveProduct } from "@/lib/mock/handlers";
import { getActiveProduct } from "@/lib/services/orders";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(request: Request) {
  const liveSessionId = new URL(request.url).searchParams.get("liveSessionId") ?? "";
  try {
    if (isMockApi()) {
      return json(mockActiveProduct());
    }
    const product = await getActiveProduct(liveSessionId);
    if (!product) {
      return json({ error: "PRODUCT_NOT_AVAILABLE" }, 404);
    }
    return json(product);
  } catch (error) {
    console.error(error);
    return json({ error: "INTERNAL_ERROR" }, 500);
  }
}
