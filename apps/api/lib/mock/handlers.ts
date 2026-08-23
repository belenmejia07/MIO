import { RESERVATION_TIMEOUT_MS } from "@/lib/constants";
import { isMockQvac, isMockWdk } from "@/lib/flags";
import { toIso } from "@/lib/serialize";
import type {
  ClaimRequest,
  Order,
  PaymentInstructions,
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

const MOCK_ORDER_BASE: Order = {
  id: "ORDER-10045",
  productId: "PRENDA-023",
  buyerId: "USER-52",
  buyerWallet: null,
  priceAtClaim: 15,
  status: "PENDING_PAYMENT",
  liveSessionId: "LIVE-01",
  expiresAt: "2026-08-22T15:44:34Z",
};

const MOCK_QVAC: QvacSuggestionPayload = {
  timestamp: "2026-08-22T15:41:02Z",
  mode: "SUGGESTION",
  candidate_products: [{ product_id: "PRENDA-023", match_score: 0.82 }],
};

let lastClaim: Order = {
  ...MOCK_ORDER_BASE,
  expiresAt: toIso(new Date(Date.now() + RESERVATION_TIMEOUT_MS)),
};
let claimedAtMs = Date.now();
let lastQvac: QvacSuggestionPayload | null = isMockQvac() ? MOCK_QVAC : null;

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
  };
  return { status: 200, body: lastClaim };
}

export function mockActiveProduct(): Product {
  return MOCK_PRODUCT;
}

export function mockGetOrder(id: string): Order {
  return {
    ...lastClaim,
    id,
    status: mockOrderStatus(),
    buyerWallet: mockOrderStatus() === "PENDING_PAYMENT" ? null : "0xBUYER",
  };
}

export function mockFeed(since: string | null): { events: unknown[]; next_cursor: string } {
  const event = {
    id: "evt_001",
    timestamp: "2026-08-22T15:42:31Z",
    type: "CLAIM_CREATED",
    orderId: lastClaim.id,
    productId: lastClaim.productId,
    message: "Alguien reclamó PRENDA-023",
  };
  const events = !since || since < event.timestamp ? [event] : [];
  return {
    events,
    next_cursor: events[0]?.timestamp ?? since ?? event.timestamp,
  };
}

export function mockSetActiveProduct(productId: string): Product {
  return { ...MOCK_PRODUCT, id: productId };
}

export function mockPostQvac(liveId: string, body: { mode: QvacSuggestionPayload["mode"]; candidate_products: QvacSuggestionPayload["candidate_products"] }): QvacSuggestionPayload {
  lastQvac = {
    timestamp: toIso(new Date()),
    mode: body.mode,
    candidate_products: body.candidate_products,
  };
  void liveId;
  return lastQvac;
}

export function mockGetQvac(): QvacSuggestionPayload | null {
  return lastQvac;
}

export function mockPaymentInstructions(orderId: string): PaymentInstructions {
  void orderId;
  return {
    wallet_address: "0x...",
    amount: 15,
    token: "USDT",
    network: "sepolia",
  };
}

export function mockPaymentWebhook(body: PaymentValidatedEvent | PaymentRejectedEvent): {
  already_processed: boolean;
  result: string;
} {
  if ("reason" in body) {
    return { already_processed: false, result: "payment_rejected" };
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
