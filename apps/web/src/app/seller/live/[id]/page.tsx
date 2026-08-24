"use client";

import { use, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type { FeedEvent, FeedEventType, Product, ProductStatus, QvacSuggestionPayload } from "@/lib/types";
import { productLine } from "@/lib/types";
import { LiveHeader } from "@/components/live/LiveHeader";
import { LiveVideo } from "@/components/live/LiveVideo";

function statusTone(status: ProductStatus) {
  if (status === "RESERVED" || status === "SOLD") return "text-[var(--color-success)]";
  if (status === "PENDING_PAYMENT") return "text-[var(--color-warning)]";
  if (status === "ACTIVE_IN_LIVE" || status === "AVAILABLE") return "text-[var(--color-info)]";
  return "text-[var(--color-muted)]";
}

function eventLabel(type: FeedEventType) {
  switch (type) {
    case "QUEUE_JOINED":
      return "COLA";
    case "QUEUE_ADVANCED":
      return "AVANCE";
    case "CLAIM_CREATED":
    case "ORDER_CREATED":
      return "CLAIM";
    case "PAYMENT_VALIDATED":
    case "RESERVATION_CONFIRMED":
    case "TOKEN_GENERATED":
      return "RESERVA";
    case "ORDER_EXPIRED":
      return "EXPIRÓ";
    default:
      return "EVENTO";
  }
}

export default function SellerLivePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: liveId } = use(params);
  const [product, setProduct] = useState<Product | null>(null);
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [qvac, setQvac] = useState<QvacSuggestionPayload | null>(null);
  const [confirming, setConfirming] = useState(false);
  const cursorRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const [p, feed, suggestion] = await Promise.all([
          api.getActiveProduct(liveId),
          api.getFeed(liveId, cursorRef.current),
          api.getQvacSuggestion(liveId).catch(() => null),
        ]);
        if (cancelled) return;
        setProduct(p);
        setQvac(suggestion);
        if (feed.events.length) {
          setEvents((prev) => {
            const ids = new Set(prev.map((e) => e.id));
            const next = [...prev];
            for (const e of feed.events) {
              if (!ids.has(e.id)) next.push(e);
            }
            return next;
          });
        }
        cursorRef.current = feed.next_cursor;
      } catch {
        /* ignore */
      }
    }
    void poll();
    const t = setInterval(() => void poll(), 1500);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [liveId]);

  async function confirmCandidate(productId: string) {
    setConfirming(true);
    try {
      const p = await api.setActiveProduct(liveId, productId);
      setProduct(p);
    } finally {
      setConfirming(false);
    }
  }

  const topCandidate = qvac?.candidate_products?.[0];
  const reserved = product?.status === "RESERVED" || product?.status === "SOLD";

  return (
    <div className="flex h-dvh flex-col bg-[var(--color-bg)]">
      <LiveHeader liveId={liveId} viewers={24} />
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-[55]">
          <LiveVideo />
        </div>
        <aside className="flex w-[45%] flex-col border-l border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="border-b border-[var(--color-border)] px-5 py-4">
            <p className="text-[11px] font-semibold tracking-wide text-[var(--color-muted)]">
              PRODUCTO ACTIVO
            </p>
            {product ? (
              <>
                <div className="mt-2 flex gap-3">
                  {product.photo_url?.startsWith("http") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.photo_url}
                      alt=""
                      className="h-16 w-16 rounded-lg object-cover"
                    />
                  ) : null}
                  <div className="min-w-0">
                    <p className="font-[family-name:var(--font-display)] text-xl font-semibold">
                      {productLine(product)}
                    </p>
                    <p className="text-lg font-bold">{product.price} USD₮</p>
                    <p className={`mt-1 text-sm font-semibold ${statusTone(product.status)}`}>
                      {reserved ? "✓ " : ""}
                      {product.status}
                    </p>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-[var(--color-muted)]">Cargando…</p>
            )}
          </div>

          {qvac && topCandidate ? (
            <div className="border-b border-[var(--color-border)] px-5 py-4">
              <p className="text-[11px] font-semibold tracking-wide text-[var(--color-muted)]">
                QVAC · {qvac.mode}
              </p>
              <p className="mt-1 text-sm text-[var(--color-ink)]">
                ¿Esta es la prenda <strong>{topCandidate.product_id}</strong>?{" "}
                <span className="text-[var(--color-muted)]">
                  ({Math.round(topCandidate.match_score * 100)}%)
                </span>
              </p>
              {qvac.mode !== "AUTO_MATCH" ? (
                <button
                  type="button"
                  disabled={confirming}
                  onClick={() => void confirmCandidate(topCandidate.product_id)}
                  className="mt-3 rounded-lg bg-[var(--color-ink)] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                >
                  Confirmar sugerencia
                </button>
              ) : (
                <p className="mt-2 text-xs text-[var(--color-success)]">
                  Identificación automática (confidence alta)
                </p>
              )}
            </div>
          ) : null}

          <div className="flex-1 overflow-y-auto px-5 py-4">
            <p className="mb-3 text-[11px] font-semibold tracking-wide text-[var(--color-muted)]">
              ACTIVITY FEED
            </p>
            <ul className="flex flex-col gap-3">
              {events.length === 0 ? (
                <li className="text-sm text-[var(--color-muted)]">
                  Esperando actividad… reclamá desde el Live comprador.
                </li>
              ) : (
                events.map((e) => (
                  <li key={e.id} className="text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[var(--color-muted)]">
                        {new Date(e.timestamp).toLocaleTimeString("es-BO", {
                          hour12: false,
                        })}
                      </span>
                      <span className="rounded bg-[var(--color-bg)] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-[var(--color-muted)]">
                        {eventLabel(e.type)}
                      </span>
                    </div>
                    <p className="font-medium text-[var(--color-ink)]">{e.message}</p>
                  </li>
                ))
              )}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
