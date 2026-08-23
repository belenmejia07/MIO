import { RESERVATION_TIMEOUT_MS } from "@/lib/constants";
import { isMockWdk, paymentNetwork, paymentToken, sellerWalletAddress } from "@/lib/flags";
import { getPrisma } from "@/lib/prisma";
import { toIso, toNumber } from "@/lib/serialize";
import type { ClaimRequest, Order, PaymentInstructions, Product, ProductStatus } from "@/lib/types";
import { confirmValidatedPayment, expireOrderIfNeeded, tokenizeOrder } from "@/lib/services/payments";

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
  expiresAt: Date;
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
  return {
    id: row.id,
    productId: row.productId,
    buyerId: row.buyerId,
    buyerWallet: row.buyerWallet,
    priceAtClaim: toNumber(row.priceAtClaim),
    status: row.status as Order["status"],
    liveSessionId: row.liveSessionId,
    expiresAt: toIso(row.expiresAt),
  };
}

export async function claimProduct(body: ClaimRequest): Promise<{ status: number; body: Order | { error: string } }> {
  const prisma = getPrisma();

  try {
    const order = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: body.productId } });
      if (!product || product.status !== "ACTIVE_IN_LIVE") {
        throw new Error("PRODUCT_NOT_AVAILABLE");
      }

      const locked = await tx.product.updateMany({
        where: { id: body.productId, status: "ACTIVE_IN_LIVE" },
        data: { status: "PENDING_PAYMENT" },
      });
      if (locked.count !== 1) {
        throw new Error("PRODUCT_NOT_AVAILABLE");
      }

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
    });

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

export async function getActiveProduct(_liveSessionId: string): Promise<Product | null> {
  const prisma = getPrisma();
  const product = await prisma.product.findFirst({
    where: { status: "ACTIVE_IN_LIVE" },
  });
  return product ? serializeProduct(product) : null;
}

export async function getOrder(id: string): Promise<Order | null> {
  const prisma = getPrisma();
  await expireOrderIfNeeded(id);
  const order = await prisma.order.findUnique({ where: { id } });
  return order ? serializeOrder(order) : null;
}

export async function getPaymentInstructions(id: string): Promise<PaymentInstructions | null> {
  const prisma = getPrisma();
  await expireOrderIfNeeded(id);
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return null;
  return {
    wallet_address: sellerWalletAddress(),
    amount: toNumber(order.priceAtClaim),
    token: paymentToken(),
    network: paymentNetwork(),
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
