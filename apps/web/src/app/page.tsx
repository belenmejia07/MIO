import Image from "next/image";
import Link from "next/link";

export default function HomePage() {
  const mock = process.env.NEXT_PUBLIC_USE_API_MOCK !== "false";

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-6 px-6">
      <Image
        src="/logotipo.png"
        alt="¡Mío!"
        width={200}
        height={56}
        className="h-12 w-auto object-contain object-left"
        priority
      />
      <p className="text-base text-[var(--color-muted)]">
        Live commerce · Golden Path {mock ? "(mock local)" : "(API Karen :3001)"}
      </p>
      <div className="flex flex-col gap-3">
        <Link
          href="/live/LIVE-01"
          className="rounded-lg bg-[var(--color-primary)] px-5 py-3.5 text-center text-base font-bold text-white hover:bg-[var(--color-primary-hover)]"
        >
          Live · comprador A
        </Link>
        <Link
          href="/live/LIVE-01?buyer=USER-53"
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3.5 text-center text-base font-semibold text-[var(--color-ink)]"
        >
          Live · comprador B (concurrencia)
        </Link>
        <Link
          href="/seller/live/LIVE-01"
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3.5 text-center text-base font-semibold text-[var(--color-ink)]"
        >
          Panel vendedora (feed + QVAC)
        </Link>
      </div>
      <p className="text-xs text-[var(--color-muted)]">
        API: <code className="text-[var(--color-ink)]">http://localhost:3001</code>
        {" · "}
        {mock
          ? "MOCK on — para real: NEXT_PUBLIC_USE_API_MOCK=false + api en :3001"
          : "MOCK off — pegando a Karen"}
      </p>
    </main>
  );
}
