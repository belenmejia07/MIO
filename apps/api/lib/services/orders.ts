import { PRODUCT_LOCK_STATUSES, RESERVATION_TIMEOUT_MS } from "@/lib/constants";
import { isMockWdk, paymentNetwork, paymentToken, sellerWalletAddress } from "@/lib/flags";
import { getPrisma } from "@/lib/prisma";
import { retryOnPrismaAdapterError } from "@/lib/retry";
import { toIso, toNumber } from "@/lib/serialize";
import { logTransition } from "@/lib/state-log";
import type { ClaimRequest, Order, PaymentInstructions, PendingPaymentOrder, Product, ProductStatus } from "@/lib/types";
import { confirmValidatedPayment, expireOverdueOrdersForProduct, expireOverduePendingOrders, tokenizeOrder } from "@/lib/services/payments";

type ProductRow = {
  id: string;
  type: string;
  brand: string | null;
  color: string | null;
  size: string | null;
  price: { toString(): string } | number;
  status: string;
  photoUrl: string | null;
};

type OrderRow = {
  id: string;
  productId: string;
  buyerId: string;
  buyerWallet: string | null;
  priceAtClaim: { toString(): string } | number;
  status: string;
  liveSessionId: string;
  expiresAt: Date | null;
  queuePosition?: number | null;
};

export function serializeProduct(row: ProductRow): Product {
  return {
    id: row.id,
    type: row.type,
    brand: row.brand ?? "",
    color: row.color ?? "",
    size: row.size ?? "",
    price: toNumber(row.price),
    status: row.status as ProductStatus,
    photo_url: row.photoUrl ?? "",
  };
}

export function serializeOrder(row: OrderRow): Order {
  const status = row.status as Order["status"];
  const queued = status === "QUEUED";
  const expiresRaw = row.expiresAt;
  const farFuture =
    expiresRaw != null && expiresRaw.getUTCFullYear() >= 2099;

  return {
    id: row.id,
    productId: row.productId,
    buyerId: row.buyerId,
    buyerWallet: row.buyerWallet,
    priceAtClaim: toNumber(row.priceAtClaim),
    status,
    liveSessionId: row.liveSessionId,
    expiresAt: queued || !expiresRaw || farFuture ? null : toIso(expiresRaw),
    queuePosition: queued ? (row.queuePosition ?? null) : null,
  };
}

export async function claimProduct(body: ClaimRequest): Promise<{ status: number; body: Order | { error: string } }> {
  await expireOverdueOrdersForProduct(body.productId);

  try {
    const order = await retryOnPrismaAdapterError(() =>
      getPrisma().$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: body.productId } });
      if (!product) {
        throw new Error("PRODUCT_NOT_AVAILABLE");
      }

      const sold = PRODUCT_LOCK_STATUSES.includes(product.status as (typeof PRODUCT_LOCK_STATUSES)[number]);
      if (sold) {
        throw new Error("PRODUCT_NOT_AVAILABLE");
      }

      const existing = await tx.order.findFirst({
        where: {
          productId: body.productId,
          buyerId: body.buyerId,
          status: { in: ["PENDING_PAYMENT", "QUEUED"] },
        },
      });
      if (existing) {
        return existing;
      }

      const tookWindow = await tx.product.updateMany({
        where: {
          id: body.productId,
          status: { in: ["AVAILABLE", "ACTIVE_IN_LIVE"] },
        },
        data: { status: "PENDING_PAYMENT" },
      });

      if (tookWindow.count === 1) {
        logTransition("PRODUCT", body.productId, product.status, "PENDING_PAYMENT");
        const created = await tx.order.create({
          data: {
            productId: body.productId,
            buyerId: body.buyerId,
            buyerWallet: null,
            priceAtClaim: product.price,
            status: "PENDING_PAYMENT",
            liveSessionId: body.liveSessionId,
            expiresAt: new Date(Date.now() + RESERVATION_TIMEOUT_MS),
          },
        });
        logTransition("ORDER", created.id, "CREATED", "PENDING_PAYMENT");
        await tx.feedEvent.create({
          data: {
            type: "CLAIM_CREATED",
            orderId: created.id,
            productId: body.productId,
            message: `${body.buyerId} reclamó ${body.productId}`,
          },
        });
        await tx.feedEvent.create({
          data: {
            type: "ORDER_CREATED",
            orderId: created.id,
            productId: body.productId,
            message: `Orden ${created.id} creada`,
          },
        });
        return created;
      }

      const fresh = await tx.product.findUnique({ where: { id: body.productId } });
      if (!fresh || PRODUCT_LOCK_STATUSES.includes(fresh.status as (typeof PRODUCT_LOCK_STATUSES)[number])) {
        throw new Error("PRODUCT_NOT_AVAILABLE");
      }

      const queuedCount = await tx.order.count({
        where: { productId: body.productId, status: "QUEUED" },
      });
      const created = await tx.order.create({
        data: {
          productId: body.productId,
          buyerId: body.buyerId,
          buyerWallet: null,
          priceAtClaim: product.price,
          status: "QUEUED",
          liveSessionId: body.liveSessionId,
          expiresAt: new Date("2099-01-01T00:00:00.000Z"),
          queuePosition: queuedCount + 1,
        },
      });
      logTransition("ORDER", created.id, "CREATED", "QUEUED");
      await tx.feedEvent.create({
        data: {
          type: "QUEUE_JOINED",
          orderId: created.id,
          productId: body.productId,
          message: `${body.buyerId} se unió a la cola de ${body.productId} (posición ${queuedCount + 2})`,
        },
      });
        return created;
      }),
    );

    if (isMockWdk()) {
      const orderId = order.id;
      const mockEvent = {
        order_id: orderId,
        product_id: body.productId,
        amount: toNumber(order.priceAtClaim),
        tx_hash: `mock-tx-${orderId}`,
        token_id: `mock-token-${orderId}`,
        timestamp: toIso(new Date()),
        wallet: {
          buyer_wallet: "0xMOCKBUYER",
          seller_wallet: sellerWalletAddress(),
        },
      };
      setTimeout(() => {
        void confirmValidatedPayment(mockEvent, { tokenize: false });
      }, 800);
      setTimeout(() => {
        void tokenizeOrder(orderId, mockEvent.token_id);
      }, 2000);
    }

    return { status: 200, body: serializeOrder(order) };
  } catch (error) {
    if (error instanceof Error && error.message === "PRODUCT_NOT_AVAILABLE") {
      return { status: 409, body: { error: "PRODUCT_NOT_AVAILABLE" } };
    }
    throw error;
  }
}

