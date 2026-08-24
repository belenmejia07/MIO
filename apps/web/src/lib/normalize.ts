import type { Order } from "./types";

/** Normaliza Order de Karen (queuePosition + expiresAt null en cola). */
export function normalizeOrder(order: Order): Order {
  const queued = order.status === "QUEUED";
  const expires = order.expiresAt;
  const farFuture =
    typeof expires === "string" &&
    !Number.isNaN(Date.parse(expires)) &&
    new Date(expires).getUTCFullYear() >= 2099;

  return {
    ...order,
    expiresAt: queued || farFuture || !expires ? null : expires,
    queuePosition: queued ? (order.queuePosition ?? null) : null,
  };
}
