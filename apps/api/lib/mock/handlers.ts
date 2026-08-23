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
  photo_url: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=200&h=200&fit=crop",
};

const MOCK_QVAC: QvacSuggestionPayload = {
  timestamp: "2026-08-22T15:41:02Z",
  mode: "SUGGESTION",
  candidate_products: [{ product_id: "PRENDA-023", match_score: 0.82 }],
};

type FeedEvt = {
  id: string;
  timestamp: string;
  type: string;
  orderId: string;
  productId: string;
  message: string;
};

type MockStore = {
  activeProduct: Product;
  lastClaim: Order;
  ordersById: Map<string, Order>;
  claimedAtMs: number;
  lastQvac: QvacSuggestionPayload | null;
  processedTxHashes: Set<string>;
  feedEvents: FeedEvt[];
};

const g = globalThis as unknown as { __mioApiMockStore?: MockStore };

function store(): MockStore {
  if (!g.__mioApiMockStore) {
    g.__mioApiMockStore = {
      activeProduct: { ...MOCK_PRODUCT },
      lastClaim: {
        id: "ORDER-SEED",
        productId: "PRENDA-023",
        buyerId: "USER-52",
        buyerWallet: null,
        priceAtClaim: 15,
        status: "PENDING_PAYMENT",
        liveSessionId: "LIVE-01",
        expiresAt: null,
        queuePosition: null,
      },
      ordersById: new Map(),
      claimedAtMs: Date.now(),
      lastQvac: isMockQvac() ? { ...MOCK_QVAC } : null,
      processedTxHashes: new Set(),
      feedEvents: [],
    };
  }
  return g.__mioApiMockStore;
}

function mockOrderStatus(order: Order): Order["status"] {
  const s = store();
  if (order.status === "QUEUED" || order.status === "PRODUCT_UNAVAILABLE") return order.status;
  if (!isMockWdk()) return order.status;
  if (order.id !== s.lastClaim.id) return order.status;
  const elapsed = Date.now() - s.claimedAtMs;
  if (elapsed >= 2500) return "TOKENIZED";
  if (elapsed >= 1000) return "PAID";
  return "PENDING_PAYMENT";
}

export function mockClaim(body: ClaimRequest): { status: number; body: Order | { error: string } } {
  const s = store();
  if (body.productId === "PRENDA-UNAVAILABLE") {
    return { status: 409, body: { error: "PRODUCT_NOT_AVAILABLE" } };
  }

  if (s.activeProduct.status === "RESERVED" || s.activeProduct.status === "SOLD") {
    return { status: 409, body: { error: "PRODUCT_NOT_AVAILABLE" } };
  }

  const existing = [...s.ordersById.values()].find(
    (o) =>
      o.productId === body.productId &&
      o.buyerId === body.buyerId &&
      (o.status === "PENDING_PAYMENT" || o.status === "QUEUED"),
  );
  if (existing) return { status: 200, body: existing };

  const paying = [...s.ordersById.values()].find((o) => o.status === "PENDING_PAYMENT");
  if (paying) {
    const queuedCount = [...s.ordersById.values()].filter((o) => o.status === "QUEUED").length;
    const queued: Order = {
      id: `ORDER-${10045 + s.ordersById.size}`,
      productId: body.productId,
      buyerId: body.buyerId,
      buyerWallet: null,
      priceAtClaim: 15,
      status: "QUEUED",
      liveSessionId: body.liveSessionId,
      expiresAt: null,
      queuePosition: queuedCount + 1,
    };
    s.ordersById.set(queued.id, queued);
    s.feedEvents.push({
      id: `evt_${s.feedEvents.length + 1}`,
      timestamp: toIso(new Date()),
      type: "QUEUE_JOINED",
      orderId: queued.id,
      productId: body.productId,
      message: `${body.buyerId} se unió a la cola (posición ${queued.queuePosition})`,
    });
    return { status: 200, body: queued };
  }

  s.claimedAtMs = Date.now();
  s.lastClaim = {
    id: `ORDER-${10045 + s.ordersById.size}`,
    productId: body.productId,
    buyerId: body.buyerId,
    buyerWallet: null,
    priceAtClaim: 15,
    status: "PENDING_PAYMENT",
    liveSessionId: body.liveSessionId,
    expiresAt: toIso(new Date(s.claimedAtMs + RESERVATION_TIMEOUT_MS)),
    queuePosition: null,
  };
  s.ordersById.set(s.lastClaim.id, s.lastClaim);
  s.activeProduct = { ...s.activeProduct, status: "PENDING_PAYMENT" };
  s.feedEvents.push({
    id: `evt_${s.feedEvents.length + 1}`,
    timestamp: toIso(new Date()),
    type: "CLAIM_CREATED",
    orderId: s.lastClaim.id,
    productId: body.productId,
    message: `${body.buyerId} reclamó ${body.productId}`,
  });
  return { status: 200, body: s.lastClaim };
}

export function mockActiveProduct(): Product {
  return store().activeProduct;
}

