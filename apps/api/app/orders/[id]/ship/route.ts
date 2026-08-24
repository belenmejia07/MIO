import { json, options, readJson } from "@/lib/http";
import { shipOrder } from "@/lib/services/shipping";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const body = await readJson<{ shipping_address?: string }>(request);
    const result = await shipOrder(id, body.shipping_address ?? "");
    return json(result.body, result.status);
  } catch (error) {
    console.error(error);
    return json({ error: "INTERNAL_ERROR" }, 500);
  }
}
