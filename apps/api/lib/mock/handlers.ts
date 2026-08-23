import { RESERVATION_TIMEOUT_MS } from "@/lib/constants";
import { isMockQvac, isMockWdk } from "@/lib/flags";
import { toIso } from "@/lib/serialize";
import type {
  ClaimRequest,
  Order,
  PaymentInstructions,
  PendingPaymentOrder,
  PaymentRejectedEvent,
  PaymentValidatedEvent,
  Product,
  QvacSuggestionPayload,
} from "@/lib/types";

const MOCK_PRODUCT: Product = {
  id: "PRENDA-023",
  type: "camisa",
  brand: "Zara",
  color: "azul",
  size: "M",
  price: 15,
  status: "ACTIVE_IN_LIVE",
  photo_url: "https://...",
};

const MOCK_QVAC: QvacSuggestionPayload = {
  timestamp: "2026-08-22T15:41:02Z",
  mode: "SUGGESTION",
  candidate_products: [{ product_id: "PRENDA-023", match_score: 0.82 }],
};

const MOCK_FEED_EVENT = {
  id: "evt_001",
  timestamp: "2026-08-22T15:42:31Z",
  type: "CLAIM_CREATED" as const,
  orderId: "ORDER-10045",
  productId: "PRENDA-023",
  message: "Alguien reclamó PRENDA-023",
};

let activeProduct: Product = { ...MOCK_PRODUCT };
let lastClaim: Order = {
  id: "ORDER-10045",
  productId: "PRENDA-023",
  buyerId: "USER-52",
  buyerWallet: null,
  priceAtClaim: 15,
  status: "PENDING_PAYMENT",
  liveSessionId: "LIVE-01",
  expiresAt: "2026-08-22T15:44:34Z",
  queuePosition: null,
};
let claimedAtMs = Date.now();
let lastQvac: QvacSuggestionPayload | null = isMockQvac() ? MOCK_QVAC : null;
let processedTxHashes = new Set<string>();

function mockOrderStatus(): Order["status"] {
  if (!isMockWdk()) return lastClaim.status;
  const elapsed = Date.now() - claimedAtMs;
  if (elapsed >= 2000) return "TOKENIZED";
  if (elapsed >= 800) return "PAID";
  return "PENDING_PAYMENT";
}

export function mockClaim(body: ClaimRequest): { status: number; body: Order | { error: string } } {
  if (body.productId === "PRENDA-UNAVAILABLE") {
    return { status: 409, body: { error: "PRODUCT_NOT_AVAILABLE" } };
  }

  claimedAtMs = Date.now();
  lastClaim = {
    id: "ORDER-10045",
    productId: body.productId,
    buyerId: body.buyerId,
    buyerWallet: null,
    priceAtClaim: 15,
    status: "PENDING_PAYMENT",
    liveSessionId: body.liveSessionId,
    expiresAt: toIso(new Date(claimedAtMs + RESERVATION_TIMEOUT_MS)),
    queuePosition: null,
  };
  return { status: 200, body: lastClaim };
}

export function mockActiveProduct(): Product {
  return activeProduct;
}

export function mockGetOrder(id: string): Order {
  const status = mockOrderStatus();
  return {
    ...lastClaim,
    id,
    status,
    buyerWallet: status === "PENDING_PAYMENT" ? null : lastClaim.buyerWallet ?? "0xBUYER",
  };
}

export function mockFeed(since: string | null): { events: typeof MOCK_FEED_EVENT[]; next_cursor: string } {
  const event = {
    ...MOCK_FEED_EVENT,
    orderId: lastClaim.id,
    productId: lastClaim.productId,
  };
  const events = !since || since < event.timestamp ? [event] : [];
  return {
    events,
    next_cursor: events.at(-1)?.timestamp ?? since ?? event.timestamp,
  };
}

export function mockSetActiveProduct(productId: string): Product {
  activeProduct = { ...MOCK_PRODUCT, id: productId, status: "ACTIVE_IN_LIVE" };
  return activeProduct;
}

export function mockPostQvac(
  liveId: string,
  body: { mode: QvacSuggestionPayload["mode"]; candidate_products: QvacSuggestionPayload["candidate_products"] },
): QvacSuggestionPayload {
  void liveId;
  lastQvac = {
    timestamp: toIso(new Date()),
    mode: body.mode,
    candidate_products: body.candidate_products,
  };
  return lastQvac;
}

export function mockGetQvac(): QvacSuggestionPayload | null {
  return lastQvac;
}

export function mockPaymentInstructions(orderId: string): PaymentInstructions {
  void orderId;
  return {
    wallet_address: "0x...",
    amount: lastClaim.priceAtClaim,
    token: "USDT",
    network: "sepolia",
  };
}

export function mockPendingOrders(): { orders: PendingPaymentOrder[] } {
  const status = mockOrderStatus();
  if (status !== "PENDING_PAYMENT") {
    return { orders: [] };
  }
  if (!lastClaim.expiresAt) {
    return { orders: [] };
  }
  const instructions = mockPaymentInstructions(lastClaim.id);
  return {
    orders: [
      {
        order_id: lastClaim.id,
        expected_amount: lastClaim.priceAtClaim,
        seller_wallet: instructions.wallet_address,
        expires_at: lastClaim.expiresAt,
      },
    ],
  };
}

export function mockPaymentWebhook(body: PaymentValidatedEvent | PaymentRejectedEvent): {
  already_processed: boolean;
  result: string;
} {
  if ("reason" in body) {
    lastClaim = { ...lastClaim, status: "CANCELLED" };
    return { already_processed: false, result: "payment_rejected" };
  }

  if (processedTxHashes.has(body.tx_hash)) {
    return { already_processed: true, result: "already_processed" };
  }
  processedTxHashes.add(body.tx_hash);

  if (lastClaim.status === "PAID" || lastClaim.status === "TOKENIZED") {
    lastClaim = {
      ...lastClaim,
      id: body.order_id,
      productId: body.product_id,
      buyerWallet: body.wallet.buyer_wallet,
      status: "PAYMENT_RECEIVED_TOO_LATE",
    };
    return { already_processed: false, result: "payment_received_too_late" };
  }

  lastClaim = {
    ...lastClaim,
    id: body.order_id,
    productId: body.product_id,
    buyerWallet: body.wallet.buyer_wallet,
    status: "PAID",
  };
  return { already_processed: false, result: "payment_validated" };
}
