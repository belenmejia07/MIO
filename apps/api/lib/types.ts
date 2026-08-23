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
  /** null mientras QUEUED; ISO cuando PENDING_PAYMENT+ */
  expiresAt: string | null;
  /** 1 = primero esperando (quien paga no cuenta aquí). null fuera de QUEUED */
  queuePosition?: number | null;
}

export interface Payment {
  id: string;
  orderId: string;
  amount: number;
  txHash: string;
  token: string;
  network: string;
  confirmed: boolean;
  timestamp: string;
}

export interface TokenRecord {
  id: string;
  orderId: string;
  txHash: string;
  createdAt: string;
}

export interface FeedEvent {
  id: string;
  timestamp: string;
  type: FeedEventType;
  orderId: string;
  productId: string;
  message: string;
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

export interface PaymentInstructions {
  wallet_address: string;
  amount: number;
  token: string;
  network: string;
}

export interface PendingPaymentOrder {
  order_id: string;
  expected_amount: number;
  seller_wallet: string;
  expires_at: string;
}

export interface PaymentValidatedEvent {
  order_id: string;
  product_id: string;
  amount: number;
  tx_hash: string;
  token_id: string;
  timestamp: string;
  wallet: {
    buyer_wallet: string;
    seller_wallet: string;
  };
}

export interface PaymentRejectedEvent {
  order_id: string;
  reason: "PAYMENT_INVALID" | "WRONG_TOKEN_OR_NETWORK";
  tx_hash?: string;
  timestamp: string;
}

export interface ClaimRequest {
  productId: string;
  buyerId: string;
  liveSessionId: string;
}

export type PaymentWebhookResponse =
  | { received: true }
  | { already_processed: true; result: string };
