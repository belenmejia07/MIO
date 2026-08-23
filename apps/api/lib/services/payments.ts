import { ORDER_WINNING_STATUSES, PRODUCT_LOCK_STATUSES } from "@/lib/constants";
import { getPrisma } from "@/lib/prisma";
import { paymentNetwork, paymentToken } from "@/lib/flags";
import { toNumber } from "@/lib/serialize";
import type { PaymentRejectedEvent, PaymentValidatedEvent } from "@/lib/types";

function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "P2002"
  );
}

async function releaseProduct(tx: {
  product: {
    updateMany: (args: { where: { id: string; status: string }; data: { status: string } }) => Promise<unknown>;
  };
}, productId: string, fromStatus: string, viaStatus: string): Promise<void> {
  await tx.product.updateMany({
    where: { id: productId, status: fromStatus },
    data: { status: viaStatus },
  });
  await tx.product.updateMany({
    where: { id: productId, status: viaStatus },
    data: { status: "AVAILABLE" },
  });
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
      data: { status: "EXPIRED" },
    });

    await releaseProduct(tx, current.productId, "PENDING_PAYMENT", "EXPIRED");

    await tx.feedEvent.create({
      data: {
        type: "ORDER_EXPIRED",
        orderId: current.id,
        productId: current.productId,
        message: `Orden ${current.id} expiró`,
      },
    });
  });
}

export async function tokenizeOrder(orderId: string, tokenTxHash: string): Promise<void> {
  const prisma = getPrisma();
  await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) return;
    if (order.status !== "PAID" && order.status !== "TOKENIZING") return;

    await tx.order.update({
      where: { id: orderId },
      data: { status: "TOKENIZED" },
    });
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
): Promise<{ already_processed: boolean; result: string; order_status?: string }> {
  const tokenize = options.tokenize ?? true;
  const prisma = getPrisma();
  await expireOrderIfNeeded(event.order_id);

  const existing = await prisma.payment.findUnique({ where: { txHash: event.tx_hash } });
  if (existing) {
    return { already_processed: true, result: "already_processed" };
  }

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const duplicate = await tx.payment.findUnique({ where: { txHash: event.tx_hash } });
        if (duplicate) {
          return { already_processed: true, result: "already_processed" };
        }

        const order = await tx.order.findUnique({ where: { id: event.order_id } });
        if (!order) {
          throw new Error("ORDER_NOT_FOUND");
        }

        const product = await tx.product.findUnique({ where: { id: order.productId } });
        if (!product) {
          throw new Error("PRODUCT_NOT_FOUND");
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
          return { already_processed: true, result: "already_processed", order_status: order.status };
        }

        const productAssigned = PRODUCT_LOCK_STATUSES.includes(
          product.status as (typeof PRODUCT_LOCK_STATUSES)[number],
        );
        const lockHeldByThisOrder =
          product.status === "PENDING_PAYMENT" &&
          (order.status === "PENDING_PAYMENT" ||
            order.status === "PAYMENT_DETECTED" ||
            order.status === "PAYMENT_VALIDATING");
        const tooLate =
          Boolean(winner) ||
          productAssigned ||
          order.status === "EXPIRED" ||
          order.status === "CANCELLED" ||
          order.status === "PAYMENT_RECEIVED_TOO_LATE" ||
          !lockHeldByThisOrder;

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
          return {
            already_processed: false,
            result: "payment_received_too_late",
            order_status: "PAYMENT_RECEIVED_TOO_LATE",
          };
        }

        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "PAID",
            buyerWallet: event.wallet.buyer_wallet,
          },
        });
        await tx.product.update({
          where: { id: product.id },
          data: { status: "RESERVED" },
        });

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

        return { already_processed: false, result: "payment_validated", order_status: "PAID" };
      },
      { isolationLevel: "Serializable" },
    );

    if (tokenize && result.result === "payment_validated") {
      await tokenizeOrder(event.order_id, event.token_id);
      return { ...result, order_status: "TOKENIZED" };
    }

    return result;
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return { already_processed: true, result: "already_processed" };
    }
    throw error;
  }
}

export async function rejectPayment(
  event: PaymentRejectedEvent,
): Promise<{ already_processed: boolean; result: string }> {
  const prisma = getPrisma();
  await expireOrderIfNeeded(event.order_id);

  const order = await prisma.order.findUnique({ where: { id: event.order_id } });
  if (!order) {
    throw new Error("ORDER_NOT_FOUND");
  }

  if (order.status !== "PENDING_PAYMENT" && order.status !== "PAYMENT_DETECTED" && order.status !== "PAYMENT_VALIDATING") {
    return { already_processed: true, result: "already_processed" };
  }

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "CANCELLED" },
    });
    await releaseProduct(tx, order.productId, "PENDING_PAYMENT", "PAYMENT_FAILED");
  });

  return { already_processed: false, result: event.reason };
}

export function isRejectedEvent(body: PaymentValidatedEvent | PaymentRejectedEvent): body is PaymentRejectedEvent {
  return "reason" in body && !("wallet" in body);
}
