import { useEffect, useRef, useState } from 'react';

interface ScoreOdometerProps {
  value: number;
  label: string;
}

/**
 * Compositor-only vertical sliding score counter.
 * Avoids layout reflow while keeping the tactile odometer motion of the original game.
 */
export function ScoreOdometer({ value, label }: ScoreOdometerProps) {
  const prevRef = useRef(value);
  const [leaving, setLeaving] = useState<{ key: number; val: number } | null>(null);
  const [seq, setSeq] = useState(0);

  useEffect(() => {
    if (value !== prevRef.current) {
      const oldVal = prevRef.current;
      prevRef.current = value;
      setSeq((s) => {
        const next = s + 1;
        setLeaving({ key: next - 1, val: oldVal });
        return next;
      });
    }
  }, [value]);

  return (
    <div
      className="relative inline-grid place-items-center overflow-hidden px-3 py-1 font-display text-6xl font-extrabold leading-none tracking-tight text-white tabular-nums hud-shadow-strong sm:text-7xl"
      aria-label={`${label}: ${value}`}
      aria-live="polite"
    >
      {/* Invisible sizer keeps horizontal footprint stable across digit transitions */}
      <span className="invisible col-start-1 row-start-1 select-none" aria-hidden="true">
        {Math.max(value, leaving?.val ?? 0)}
      </span>

      {leaving && (
        <span
          key={`leave-${leaving.key}`}
          className="animate-digit-leave col-start-1 row-start-1 will-change-transform"
          aria-hidden="true"
          onAnimationEnd={() =>
            setLeaving((cur) => (cur && cur.key === leaving.key ? null : cur))
          }
        >
          {leaving.val}
        </span>
      )}

      <span
        key={`enter-${seq}`}
        className={
          seq > 0
            ? 'animate-digit-enter col-start-1 row-start-1 will-change-transform'
            : 'col-start-1 row-start-1'
        }
      >
        {value}
      </span>
    </div>
  );
}