export async function getActiveProduct(liveSessionId: string): Promise<Product | null> {
  await expireOverduePendingOrders();
  const prisma = getPrisma();

  if (liveSessionId) {
    const claimed = await prisma.order.findFirst({
      where: {
        liveSessionId,
        status: "PENDING_PAYMENT",
      },
      include: { product: true },
      orderBy: { expiresAt: "desc" },
    });
    if (claimed?.product) {
      return serializeProduct(claimed.product);
    }
  }

  const product = await prisma.product.findFirst({
    where: { status: "ACTIVE_IN_LIVE" },
    orderBy: { id: "asc" },
  });
  return product ? serializeProduct(product) : null;
}

export async function getOrder(id: string): Promise<Order | null> {
  const prisma = getPrisma();
  const existing = await prisma.order.findUnique({ where: { id } });
  if (!existing) return null;
  await expireOverdueOrdersForProduct(existing.productId);
  const order = await prisma.order.findUnique({ where: { id } });
  return order ? serializeOrder(order) : null;
}

export async function getPaymentInstructions(id: string): Promise<PaymentInstructions | null> {
  const prisma = getPrisma();
  const existing = await prisma.order.findUnique({ where: { id } });
  if (!existing) return null;
  await expireOverdueOrdersForProduct(existing.productId);
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return null;
  return {
    wallet_address: sellerWalletAddress(),
    amount: toNumber(order.priceAtClaim),
    token: paymentToken(),
    network: paymentNetwork(),
  };
}

export async function getPendingOrders(): Promise<{ orders: PendingPaymentOrder[] }> {
  const prisma = getPrisma();
  await expireOverduePendingOrders();

  const rows = await prisma.order.findMany({
    where: {
      status: "PENDING_PAYMENT",
      payment: null,
    },
    orderBy: { expiresAt: "asc" },
  });

  const seller_wallet = sellerWalletAddress();
  return {
    orders: rows.map((row) => ({
      order_id: row.id,
      expected_amount: toNumber(row.priceAtClaim),
      seller_wallet,
      expires_at: toIso(row.expiresAt),
    })),
  };
}

export async function setActiveProduct(productId: string): Promise<{ status: number; body: Product | { error: string } }> {
  const prisma = getPrisma();
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product || product.status !== "AVAILABLE") {
    return { status: 409, body: { error: "PRODUCT_NOT_AVAILABLE" } };
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.product.updateMany({
      where: { status: "ACTIVE_IN_LIVE" },
      data: { status: "AVAILABLE" },
    });
    return tx.product.update({
      where: { id: productId },
      data: { status: "ACTIVE_IN_LIVE" },
    });
  });

  return { status: 200, body: serializeProduct(updated) };
}
