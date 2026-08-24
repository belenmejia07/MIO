import { expireOverduePendingOrders } from "@/lib/services/payments";
import { getPrisma } from "@/lib/prisma";
import { toIso } from "@/lib/serialize";
import type { FeedEvent, QvacMode, QvacSuggestionPayload } from "@/lib/types";
import { Prisma } from "../../generated/prisma/client";

export async function getLiveFeed(
  liveSessionId: string,
  since: string | null,
): Promise<{ events: FeedEvent[]; next_cursor: string }> {
  await expireOverduePendingOrders();
  const prisma = getPrisma();
  const orders = await prisma.order.findMany({
    where: { liveSessionId },
    select: { id: true },
  });
  const orderIds = orders.map((order) => order.id);

  const sinceDate = since ? new Date(since) : null;
  const sinceValid = sinceDate && !Number.isNaN(sinceDate.getTime());

  const rows = orderIds.length
    ? await prisma.feedEvent.findMany({
        where: {
          orderId: { in: orderIds },
          ...(sinceValid ? { timestamp: { gt: sinceDate } } : {}),
        },
        orderBy: { timestamp: "asc" },
      })
    : [];

  const events: FeedEvent[] = rows.map((row) => ({
    id: row.id,
    timestamp: toIso(row.timestamp),
    type: row.type as FeedEvent["type"],
    orderId: row.orderId,
    productId: row.productId,
    message: row.message,
  }));

  return {
    events,
    next_cursor: events.at(-1)?.timestamp ?? since ?? toIso(new Date()),
  };
}

export async function saveQvacSuggestion(
  liveSessionId: string,
  input: { mode: QvacMode; candidate_products: QvacSuggestionPayload["candidate_products"] },
): Promise<QvacSuggestionPayload> {
  const prisma = getPrisma();
  const timestamp = new Date();
  const candidates = input.candidate_products as unknown as Prisma.InputJsonValue;
  const row = await prisma.qvacSuggestion.upsert({
    where: { liveSessionId },
    create: {
      liveSessionId,
      mode: input.mode,
      candidateProducts: candidates,
      timestamp,
    },
    update: {
      mode: input.mode,
      candidateProducts: candidates,
      timestamp,
    },
  });

  return {
    timestamp: toIso(row.timestamp),
    mode: row.mode as QvacMode,
    candidate_products: row.candidateProducts as unknown as QvacSuggestionPayload["candidate_products"],
  };
}

export async function getQvacSuggestion(liveSessionId: string): Promise<QvacSuggestionPayload | null> {
  const prisma = getPrisma();
  const row = await prisma.qvacSuggestion.findUnique({ where: { liveSessionId } });
  if (!row) return null;
  return {
    timestamp: toIso(row.timestamp),
    mode: row.mode as QvacMode,
    candidate_products: row.candidateProducts as unknown as QvacSuggestionPayload["candidate_products"],
  };
}
