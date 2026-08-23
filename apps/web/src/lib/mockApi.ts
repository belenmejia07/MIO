import type {
  FeedEvent,
  FeedResponse,
  Order,
  PaymentInstructions,
  Product,
  QvacSuggestionPayload,
} from "./types";

const DEMO_PRODUCT: Product = {
  id: "PRENDA-023",
  type: "camisa",
  brand: "Zara",
  color: "Azul",
  size: "M",
  price: 15,
  status: "ACTIVE_IN_LIVE",
  photo_url: "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=200&h=200&fit=crop",
};

const SELLER_WALLET = "0xABC123def4567890000000000000000000000789";

type Store = {
  product: Product;
  orders: Map<string, Order>;
  feed: FeedEvent[];
  lockedByWinner: boolean;
  qvac: QvacSuggestionPayload | null;
};

function nowIso() {
  return new Date().toISOString();
}

function plusSeconds(sec: number) {
  return new Date(Date.now() + sec * 1000).toISOString();
}

function createStore(): Store {
  return {
    product: { ...DEMO_PRODUCT },
    orders: new Map(),
    feed: [],
    lockedByWinner: false,
    qvac: {
      timestamp: nowIso(),
      mode: "SUGGESTION",
      candidate_products: [{ product_id: "PRENDA-023", match_score: 0.86 }],
    },
  };
}

const g = globalThis as unknown as { __mioMockStore?: Store };
function store() {
  if (!g.__mioMockStore) g.__mioMockStore = createStore();
  return g.__mioMockStore;
}

function pushFeed(type: FeedEvent["type"], order: Order, message: string) {
  const s = store();
  const evt: FeedEvent = {
    id: `evt_${s.feed.length + 1}`,
    timestamp: nowIso(),
    type,
    orderId: order.id,
    productId: order.productId,
    message,
  };
  s.feed.push(evt);
  return evt;
}

function pendingPayer(): Order | undefined {
  return [...store().orders.values()].find((o) => o.status === "PENDING_PAYMENT");
}

function queuedOrders(): Order[] {
  return [...store().orders.values()]
    .filter((o) => o.status === "QUEUED")
    .sort((a, b) => (a.queuePosition ?? 99) - (b.queuePosition ?? 99));
}

function advanceOrderMock(orderId: string) {
  const s = store();
  const steps: {
    status: Order["status"];
    delay: number;
    feed?: { type: FeedEvent["type"]; message: string };
  }[] = [
    { status: "PAYMENT_DETECTED", delay: 2500, feed: { type: "PAYMENT_DETECTED", message: "Pago detectado" } },
    { status: "PAYMENT_VALIDATING", delay: 4500 },
    { status: "PAID", delay: 7000, feed: { type: "PAYMENT_VALIDATED", message: "Pago validado" } },
    {
      status: "TOKENIZING",
      delay: 8500,
      feed: { type: "RESERVATION_CONFIRMED", message: "Reserva confirmada" },
    },
    {
      status: "TOKENIZED",
      delay: 10000,
      feed: { type: "TOKEN_GENERATED", message: "Comprobante generado" },
    },
  ];

  for (const step of steps) {
    setTimeout(() => {
      const current = s.orders.get(orderId);
      if (!current || current.status === "EXPIRED" || current.status === "CANCELLED") return;
      if (current.status === "QUEUED" || current.status === "PRODUCT_UNAVAILABLE") return;
      current.status = step.status;
      if (step.status === "PAID" || step.status === "TOKENIZED") {
        s.product.status = "RESERVED";
        s.lockedByWinner = true;
        for (const q of queuedOrders()) {
          q.status = "PRODUCT_UNAVAILABLE";
          q.queuePosition = null;
          pushFeed("ORDER_EXPIRED", q, `Producto ya no disponible para ${q.buyerId}`);
        }
      }
      if (step.feed) pushFeed(step.feed.type, current, step.feed.message);
    }, step.delay);
  }
}

function promoteNextFromQueue() {
  const s = store();
  const next = queuedOrders()[0];
  if (!next) {
    if (!s.lockedByWinner) s.product.status = "ACTIVE_IN_LIVE";
    return;
  }
  next.status = "PENDING_PAYMENT";
  next.expiresAt = plusSeconds(120);
  next.queuePosition = null;
  s.product.status = "PENDING_PAYMENT";
  pushFeed("QUEUE_ADVANCED", next, `${next.buyerId} avanzó al pago (orden ${next.id})`);
  for (const q of queuedOrders()) {
    if (q.queuePosition != null && q.queuePosition > 1) {
      q.queuePosition -= 1;
      pushFeed("QUEUE_ADVANCED", q, `${q.buyerId} subió a posición ${q.queuePosition}`);
    }
  }
  advanceOrderMock(next.id);
  watchExpiry(next.id);
}

