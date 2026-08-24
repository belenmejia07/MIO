import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import { logTransition } from "@/lib/state-log";
import { expireOrderIfNeeded } from "@/lib/services/payments";

const SHIPPABLE_ORDER_STATUSES = ["TOKENIZED", "READY_TO_SHIP"] as const;

export type ShipOrderResult =
  | {
      status: 200;
      body: {
        order_id: string;
        status: "SHIPPED";
        shipping_address: string;
        tracking_code: string;
      };
    }
  | { status: 400; body: { error: string } }
  | { status: 404; body: { error: string } }
  | { status: 409; body: { error: string } };

function trackingCode(): string {
  return `MIO-${randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

export async function shipOrder(orderId: string, shippingAddress: string): Promise<ShipOrderResult> {
  const address = shippingAddress.trim();
  if (!address) {
    return { status: 400, body: { error: "SHIPPING_ADDRESS_REQUIRED" } };
  }

  await expireOrderIfNeeded(orderId);
  const prisma = getPrisma();
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) {
    return { status: 404, body: { error: "NOT_FOUND" } };
  }

  if (order.status === "SHIPPED" && order.trackingCode) {
    return {
      status: 200,
      body: {
        order_id: order.id,
        status: "SHIPPED",
        shipping_address: order.shippingAddress ?? address,
        tracking_code: order.trackingCode,
      },
    };
  }

  if (!SHIPPABLE_ORDER_STATUSES.includes(order.status as (typeof SHIPPABLE_ORDER_STATUSES)[number])) {
    return { status: 409, body: { error: "ORDER_NOT_SHIPPABLE" } };
  }

  const code = trackingCode();
  const updated = await prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({ where: { id: orderId } });
    if (!current) return null;
    if (!SHIPPABLE_ORDER_STATUSES.includes(current.status as (typeof SHIPPABLE_ORDER_STATUSES)[number])) {
      return current;
    }

    const shipped = await tx.order.update({
      where: { id: orderId },
      data: {
        status: "SHIPPED",
        shippingAddress: address,
        trackingCode: code,
      },
    });
    logTransition("ORDER", orderId, current.status, "SHIPPED");

    const product = await tx.product.updateMany({
      where: { id: current.productId, status: { in: ["RESERVED", "SOLD"] } },
      data: { status: "SHIPPED" },
    });
    if (product.count === 1) {
      logTransition("PRODUCT", current.productId, "RESERVED", "SHIPPED");
    }

    return shipped;
  });

  if (!updated) {
    return { status: 404, body: { error: "NOT_FOUND" } };
  }
  if (updated.status !== "SHIPPED" || !updated.trackingCode) {
    return { status: 409, body: { error: "ORDER_NOT_SHIPPABLE" } };
  }

  return {
    status: 200,
    body: {
      order_id: updated.id,
      status: "SHIPPED",
      shipping_address: updated.shippingAddress ?? address,
      tracking_code: updated.trackingCode,
    },
  };
}
