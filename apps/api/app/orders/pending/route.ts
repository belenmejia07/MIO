import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockPendingOrders } from "@/lib/mock/handlers";
import { getPendingOrders } from "@/lib/services/orders";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET() {
  if (isMockApi()) {
    return json(mockPendingOrders());
  }
  return json(await getPendingOrders());
}
