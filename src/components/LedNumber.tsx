/** 5×7 dot-matrix digits, as on platform displays (DESIGN.md "LED Display"). */
const DOTS: Record<string, string[]> = {
  0: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

/**
 * A number drawn dot by dot: lit dots in LED amber over faint unlit ones.
 * Only for the board's one big number; never below LED Display size.
 */
export function LedNumber({ value, label, className }: { value: number; label: string; className?: string }) {
  const digits = String(Math.max(0, Math.floor(value))).split("");
  const width = digits.length * 6 - 1;
  return (
    <svg className={className} viewBox={`0 0 ${width} 7`} role="img" aria-label={label}>
      {digits.flatMap((digit, i) =>
        DOTS[digit].flatMap((row, y) =>
          [...row].map((bit, x) => (
            <circle
              key={`${i}-${x}-${y}`}
              data-on={bit === "1" ? "" : undefined}
              cx={i * 6 + x + 0.5}
              cy={y + 0.5}
              r={0.4}
            />
          ))
        )
      )}
    </svg>
  );
}
