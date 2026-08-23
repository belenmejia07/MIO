import { json, options, readJson } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockPaymentWebhook } from "@/lib/mock/handlers";
import { confirmValidatedPayment, isRejectedEvent, rejectPayment } from "@/lib/services/payments";
import type { PaymentRejectedEvent, PaymentValidatedEvent } from "@/lib/types";

export function OPTIONS() {
  return options();
}

export async function POST(request: Request) {
  const body = await readJson<PaymentValidatedEvent | PaymentRejectedEvent>(request);

  if (isMockApi()) {
    return json(mockPaymentWebhook(body));
  }

  try {
    if (isRejectedEvent(body)) {
      return json(await rejectPayment(body));
    }
    return json(await confirmValidatedPayment(body));
  } catch (error) {
    if (error instanceof Error && error.message === "ORDER_NOT_FOUND") {
      return json({ error: "ORDER_NOT_FOUND" }, 404);
    }
    throw error;
  }
}
