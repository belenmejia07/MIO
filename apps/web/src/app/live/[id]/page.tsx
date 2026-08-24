"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { productLine, type Product, type RailState } from "@/lib/types";
import { ProductRail } from "@/components/live/ProductRail";
import { LiveVideo } from "@/components/live/LiveVideo";
import { LiveChat } from "@/components/live/LiveChat";
import { LiveHeader } from "@/components/live/LiveHeader";

function LiveBuyerInner({ liveId }: { liveId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const buyerId = search.get("buyer") || "USER-52";
  const [product, setProduct] = useState<Product | null>(null);
  const [rail, setRail] = useState<RailState>("AVAILABLE");
  const [orderId, setOrderId] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [queuePosition, setQueuePosition] = useState<number | null>(null);
  const [errorHelp, setErrorHelp] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const p = await api.getActiveProduct(liveId);
        if (!cancelled) setProduct(p);
      } catch {
        if (!cancelled) setErrorHelp("No pudimos cargar el producto activo.");
      }
    }
    void load();
    const t = setInterval(() => void load(), 3000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [liveId]);

  useEffect(() => {
    if (!orderId || (rail !== "PENDING" && rail !== "QUEUED")) return;
    const t = setInterval(async () => {
      try {
        const order = await api.getOrder(orderId);
        if (order.status === "EXPIRED") {
          setRail("EXPIRED");
          setExpiresAt(null);
          setQueuePosition(null);
        } else if (order.status === "PRODUCT_UNAVAILABLE") {
          setRail("UNAVAILABLE");
          setExpiresAt(null);
          setQueuePosition(null);
        } else if (order.status === "QUEUED") {
          setRail("QUEUED");
          setExpiresAt(null);
          setQueuePosition(order.queuePosition ?? null);
        } else if (order.status === "PENDING_PAYMENT") {
          setRail("PENDING");
          setExpiresAt(order.expiresAt);
          setQueuePosition(null);
        } else if (
          order.status === "PAID" ||
          order.status === "TOKENIZED" ||
          order.status === "TOKENIZING"
        ) {
          setRail("PENDING");
          setExpiresAt(order.expiresAt);
        }
      } catch {
        /* ignore transient */
      }
    }, 1500);
    return () => clearInterval(t);
  }, [orderId, rail]);

  const onClaim = useCallback(async () => {
    if (!product || rail !== "AVAILABLE") return;
    setRail("RESERVING");
    setErrorHelp(null);
    try {
      const order = await api.claim({
        productId: product.id,
        buyerId,
        liveSessionId: liveId,
      });
      setOrderId(order.id);
      if (order.status === "QUEUED") {
        setExpiresAt(null);
        setQueuePosition(order.queuePosition ?? 1);
        setRail("QUEUED");
      } else {
        setExpiresAt(order.expiresAt);
        setQueuePosition(null);
        setRail("PENDING");
      }
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 409 || err.message === "PRODUCT_NOT_AVAILABLE") {
        setRail("UNAVAILABLE");
      } else {
        setRail("AVAILABLE");
        setErrorHelp("No pudimos crear la orden. Probá de nuevo.");
      }
    }
  }, [product, rail, liveId, buyerId]);

  const onPrimary = useCallback(() => {
    if (rail === "AVAILABLE") void onClaim();
    else if ((rail === "PENDING" || rail === "QUEUED") && orderId) {
      router.push(`/orders/${orderId}`);
    }
  }, [rail, onClaim, orderId, router]);

  const help =
    errorHelp ??
    (rail === "UNAVAILABLE"
      ? "Otra persona completó la reserva"
      : rail === "EXPIRED"
        ? "Se agotó el tiempo de pago"
        : rail === "QUEUED" && queuePosition
          ? `Estás en la posición ${queuePosition}. Te avisamos cuando sea tu turno de pagar.`
          : undefined);

  return (
    <div className="flex h-dvh flex-col bg-[var(--color-bg)]">
      <LiveHeader liveId={liveId} viewers={24} />
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-[65]">
          <LiveVideo />
        </div>
        <div className="hidden w-[35%] border-l border-[var(--color-border)] bg-[var(--color-surface)] md:block">
          <LiveChat />
        </div>
      </div>
      <p className="border-t border-[var(--color-border)] bg-[var(--color-bg)] px-7 py-1 text-[11px] text-[var(--color-muted)]">
        Sesión comprador: <strong className="text-[var(--color-ink)]">{buyerId}</strong>
      </p>
      <ProductRail
        line={product ? productLine(product) : "—"}
        price={product?.price ?? 0}
        state={rail}
        expiresAt={expiresAt}
        photoUrl={product?.photo_url}
        helpText={help}
        onPrimary={onPrimary}
      />
    </div>
  );
}

export default function LiveBuyerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: liveId } = use(params);
  return (
    <Suspense fallback={<div className="p-8 text-[var(--color-muted)]">Cargando live…</div>}>
      <LiveBuyerInner liveId={liveId} />
    </Suspense>
  );
}
