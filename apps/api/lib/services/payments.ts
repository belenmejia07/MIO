import { ORDER_WINNING_STATUSES, PRODUCT_LOCK_STATUSES, RESERVATION_TIMEOUT_MS } from "@/lib/constants";
import { getPrisma } from "@/lib/prisma";
import { paymentNetwork, paymentToken } from "@/lib/flags";
import { retryOnPrismaAdapterError } from "@/lib/retry";
import { logTransition } from "@/lib/state-log";
import type {
  PaymentRejectedEvent,
  PaymentValidatedEvent,
  PaymentWebhookResponse,
} from "@/lib/types";

function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "P2002"
  );
}

function productHeldForPendingOrder(productStatus: string, orderStatus: string): boolean {
  return (
    productStatus === "PENDING_PAYMENT" &&
    (orderStatus === "PENDING_PAYMENT" ||
      orderStatus === "PAYMENT_DETECTED" ||
      orderStatus === "PAYMENT_VALIDATING")
  );
}

async function alreadyProcessedForTx(txHash: string): Promise<PaymentWebhookResponse> {
  const prisma = getPrisma();
  const payment = await prisma.payment.findUnique({
    where: { txHash },
    include: { order: true },
  });
  const result = payment?.order.status ?? "already_processed";
  console.log(`[PAYMENT ${txHash}] already_processed result=${result}`);
  return { already_processed: true, result };
}

export async function expireOrderIfNeeded(orderId: string): Promise<void> {
  const prisma = getPrisma();
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return;
  if (order.status !== "PENDING_PAYMENT") return;
  if (order.expiresAt.getTime() > Date.now()) return;

  await prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({ where: { id: orderId } });
    if (!current || current.status !== "PENDING_PAYMENT") return;
    if (current.expiresAt.getTime() > Date.now()) return;

    await tx.order.update({
      where: { id: orderId },
      data: { status: "EXPIRED", queuePosition: null },
    });
    logTransition("ORDER", current.id, current.status, "EXPIRED");

    await tx.feedEvent.create({
      data: {
        type: "ORDER_EXPIRED",
        orderId: current.id,
        productId: current.productId,
        message: `Orden ${current.id} expiró`,
      },
    });

    await promoteNextQueued(tx, current.productId);
  });
}

async function promoteNextQueued(
  tx: {
    order: {
      findFirst: (args: unknown) => Promise<{ id: string; status: string; buyerId: string } | null>;
      update: (args: unknown) => Promise<unknown>;
    };
    product: {
      updateMany: (args: unknown) => Promise<{ count: number }>;
    };
    feedEvent: { create: (args: unknown) => Promise<unknown> };
  },
  productId: string,
): Promise<void> {
  const next = await tx.order.findFirst({
    where: { productId, status: "QUEUED" },
    orderBy: [{ queuePosition: "asc" }, { id: "asc" }],
  });

  if (next) {
    await tx.order.update({
      where: { id: next.id },
      data: {
        status: "PENDING_PAYMENT",
        queuePosition: null,
        expiresAt: new Date(Date.now() + RESERVATION_TIMEOUT_MS),
      },
    });
    logTransition("ORDER", next.id, "QUEUED", "PENDING_PAYMENT");
    await tx.product.updateMany({
      where: { id: productId },
      data: { status: "PENDING_PAYMENT" },
    });
    await tx.feedEvent.create({
      data: {
        type: "QUEUE_ADVANCED",
        orderId: next.id,
        productId,
        message: `${next.buyerId} pasó a tener su turno para pagar ${productId}`,
      },
    });
    return;
  }

  const released = await tx.product.updateMany({
    where: { id: productId, status: "PENDING_PAYMENT" },
    data: { status: "AVAILABLE" },
  });
  if (released.count === 1) {
    logTransition("PRODUCT", productId, "PENDING_PAYMENT", "AVAILABLE");
  }
}

