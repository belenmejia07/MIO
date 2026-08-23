"use client";

export function LiveVideo() {
  const useFile = process.env.NEXT_PUBLIC_USE_FILE_VIDEO !== "false";

  return (
    <div className="relative flex h-full w-full items-center justify-center bg-[var(--color-video)]">
      <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/40 px-3 py-1.5">
        <span className="h-2 w-2 rounded-full bg-[var(--color-primary)]" />
        <span className="text-[11px] font-bold tracking-wide text-white">EN VIVO</span>
      </div>
      <div className="absolute bottom-4 right-4 text-[11px] font-semibold text-white/50">
        01 / 01
      </div>
      {useFile ? (
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-sm font-medium text-white/70">VIDEO STAGE</p>
          <p className="text-xs text-white/40">
            Fallback archivo · conectá cámara después
          </p>
        </div>
      ) : (
        <p className="text-sm text-white/70">WebRTC (próximo)</p>
      )}
    </div>
  );
}
