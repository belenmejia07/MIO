"use client";

import { useEffect, useState } from "react";
import type { RailState } from "@/lib/types";

type Props = {
  line: string;
  price: number;
  state: RailState;
  expiresAt?: string | null;
  helpText?: string | null;
  photoUrl?: string | null;
  onPrimary: () => void;
};

function useShortTimer(expiresAt?: string | null) {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    if (!expiresAt) {
      setLabel(null);
      return;
    }
    const tick = () => {
      const ms = new Date(expiresAt).getTime() - Date.now();
      if (ms <= 0) {
        setLabel("00:00");
        return;
      }
      const s = Math.floor(ms / 1000);
      const m = Math.floor(s / 60);
      const r = s % 60;
      setLabel(`${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [expiresAt]);
  return label;
}

const BADGE: Record<
  RailState,
  { text: string; className: string }
> = {
  AVAILABLE: { text: "DISPONIBLE", className: "text-[var(--color-success)]" },
  RESERVING: { text: "RESERVANDO…", className: "text-[var(--color-warning)]" },
  PENDING: { text: "RESERVA PENDIENTE", className: "text-[var(--color-warning)]" },
  QUEUED: { text: "EN COLA", className: "text-[var(--color-info)]" },
  UNAVAILABLE: { text: "NO DISPONIBLE", className: "text-[var(--color-error)]" },
  EXPIRED: { text: "RESERVA EXPIRADA", className: "text-[var(--color-error)]" },
};

const CTA: Record<
  RailState,
  { label: string; className: string; disabled: boolean }
> = {
  AVAILABLE: {
    label: "LA QUIERO",
    className:
      "bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-hover)]",
    disabled: false,
  },
  RESERVING: {
    label: "RESERVANDO…",
    className: "bg-[var(--color-primary)]/55 text-white cursor-not-allowed",
    disabled: true,
  },
  PENDING: {
    label: "VER MI ORDEN",
    className: "bg-[var(--color-ink)] text-white hover:bg-black",
    disabled: false,
  },
  QUEUED: {
    label: "VER MI LUGAR",
    className: "bg-[var(--color-ink)] text-white hover:bg-black",
    disabled: false,
  },
  UNAVAILABLE: {
    label: "SEGUIR VIENDO EL LIVE",
    className:
      "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]",
    disabled: false,
  },
  EXPIRED: {
    label: "SEGUIR VIENDO EL LIVE",
    className:
      "border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-ink)]",
    disabled: false,
  },
};

export function ProductRail({
  line,
  price,
  state,
  expiresAt,
  helpText,
  photoUrl,
  onPrimary,
}: Props) {
  const timer = useShortTimer(state === "PENDING" ? expiresAt : null);
  const badge = BADGE[state];
  const cta = CTA[state];
  const showPhoto = Boolean(photoUrl && photoUrl.startsWith("http"));

  return (
    <section className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-7 py-5">
      <div className="mb-2 flex items-start gap-4">
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoUrl!}
            alt=""
            className="h-[72px] w-[72px] shrink-0 rounded-lg object-cover"
          />
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-4">
            <h2 className="font-[family-name:var(--font-display)] text-[28px] font-semibold leading-tight text-[var(--color-ink)]">
              {line}
            </h2>
            <p className="shrink-0 text-[28px] font-bold tabular-nums text-[var(--color-ink)]">
              {price} USD₮
            </p>
          </div>
        </div>
      </div>

      <p className={`mb-1 flex items-center gap-2 text-sm font-medium ${badge.className}`}>
        <span className="inline-block h-2 w-2 rounded-full bg-current" />
        {badge.text}
        {timer ? <span className="text-[var(--color-warning)]">· ⏱ {timer}</span> : null}
      </p>

      {helpText ? (
        <p className="mb-3 text-[13px] text-[var(--color-muted)]">{helpText}</p>
      ) : (
        <div className="mb-3 h-0" />
      )}

      <div className="flex justify-center">
        <button
          type="button"
          disabled={cta.disabled}
          onClick={onPrimary}
          className={`h-[54px] w-full max-w-[560px] rounded-lg text-[17px] font-bold transition ${cta.className}`}
        >
          {cta.label}
        </button>
      </div>
    </section>
  );
}