async function closeQueuedOrders(
  tx: {
    order: {
      findMany: (args: unknown) => Promise<Array<{ id: string }>>;
      updateMany: (args: unknown) => Promise<{ count: number }>;
    };
  },
  productId: string,
): Promise<void> {
  const queued = await tx.order.findMany({
    where: { productId, status: "QUEUED" },
    select: { id: true },
  });
  if (queued.length === 0) return;
  await tx.order.updateMany({
    where: { productId, status: "QUEUED" },
    data: { status: "PRODUCT_UNAVAILABLE", queuePosition: null },
  });
  for (const row of queued) {
    logTransition("ORDER", row.id, "QUEUED", "PRODUCT_UNAVAILABLE");
  }
}

export async function expireOverduePendingOrders(): Promise<void> {
  const prisma = getPrisma();
  const overdue = await prisma.order.findMany({
    where: { status: "PENDING_PAYMENT", expiresAt: { lte: new Date() } },
    select: { id: true },
  });
  for (const order of overdue) {
    await expireOrderIfNeeded(order.id);
  }
}

export async function expireOverdueOrdersForProduct(productId: string): Promise<void> {
  const prisma = getPrisma();
  const overdue = await retryOnPrismaAdapterError(() =>
    prisma.order.findMany({
      where: {
        productId,
        status: "PENDING_PAYMENT",
        expiresAt: { lte: new Date() },
      },
      select: { id: true },
    }),
  );
  for (const order of overdue) {
    await expireOrderIfNeeded(order.id);
  }
}

export async function tokenizeOrder(orderId: string, tokenTxHash: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return;
    if (order.status !== "PAID" && order.status !== "TOKENIZING") return;

    if (order.status === "PAID") {
      await tx.order.update({
        where: { id: orderId },
        data: { status: "TOKENIZING" },
      });
      logTransition("ORDER", orderId, "PAID", "TOKENIZING");
    }

    await tx.order.update({
      where: { id: orderId },
      data: { status: "TOKENIZED" },
    });
    logTransition("ORDER", orderId, "TOKENIZING", "TOKENIZED");

    await tx.token.upsert({
      where: { orderId },
      create: { orderId, txHash: tokenTxHash },
      update: {},
    });
    await tx.feedEvent.create({
      data: {
        type: "TOKEN_GENERATED",
        orderId,
        productId: order.productId,
        message: `Token generado para ${orderId}`,
      },
    });
  });
}

