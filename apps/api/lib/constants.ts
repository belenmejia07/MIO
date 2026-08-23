export const RESERVATION_TIMEOUT_MS = 120_000;

export const PRODUCT_LOCK_STATUSES = [
  "RESERVED",
  "SOLD",
  "SHIPPED",
  "DELIVERED",
] as const;

export const ORDER_WINNING_STATUSES = [
  "PAID",
  "TOKENIZING",
  "TOKENIZED",
  "READY_TO_SHIP",
  "SHIPPED",
  "DELIVERED",
] as const;
