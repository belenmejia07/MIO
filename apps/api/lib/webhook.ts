import type { PaymentRejectedEvent, PaymentValidatedEvent } from "@/lib/types";
import { isRejectedEvent } from "@/lib/services/payments";

type WebhookBody = Record<string, unknown>;

export function parsePaymentWebhook(
  body: unknown,
): { kind: "rejected"; event: PaymentRejectedEvent } | { kind: "validated"; event: PaymentValidatedEvent } {
  const raw = body as WebhookBody;
  const kind = raw.type ?? raw.event ?? raw.event_type;

  if (kind === "payment_rejected" || isRejectedEvent(raw as unknown as PaymentValidatedEvent | PaymentRejectedEvent)) {
    return {
      kind: "rejected",
      event: raw as unknown as PaymentRejectedEvent,
    };
  }

  return {
    kind: "validated",
    event: raw as unknown as PaymentValidatedEvent,
  };
}