function watchExpiry(orderId: string) {
  const tick = () => {
    const s = store();
    const order = s.orders.get(orderId);
    if (!order?.expiresAt) return;
    if (order.status !== "PENDING_PAYMENT") return;
    if (Date.now() >= new Date(order.expiresAt).getTime()) {
      order.status = "EXPIRED";
      pushFeed("ORDER_EXPIRED", order, "Se agotó el tiempo de pago");
      promoteNextFromQueue();
      return;
    }
    setTimeout(tick, 1000);
  };
  setTimeout(tick, 1000);
}

export const mockApi = {
  async getActiveProduct(_liveSessionId: string): Promise<Product> {
    return { ...store().product };
  },

  async claim(input: {
    productId: string;
    buyerId: string;
    liveSessionId: string;
  }): Promise<Order> {
    const s = store();

    if (input.productId === "PRENDA-UNAVAILABLE") {
      const err = new Error("PRODUCT_NOT_AVAILABLE") as Error & { status: number };
      err.status = 409;
      throw err;
    }

    if (s.lockedByWinner || s.product.status === "RESERVED" || s.product.status === "SOLD") {
      const err = new Error("PRODUCT_NOT_AVAILABLE") as Error & { status: number };
      err.status = 409;
      throw err;
    }

    const existing = [...s.orders.values()].find(
      (o) =>
        o.productId === input.productId &&
        o.buyerId === input.buyerId &&
        (o.status === "PENDING_PAYMENT" || o.status === "QUEUED"),
    );
    if (existing) return { ...existing };

    const payer = pendingPayer();
    if (payer) {
      const queuedCount = queuedOrders().length;
      const queuePosition = queuedCount + 1; // Karen: 1 = primero esperando
      const order: Order = {
        id: `ORDER-${10000 + s.orders.size + 1}`,
        productId: input.productId,
        buyerId: input.buyerId,
        buyerWallet: null,
        priceAtClaim: s.product.price,
        status: "QUEUED",
        liveSessionId: input.liveSessionId,
        expiresAt: null,
        queuePosition,
      };
      s.orders.set(order.id, order);
      pushFeed(
        "QUEUE_JOINED",
        order,
        `${order.buyerId} se unió a la cola de ${order.productId} (posición ${queuePosition})`,
      );
      return { ...order };
    }

    const order: Order = {
      id: `ORDER-${10000 + s.orders.size + 1}`,
      productId: input.productId,
      buyerId: input.buyerId,
      buyerWallet: null,
      priceAtClaim: s.product.price,
      status: "PENDING_PAYMENT",
      liveSessionId: input.liveSessionId,
      expiresAt: plusSeconds(120),
      queuePosition: null,
    };

    s.orders.set(order.id, order);
    s.product.status = "PENDING_PAYMENT";
    pushFeed("CLAIM_CREATED", order, `${order.buyerId} reclamó ${order.productId}`);
    pushFeed("ORDER_CREATED", order, `Orden ${order.id} creada`);

    advanceOrderMock(order.id);
    watchExpiry(order.id);

    return { ...order };
  },

  async getOrder(id: string): Promise<Order> {
    const order = store().orders.get(id);
    if (!order) {
      const err = new Error("ORDER_NOT_FOUND") as Error & { status: number };
      err.status = 404;
      throw err;
    }
    return { ...order };
  },

  async getPaymentInstructions(id: string): Promise<PaymentInstructions> {
    const order = await this.getOrder(id);
    return {
      wallet_address: SELLER_WALLET,
      amount: order.priceAtClaim,
      token: "USDT",
      network: "sepolia",
    };
  },

  async getFeed(liveId: string, since?: string): Promise<FeedResponse> {
    void liveId;
    const s = store();
    const events = since ? s.feed.filter((e) => e.timestamp > since) : [...s.feed];
    const next_cursor = events.length ? events[events.length - 1].timestamp : since ?? nowIso();
    return { events, next_cursor };
  },

  async getQvacSuggestion(_liveId: string): Promise<QvacSuggestionPayload | null> {
    return store().qvac ? { ...store().qvac! } : null;
  },

  async setActiveProduct(productId: string): Promise<Product> {
    const s = store();
    s.product = { ...s.product, id: productId, status: "ACTIVE_IN_LIVE" };
    s.lockedByWinner = false;
    return { ...s.product };
  },
};
