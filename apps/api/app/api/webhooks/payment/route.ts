import { json, options, readJson } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockPaymentWebhook } from "@/lib/mock/handlers";
import { confirmValidatedPayment, rejectPayment } from "@/lib/services/payments";
import { parsePaymentWebhook } from "@/lib/webhook";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function POST(request: Request) {
  const body = await readJson<unknown>(request);
  const parsed = parsePaymentWebhook(body);

  if (isMockApi()) {
    return json(mockPaymentWebhook(parsed.event));
  }

  if (parsed.kind === "rejected") {
    const result = await rejectPayment(parsed.event);
    return json(result);
  }

  const result = await confirmValidatedPayment(parsed.event);
  return json(result);
}