export async function confirmValidatedPayment(
  event: PaymentValidatedEvent,
  options: { tokenize?: boolean } = {},
): Promise<PaymentWebhookResponse> {
  const tokenize = options.tokenize ?? true;
  const prisma = getPrisma();
  await expireOrderIfNeeded(event.order_id);

  const existing = await prisma.payment.findUnique({ where: { txHash: event.tx_hash } });
  if (existing) {
    return alreadyProcessedForTx(event.tx_hash);
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        const duplicate = await tx.payment.findUnique({
          where: { txHash: event.tx_hash },
          include: { order: true },
        });
        if (duplicate) {
          return { kind: "duplicate" as const, result: duplicate.order.status };
        }

        const order = await tx.order.findUnique({ where: { id: event.order_id } });
        if (!order) {
          console.log(`[ORDER ${event.order_id}] payment_validated ignored — order not found`);
          return { kind: "missing" as const };
        }

        const product = await tx.product.findUnique({ where: { id: order.productId } });
        if (!product) {
          console.log(`[PRODUCT ${order.productId}] payment_validated ignored — product not found`);
          return { kind: "missing" as const };
        }

        const winner = await tx.order.findFirst({
          where: {
            productId: order.productId,
            id: { not: order.id },
            status: { in: [...ORDER_WINNING_STATUSES] },
          },
        });

        const thisOrderAlreadyWon = ORDER_WINNING_STATUSES.includes(
          order.status as (typeof ORDER_WINNING_STATUSES)[number],
        );
        if (thisOrderAlreadyWon) {
          return { kind: "duplicate" as const, result: order.status };
        }

        const productAssigned = PRODUCT_LOCK_STATUSES.includes(
          product.status as (typeof PRODUCT_LOCK_STATUSES)[number],
        );
        const tooLate =
          Boolean(winner) ||
          productAssigned ||
          order.status === "EXPIRED" ||
          order.status === "CANCELLED" ||
          order.status === "PAYMENT_RECEIVED_TOO_LATE" ||
          !productHeldForPendingOrder(product.status, order.status);

        await tx.payment.create({
          data: {
            orderId: order.id,
            amount: event.amount,
            txHash: event.tx_hash,
            token: paymentToken(),
            network: paymentNetwork(),
            confirmed: !tooLate,
            timestamp: new Date(event.timestamp),
          },
        });

        if (tooLate) {
          await tx.order.update({
            where: { id: order.id },
            data: {
              status: "PAYMENT_RECEIVED_TOO_LATE",
              buyerWallet: event.wallet.buyer_wallet,
            },
          });
          logTransition("ORDER", order.id, order.status, "PAYMENT_RECEIVED_TOO_LATE");
          return { kind: "received" as const };
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "PAID",
            buyerWallet: event.wallet.buyer_wallet,
          },
        });
        logTransition("ORDER", order.id, order.status, "PAID");

        await tx.product.update({
          where: { id: product.id },
          data: { status: "RESERVED" },
        });
        logTransition("PRODUCT", product.id, product.status, "RESERVED");

        await tx.feedEvent.createMany({
          data: [
            {
              type: "PAYMENT_DETECTED",
              orderId: order.id,
              productId: product.id,
              message: `Pago detectado para ${order.id}`,
            },
            {
              type: "PAYMENT_VALIDATED",
              orderId: order.id,
              productId: product.id,
              message: `Pago validado para ${order.id}`,
            },
            {
              type: "RESERVATION_CONFIRMED",
              orderId: order.id,
              productId: product.id,
              message: `Reserva confirmada ${product.id}`,
            },
          ],
        });

        if (tokenize) {
          await tx.order.update({
            where: { id: order.id },
            data: { status: "TOKENIZED" },
          });
          logTransition("ORDER", order.id, "PAID", "TOKENIZED");
          await tx.token.upsert({
            where: { orderId: order.id },
            create: { orderId: order.id, txHash: event.tx_hash },
            update: {},
          });
          await tx.feedEvent.create({
            data: {
              type: "TOKEN_GENERATED",
              orderId: order.id,
              productId: product.id,
              message: `Token generado para ${order.id}`,
            },
          });
        }

        await closeQueuedOrders(tx, product.id);

        return { kind: "received" as const };
      },
      { isolationLevel: "Serializable" },
    );

    if (outcome.kind === "duplicate") {
      console.log(`[PAYMENT ${event.tx_hash}] already_processed result=${outcome.result}`);
      return { already_processed: true, result: outcome.result };
    }
    return { received: true };
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return alreadyProcessedForTx(event.tx_hash);
    }
    throw error;
  }
}

export async function rejectPayment(event: PaymentRejectedEvent): Promise<PaymentWebhookResponse> {
  const prisma = getPrisma();
  await expireOrderIfNeeded(event.order_id);

  if (event.tx_hash) {
    const existing = await prisma.payment.findUnique({ where: { txHash: event.tx_hash } });
    if (existing) {
      return alreadyProcessedForTx(event.tx_hash);
    }
  }

  const order = await prisma.order.findUnique({ where: { id: event.order_id } });
  if (!order) {
    console.log(`[ORDER ${event.order_id}] payment_rejected ignored — order not found`);
    return { received: true };
  }

  if (order.status === "CANCELLED") {
    return { already_processed: true, result: "CANCELLED" };
  }

  if (order.status !== "PENDING_PAYMENT" && order.status !== "PAYMENT_DETECTED" && order.status !== "PAYMENT_VALIDATING") {
    console.log(`[ORDER ${order.id}] payment_rejected ignored — status=${order.status}`);
    return { received: true };
  }

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED", queuePosition: null },
    });
    logTransition("ORDER", order.id, order.status, "CANCELLED");
    await promoteNextQueued(tx, order.productId);
  });

  return { received: true };
}

export function isRejectedEvent(body: PaymentValidatedEvent | PaymentRejectedEvent): body is PaymentRejectedEvent {
  return "reason" in body && !("wallet" in body);
}