export function mockGetOrder(id: string): Order {
  const s = store();
  const stored = s.ordersById.get(id);
  if (!stored) {
    throw Object.assign(new Error("ORDER_NOT_FOUND"), { status: 404 });
  }
  const status = mockOrderStatus(stored);
  if (status === "TOKENIZED" || status === "PAID") {
    s.activeProduct = { ...s.activeProduct, status: "RESERVED" };
    for (const [oid, o] of s.ordersById) {
      if (o.status === "QUEUED") {
        s.ordersById.set(oid, {
          ...o,
          status: "PRODUCT_UNAVAILABLE",
          queuePosition: null,
        });
        s.feedEvents.push({
          id: `evt_${s.feedEvents.length + 1}`,
          timestamp: toIso(new Date()),
          type: "ORDER_EXPIRED",
          orderId: oid,
          productId: o.productId,
          message: `Producto reservado — ${o.buyerId} queda PRODUCT_UNAVAILABLE`,
        });
      }
    }
  }
  const updated = { ...stored, status };
  s.ordersById.set(id, updated);
  if (id === s.lastClaim.id) s.lastClaim = updated;
  return {
    ...updated,
    buyerWallet:
      status === "PENDING_PAYMENT" || status === "QUEUED"
        ? null
        : updated.buyerWallet ?? "0xBUYER",
  };
}

export function mockFeed(since: string | null): {
  events: FeedEvt[];
  next_cursor: string;
} {
  const s = store();
  const events = s.feedEvents.filter((e) => !since || since < e.timestamp);
  return {
    events,
    next_cursor: events.at(-1)?.timestamp ?? since ?? toIso(new Date()),
  };
}

export function mockSetActiveProduct(productId: string): Product {
  const s = store();
  s.activeProduct = { ...MOCK_PRODUCT, id: productId, status: "ACTIVE_IN_LIVE" };
  s.ordersById.clear();
  s.feedEvents = [];
  return s.activeProduct;
}

export function mockPostQvac(
  liveId: string,
  body: {
    mode: QvacSuggestionPayload["mode"];
    candidate_products: QvacSuggestionPayload["candidate_products"];
  },
): QvacSuggestionPayload {
  void liveId;
  const s = store();
  s.lastQvac = {
    timestamp: toIso(new Date()),
    mode: body.mode,
    candidate_products: body.candidate_products,
  };
  return s.lastQvac;
}

export function mockGetQvac(): QvacSuggestionPayload | null {
  return store().lastQvac;
}

export function mockPaymentInstructions(orderId: string): PaymentInstructions {
  const s = store();
  const order = s.ordersById.get(orderId) ?? s.lastClaim;
  return {
    wallet_address: "0xABC123def4567890000000000000000000000789",
    amount: order.priceAtClaim,
    token: "USDT",
    network: "sepolia",
  };
}

export function mockPendingOrders(): { orders: PendingPaymentOrder[] } {
  const s = store();
  const paying = [...s.ordersById.values()].find(
    (o) => mockOrderStatus(o) === "PENDING_PAYMENT",
  );
  if (!paying?.expiresAt) return { orders: [] };
  const instructions = mockPaymentInstructions(paying.id);
  return {
    orders: [
      {
        order_id: paying.id,
        expected_amount: paying.priceAtClaim,
        seller_wallet: instructions.wallet_address,
        expires_at: paying.expiresAt,
      },
    ],
  };
}

export function mockPaymentWebhook(body: PaymentValidatedEvent | PaymentRejectedEvent): {
  already_processed: boolean;
  result: string;
} {
  const s = store();
  if ("reason" in body) {
    const order = s.ordersById.get(body.order_id);
    if (order) {
      const updated = { ...order, status: "CANCELLED" as const };
      s.ordersById.set(body.order_id, updated);
      if (s.lastClaim.id === body.order_id) s.lastClaim = updated;
    }
    return { already_processed: false, result: "payment_rejected" };
  }

  if (s.processedTxHashes.has(body.tx_hash)) {
    return { already_processed: true, result: "already_processed" };
  }
  s.processedTxHashes.add(body.tx_hash);

  const current = s.ordersById.get(body.order_id) ?? s.lastClaim;
  if (current.status === "PAID" || current.status === "TOKENIZED") {
    const late = {
      ...current,
      id: body.order_id,
      productId: body.product_id,
      buyerWallet: body.wallet.buyer_wallet,
      status: "PAYMENT_RECEIVED_TOO_LATE" as const,
    };
    s.ordersById.set(body.order_id, late);
    return { already_processed: false, result: "payment_received_too_late" };
  }

  const paid = {
    ...current,
    id: body.order_id,
    productId: body.product_id,
    buyerWallet: body.wallet.buyer_wallet,
    status: "PAID" as const,
  };
  s.ordersById.set(body.order_id, paid);
  s.lastClaim = paid;
  s.activeProduct = { ...s.activeProduct, status: "RESERVED" };
  return { already_processed: false, result: "payment_validated" };
}
