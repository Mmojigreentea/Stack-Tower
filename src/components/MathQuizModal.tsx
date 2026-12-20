import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Sparkles } from 'lucide-react';
import { VI_COPY } from '../game/i18n';
import { MATH_HINT_QUIPS } from '../game/mathQuestions';
import type { MathQuizSummary } from '../game/types';
import { MathText } from './MathText';

interface MathQuizModalProps {
  quiz: MathQuizSummary;
  onSubmitAnswer: (rawAnswer: string) => 'correct' | 'wrong' | 'invalid';
}

interface FloatingHint {
  id: number;
  text: string;
}

export function MathQuizModal({ quiz, onSubmitAnswer }: MathQuizModalProps) {
  const [answer, setAnswer] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hintToast, setHintToast] = useState<FloatingHint | null>(null);
  const hintCountRef = useRef(0);
  const hintTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAnswer('');
    setErrorMsg(null);
    setHintToast(null);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    return () => {
      window.clearTimeout(focusTimer);
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, [quiz.id]);

  const handleTriggerHint = useCallback(() => {
    const idx = hintCountRef.current % MATH_HINT_QUIPS.length;
    hintCountRef.current += 1;
    const text = MATH_HINT_QUIPS[idx];
    const nextId = Date.now() + idx;
    setHintToast({ id: nextId, text });
    if (hintTimerRef.current !== null) {
      window.clearTimeout(hintTimerRef.current);
    }
    // Fly out, hold crisply for ~4s total, shrink & vanish cleanly
    hintTimerRef.current = window.setTimeout(() => {
      setHintToast((cur) => (cur && cur.id === nextId ? null : cur));
    }, 4450);
  }, []);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const result = onSubmitAnswer(answer);
      if (result === 'invalid') {
        setErrorMsg(VI_COPY.mathInputRequired);
        inputRef.current?.focus();
      } else {
        setErrorMsg(null);
      }
    },
    [answer, onSubmitAnswer],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="math-quiz-title"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/68 p-4 sm:p-6"
    >
      <div className="relative w-full max-w-2xl">
        {/* Playful flying hint banner: pops out, holds 4s, then shrinks & vanishes */}
        {hintToast && (
          <div
            key={hintToast.id}
            role="status"
            aria-live="polite"
            className="animate-hint-fly pointer-events-none fixed inset-x-0 top-[max(1.25rem,5vh)] z-50 flex justify-center px-4"
          >
            <div className="inline-flex items-center gap-2 rounded-full border-2 border-amber-200 bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 px-7 py-3 font-display text-xl font-black tracking-tight text-slate-950 shadow-[0_18px_46px_rgba(251,191,36,0.55),0_0_24px_rgba(254,240,138,0.7)] sm:text-2xl">
              <Sparkles className="h-5 w-5 shrink-0 fill-amber-950 text-amber-950" />
              <span>{hintToast.text}</span>
            </div>
          </div>
        )}

        <div className="animate-modal-enter max-h-[86vh] overflow-y-auto rounded-3xl border border-rose-300/60 bg-white/98 p-5 text-slate-900 shadow-[0_32px_90px_rgba(15,23,42,0.55),0_0_0_1px_rgba(251,191,36,0.28)] sm:p-7">
          {/* Header */}
          <div className="flex items-center border-b border-slate-200 pb-3.5">
            <h2
              id="math-quiz-title"
              className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-rose-700 to-orange-600 px-4 py-1.5 text-sm font-extrabold tracking-wide text-amber-50 uppercase shadow-sm"
            >
              {VI_COPY.mathBadge}
            </h2>
          </div>

          {/* Complete math problem with full KaTeX symbols */}
          <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/90 p-4 sm:p-5">
            <MathText text={quiz.prompt} />
          </div>

          {/* Answer input + Submit + Eye-catching Hint button */}
          <form onSubmit={handleSubmit} className="mt-5 space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
              <div className="relative flex-1">
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  spellCheck={false}
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder={VI_COPY.mathInputPlaceholder}
                  aria-label={VI_COPY.mathInputPlaceholder}
                  className="h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-4 pr-20 font-display text-lg font-bold text-slate-900 placeholder:text-slate-400 transition-colors focus:border-rose-600 focus:outline-none"
                />
                {quiz.answerUnit && (
                  <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-semibold text-slate-400">
                    {quiz.answerUnit}
                  </span>
                )}
              </div>

              <div className="flex gap-2.5">
                <button
                  type="submit"
                  data-math-submit="true"
                  className="inline-flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-rose-700 to-red-600 px-5 text-sm font-extrabold text-white shadow-[0_8px_20px_rgba(190,18,60,0.32)] transition-transform duration-150 hover:-translate-y-0.5 hover:from-rose-600 hover:to-red-500 active:translate-y-0 active:scale-[0.98] sm:flex-none"
                >
                  <Send className="h-4 w-4" />
                  {VI_COPY.mathSubmit}
                </button>

                <button
                  type="button"
                  data-math-hint="true"
                  onClick={handleTriggerHint}
                  className="hint-btn-shine inline-flex h-12 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-amber-300 px-4 text-sm font-black tracking-wide text-slate-950 shadow-[0_8px_24px_rgba(245,158,11,0.45)] transition-transform duration-150 hover:-translate-y-0.5 hover:scale-[1.03] active:translate-y-0 active:scale-[0.97]"
                >
                  <Sparkles className="h-4 w-4 fill-amber-950/80 text-amber-950" />
                  {VI_COPY.mathHint}
                </button>
              </div>
            </div>

            {errorMsg && (
              <p className="text-sm font-semibold text-rose-600" role="alert">
                {errorMsg}
              </p>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
