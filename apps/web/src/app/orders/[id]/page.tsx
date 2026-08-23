"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { productLine, type Order, type PaymentInstructions, type Product } from "@/lib/types";

const STEPS = ["Reclamo", "Pago", "Validación", "Reserva", "Comprobante"] as const;

function stepIndex(status: Order["status"]) {
  switch (status) {
    case "QUEUED":
    case "CREATED":
    case "PENDING_PAYMENT":
      return 1;
    case "PAYMENT_DETECTED":
    case "PAYMENT_VALIDATING":
      return 2;
    case "PAID":
    case "TOKENIZING":
      return 3;
    case "TOKENIZED":
    case "READY_TO_SHIP":
    case "SHIPPED":
    case "DELIVERED":
      return 4;
    default:
      return 1;
  }
}

function heroCopy(status: Order["status"], queuePosition?: number | null) {
  switch (status) {
    case "QUEUED":
      return {
        title: "Estás en cola",
        sub: queuePosition
          ? `Posición ${queuePosition}. Esperá tu turno para pagar.`
          : "Esperá tu turno para pagar.",
        tone: "info" as const,
      };
    case "PENDING_PAYMENT":
      return {
        title: "Completá el pago",
        sub: "para confirmar tu reserva",
        tone: "warning" as const,
      };
    case "PAYMENT_DETECTED":
      return { title: "Detectamos un pago", sub: "Estamos verificando la transacción…", tone: "info" as const };
    case "PAYMENT_VALIDATING":
      return {
        title: "Validando tu pago",
        sub: "Confirmando monto, token, red y destino…",
        tone: "warning" as const,
      };
    case "PAID":
      return { title: "Pago confirmado", sub: "Confirmando tu reserva…", tone: "success" as const };
    case "TOKENIZING":
      return {
        title: "Generando tu comprobante de reserva",
        sub: "Esto puede tardar unos segundos.",
        tone: "info" as const,
      };
    case "TOKENIZED":
      return {
        title: "Reserva confirmada",
        sub: "Comprobante de reserva generado",
        tone: "success" as const,
      };
    case "EXPIRED":
      return {
        title: "Se agotó el tiempo de pago",
        sub: "Tu reserva provisional expiró.",
        tone: "error" as const,
      };
    case "PRODUCT_UNAVAILABLE":
      return {
        title: "Producto no disponible",
        sub: "Otra persona completó la reserva antes.",
        tone: "error" as const,
      };
    case "PAYMENT_RECEIVED_TOO_LATE":
      return {
        title: "El pago llegó tarde",
        sub: "La ventana de reserva ya había cerrado.",
        tone: "error" as const,
      };
    case "CANCELLED":
      return {
        title: "Esta orden fue cancelada",
        sub: "El pago no pudo validarse o se rechazó.",
        tone: "error" as const,
      };
    case "REFUNDED":
      return {
        title: "Orden reembolsada",
        sub: "El monto fue devuelto.",
        tone: "error" as const,
      };
    default:
      return { title: status, sub: "", tone: "info" as const };
  }
}

