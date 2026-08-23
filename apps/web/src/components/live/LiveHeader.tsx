"use client";

import Image from "next/image";

type Props = {
  liveId: string;
  viewers: number;
};

export function LiveHeader({ liveId, viewers }: Props) {
  return (
    <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--color-border)] px-7">
      <div className="flex items-center gap-3.5">
        <BrandMark />
        <span className="text-xs font-semibold tracking-wide text-[var(--color-muted)]">
          DROP 01 · {liveId}
        </span>
      </div>
      <span className="text-sm font-bold text-[var(--color-ink)]">● {viewers}</span>
    </header>
  );
}

/** Logo oficial (Direction 4) — asset en /public/logotipo.png */
function BrandMark() {
  return (
    <Image
      src="/logotipo.png"
      alt="¡Mío!"
      width={120}
      height={32}
      className="h-7 w-auto object-contain object-left"
      priority
    />
  );
}
