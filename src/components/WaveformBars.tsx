interface WaveformBarsProps {
  tone?: "sage" | "terracotta" | "white";
  bars?: number;
  className?: string;
}

const DELAYS_MS = [0, 140, 280, 90, 210, 50, 175, 110];

export function WaveformBars({
  tone = "sage",
  bars = 6,
  className = "",
}: WaveformBarsProps) {
  const colorClass =
    tone === "white"
      ? "bg-white/90"
      : tone === "terracotta"
        ? "bg-[#C84B24]"
        : "bg-[#1E6B43]";

  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-4 items-end gap-[2.5px] ${className}`}
    >
      {Array.from({ length: bars }).map((_, idx) => (
        <span
          key={idx}
          className={`aangan-wave-bar w-[2.5px] rounded-full ${colorClass}`}
          style={{
            height: `${10 + ((idx * 3) % 7)}px`,
            animationDelay: `${DELAYS_MS[idx % DELAYS_MS.length]}ms`,
          }}
        />
      ))}
    </span>
  );
}
