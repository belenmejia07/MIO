import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockPaymentInstructions } from "@/lib/mock/handlers";
import { getPaymentInstructions } from "@/lib/services/orders";

export function OPTIONS() {
  return options();
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (isMockApi()) {
    return json(mockPaymentInstructions(id));
  }
  const instructions = await getPaymentInstructions(id);
  if (!instructions) {
    return json({ error: "ORDER_NOT_FOUND" }, 404);
  }
  return json(instructions);
}
