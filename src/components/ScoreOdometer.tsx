import { useEffect, useRef, useState } from 'react';
import { formatScoreDisplay } from '../game/stackLogic';

interface ScoreOdometerProps {
  value: number;
  label: string;
}

/**
 * Compositor-only vertical sliding score counter.
 * Formats decimal troll scores using Vietnamese decimal comma (e.g. 49,8009).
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

  const currentText = formatScoreDisplay(value);
  const leavingText = leaving ? formatScoreDisplay(leaving.val) : '';
  const isLong = currentText.length >= 5 || leavingText.length >= 5;

  return (
    <div
      className={`relative inline-grid place-items-center overflow-hidden px-3 py-1 font-display font-extrabold leading-none tracking-tight text-white tabular-nums hud-shadow-strong ${
        isLong ? 'text-5xl sm:text-6xl' : 'text-6xl sm:text-7xl'
      }`}
      aria-label={`${label}: ${currentText}`}
      aria-live="polite"
    >
      {/* Invisible sizer keeps horizontal footprint stable across digit transitions */}
      <span className="invisible col-start-1 row-start-1 select-none" aria-hidden="true">
        {currentText.length >= leavingText.length ? currentText : leavingText}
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
          {leavingText}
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
        {currentText}
      </span>
    </div>
  );
}
