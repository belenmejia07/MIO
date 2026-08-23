import { json, options } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockPaymentInstructions } from "@/lib/mock/handlers";
import { getPaymentInstructions } from "@/lib/services/orders";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    if (isMockApi()) {
      return json(mockPaymentInstructions(id));
    }
    const instructions = await getPaymentInstructions(id);
    if (!instructions) {
      return json({ error: "NOT_FOUND" }, 404);
    }
    return json(instructions);
  } catch (error) {
    console.error(error);
    return json({ error: "INTERNAL_ERROR" }, 500);
  }
}