function useCountdown(expiresAt: string | null, active: boolean) {
  const [label, setLabel] = useState("--:--");
  useEffect(() => {
    if (!active || !expiresAt) return;
    const tick = () => {
      const ms = new Date(expiresAt).getTime() - Date.now();
      if (ms <= 0) {
        setLabel("00:00");
        return;
      }
      const s = Math.floor(ms / 1000);
      const m = Math.floor(s / 60);
      setLabel(`${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [expiresAt, active]);
  return label;
}

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: orderId } = use(params);
  const [order, setOrder] = useState<Order | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [pay, setPay] = useState<PaymentInstructions | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [techOpen, setTechOpen] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    async function load() {
      try {
        const o = await api.getOrder(orderId);
        if (cancelled) return;
        setOrder(o);
        const p = await api.getActiveProduct(o.liveSessionId);
        if (cancelled) return;
        setProduct({ ...p, id: o.productId, price: o.priceAtClaim });
        if (o.status === "PENDING_PAYMENT") {
          const instructions = await api.getPaymentInstructions(o.id);
          if (cancelled) return;
          setPay(instructions);
        } else {
          setPay(null);
        }
      } catch {
        /* keep last good state */
      }
    }
    void load();
    const t = setInterval(() => void load(), 1500);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [orderId]);

  const pending = order?.status === "PENDING_PAYMENT";
  const queued = order?.status === "QUEUED";
  const countdown = useCountdown(order?.expiresAt ?? null, pending);
  const hero = order ? heroCopy(order.status, order.queuePosition) : null;
  const activeStep = order ? stepIndex(order.status) : 1;

  const line = useMemo(() => {
    if (!product) return "…";
    return productLine({
      type: product.type,
      brand: product.brand,
      color: product.color,
      size: product.size,
    });
  }, [product]);

  async function copy(value: string, key: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* ignore */
    }
  }

  if (!order || !hero) {
    return (
      <main className="mx-auto flex min-h-screen max-w-[680px] items-center justify-center px-6">
        <p className="text-[var(--color-muted)]">Cargando orden…</p>
      </main>
    );
  }

  const toneColor =
    hero.tone === "success"
      ? "text-[var(--color-success)]"
      : hero.tone === "warning"
        ? "text-[var(--color-warning)]"
        : hero.tone === "error"
          ? "text-[var(--color-error)]"
          : "text-[var(--color-info)]";

  return (
    <main className="min-h-screen bg-[var(--color-bg)] px-6 py-8">
      <div className="mx-auto flex max-w-[680px] flex-col gap-6">
        <div className="flex items-center justify-between">
          <Link
            href={`/live/${order.liveSessionId}`}
            className="text-sm font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
          >
            ← Volver al live
          </Link>
          <span className="text-[13px] text-[var(--color-muted)]">Orden #{order.id.replace("ORDER-", "")}</span>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-4">
          <p className="font-[family-name:var(--font-display)] text-[22px] font-semibold">{line}</p>
          <p className="text-[22px] font-bold tabular-nums">{order.priceAtClaim} USD₮</p>
        </div>

        <div className="text-center">
          <h1 className={`font-[family-name:var(--font-display)] text-[34px] font-semibold leading-tight text-[var(--color-ink)]`}>
            {hero.title}
          </h1>
          {hero.sub ? (
            <p className={`mt-1 font-[family-name:var(--font-display)] text-[34px] font-semibold leading-tight ${toneColor === "text-[var(--color-warning)]" ? "text-[var(--color-ink)]" : "text-[var(--color-ink)]"}`}>
              {hero.sub}
            </p>
          ) : null}
        </div>

        <p className="text-center text-xs font-medium text-[var(--color-muted)]">
          {STEPS.map((s, i) => (
            <span key={s}>
              {i > 0 ? "  →  " : ""}
              <span className={i <= activeStep ? "text-[var(--color-ink)]" : ""}>
                {i < activeStep ? "✓ " : i === activeStep ? "● " : "○ "}
                {s}
              </span>
            </span>
          ))}
        </p>

        {queued ? (
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-8 text-center">
            <p className="text-[52px] font-bold tabular-nums text-[var(--color-info)]">
              #{order.queuePosition ?? "—"}
            </p>
            <p className="mt-1 text-sm text-[var(--color-muted)]">
              Posición en cola · el timer de pago empieza cuando te toque
            </p>
          </div>
        ) : null}

        {pending ? (
          <div className="text-center">
            <p className="text-[52px] font-bold tabular-nums text-[var(--color-warning)]">
              ⏱ {countdown}
            </p>
            <p className="text-sm text-[var(--color-muted)]">Tiempo restante para pagar</p>
          </div>
        ) : null}

        {pending && pay ? (
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-5">
            <p className="text-sm text-[var(--color-muted)]">Enviá exactamente</p>
            <p className="mt-1 text-[36px] font-bold tabular-nums">{pay.amount} USD₮</p>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-muted)]">Red</dt>
                <dd className="font-semibold">{pay.network}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[var(--color-muted)]">Token</dt>
                <dd className="font-semibold">{pay.token}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="text-[var(--color-muted)]">Dirección</dt>
                <dd className="flex items-center gap-2 font-semibold">
                  <span className="max-w-[180px] truncate">{pay.wallet_address}</span>
                  <button
                    type="button"
                    onClick={() => void copy(pay.wallet_address, "addr")}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-2.5 py-1.5 text-[11px] font-bold"
                  >
                    {copied === "addr" ? "OK" : "COPIAR"}
                  </button>
                </dd>
              </div>
            </dl>
            <p className="mt-4 text-[13px] text-[var(--color-muted)]">Monto exacto. Sin vuelto.</p>
          </div>
        ) : null}

        {order.status === "TOKENIZED" ? (
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-5">
            <p className="text-sm font-semibold text-[var(--color-success)]">✓ Comprobante</p>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--color-muted)]">Orden</dt>
                <dd className="font-semibold">{order.id}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--color-muted)]">Producto</dt>
                <dd className="font-semibold">{order.productId}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--color-muted)]">Monto</dt>
                <dd className="font-semibold">{order.priceAtClaim} USD₮</dd>
              </div>
            </dl>
            <button
              type="button"
              className="mt-4 text-sm font-semibold text-[var(--color-info)]"
              onClick={() => setTechOpen((v) => !v)}
            >
              {techOpen ? "Ocultar detalle técnico" : "Ver detalle técnico"}
            </button>
            {techOpen ? (
              <p className="mt-2 text-[13px] text-[var(--color-muted)]">
                TX / token_id / red aparecerán cuando WDK real esté cableado. Mock: status TOKENIZED.
              </p>
            ) : null}
          </div>
        ) : null}

        {pending ? (
          <p className="text-center text-sm text-[var(--color-muted)]">
            Estamos esperando tu pago. No cerrés esta pantalla.
          </p>
        ) : null}

        {queued ? (
          <p className="text-center text-sm text-[var(--color-muted)]">
            Si la persona que está pagando no completa a tiempo, tu turno avanza automáticamente.
          </p>
        ) : null}

        {!pending ? (
          <Link
            href={`/live/${order.liveSessionId}`}
            className="mx-auto inline-flex h-12 max-w-[560px] items-center justify-center rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-6 text-sm font-bold"
          >
            Volver al live
          </Link>
        ) : null}
      </div>
    </main>
  );
}
