/** Alineado a docs/contract.md + apps/api/lib/types.ts (Karen) */
export type ProductStatus =
  | "AVAILABLE"
  | "ACTIVE_IN_LIVE"
  | "PENDING_PAYMENT"
  | "RESERVED"
  | "SOLD"
  | "SHIPPED"
  | "DELIVERED"
  | "EXPIRED"
  | "PAYMENT_FAILED";

export type OrderStatus =
  | "CREATED"
  | "PENDING_PAYMENT"
  | "PAYMENT_DETECTED"
  | "PAYMENT_VALIDATING"
  | "PAID"
  | "TOKENIZING"
  | "TOKENIZED"
  | "READY_TO_SHIP"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "EXPIRED"
  | "REFUNDED"
  | "PAYMENT_RECEIVED_TOO_LATE"
  | "QUEUED"
  | "PRODUCT_UNAVAILABLE";

export type FeedEventType =
  | "CLAIM_CREATED"
  | "ORDER_CREATED"
  | "PAYMENT_DETECTED"
  | "PAYMENT_VALIDATED"
  | "RESERVATION_CONFIRMED"
  | "TOKEN_GENERATED"
  | "ORDER_EXPIRED"
  | "QUEUE_JOINED"
  | "QUEUE_ADVANCED";

export type QvacMode = "AUTO_MATCH" | "SUGGESTION" | "MANUAL_REQUIRED";

export interface Product {
  id: string;
  type: string;
  brand: string;
  color: string;
  size: string;
  price: number;
  status: ProductStatus;
  photo_url: string;
}

export interface Order {
  id: string;
  productId: string;
  buyerId: string;
  buyerWallet: string | null;
  priceAtClaim: number;
  status: OrderStatus;
  liveSessionId: string;
  /** null mientras QUEUED; se setea al promover a PENDING_PAYMENT */
  expiresAt: string | null;
  /** posición en cola (arranca en 2; el que paga cuenta como 1). null fuera de QUEUED */
  queuePosition?: number | null;
}

export interface PaymentInstructions {
  wallet_address: string;
  amount: number;
  token: string;
  network: string;
}

export interface FeedEvent {
  id: string;
  timestamp: string;
  type: FeedEventType;
  orderId: string;
  productId: string;
  message: string;
}

export interface FeedResponse {
  events: FeedEvent[];
  next_cursor: string;
}

export interface QvacCandidate {
  product_id: string;
  match_score: number;
}

export interface QvacSuggestionPayload {
  timestamp: string;
  mode: QvacMode;
  candidate_products: QvacCandidate[];
}

export type RailState =
  | "AVAILABLE"
  | "RESERVING"
  | "PENDING"
  | "QUEUED"
  | "UNAVAILABLE"
  | "EXPIRED";

export function productLine(product: Pick<Product, "type" | "brand" | "color" | "size">) {
  return `${product.type.toUpperCase()} ${product.brand.toUpperCase()} · ${product.color} · ${product.size}`;
}
