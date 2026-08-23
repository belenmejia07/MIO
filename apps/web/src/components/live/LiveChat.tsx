"use client";

const LINES = [
  { user: "@ana", text: "¿Hay talla M?" },
  { user: "@juan", text: "¿Envían a SC?" },
  { user: "@sofia", text: "LA QUIERO", highlight: true },
  { user: "@carlos", text: "Se ve hermosa" },
];

export function LiveChat() {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <p className="text-[11px] font-semibold tracking-wide text-[var(--color-muted)]">
        CHAT
      </p>
      <ul className="flex flex-col gap-2.5 overflow-y-auto">
        {LINES.map((line) => (
          <li
            key={line.user + line.text}
            className={`flex gap-2 text-[13px] ${
              line.highlight ? "rounded-lg bg-[var(--color-bg)] px-2 py-1.5" : ""
            }`}
          >
            <span className="font-semibold text-[var(--color-ink)]">{line.user}</span>
            <span className="text-[var(--color-muted)]">{line.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
