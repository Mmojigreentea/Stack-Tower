import { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Pause, Play, RotateCcw } from 'lucide-react';
import cryingBlueImg from './assets/troll/crying-blue.png';
import holdingLaughBlueImg from './assets/troll/holding-laugh-blue.png';
import laughingBlueImg from './assets/troll/laughing-blue.png';
import { CelebrationOverlay } from './components/CelebrationOverlay';
import { MathQuizModal } from './components/MathQuizModal';
import { ScoreOdometer } from './components/ScoreOdometer';
import { TitleEmblem } from './components/TitleEmblem';
import { StackTowerEngine } from './game/engine';
import { VI_COPY } from './game/i18n';
import { formatScoreDisplay, GAME_CONFIG } from './game/stackLogic';
import type { GamePhase, HudSnapshot } from './game/types';

interface TrollImageItem {
  src: string;
  sizeClass: string;
}

const TROLL_RETRY_IMAGES: readonly TrollImageItem[] = [
  {
    src: cryingBlueImg,
    sizeClass: 'h-[56.5%] w-[56.5%]',
  },
  {
    src: laughingBlueImg,
    sizeClass: 'h-[57%] w-[57%]',
  },
  {
    src: holdingLaughBlueImg,
    sizeClass: 'h-full w-full',
  },
];

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  endScore: 0,
  streakPips: 0,
  combo: 0,
  nextIsRestore: false,
  callout: null,
  webglError: false,
  asiaMode: false,
  asiaGoal: 50,
  mathQuiz: null,
  celebration: null,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StackTowerEngine | null>(null);
  const phaseRef = useRef<GamePhase>('title');
  const blockedRef = useRef(false);

  const lastTrollIdxRef = useRef(-1);
  const trollTimerRef = useRef<number | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [trollPopup, setTrollPopup] = useState<{ id: number; item: TrollImageItem } | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    document.documentElement.lang = 'vi';
  }, []);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new StackTowerEngine(
      el,
      (snapshot) => {
        const prevPhase = phaseRef.current;
        phaseRef.current = snapshot.phase;
        blockedRef.current = Boolean(snapshot.mathQuiz || snapshot.celebration);
        setHud(snapshot);

        if (snapshot.phase === 'gameover' && prevPhase !== 'gameover') {
          let idx = Math.floor(Math.random() * TROLL_RETRY_IMAGES.length);
          if (TROLL_RETRY_IMAGES.length > 1 && idx === lastTrollIdxRef.current) {
            idx =
              (idx + 1 + Math.floor(Math.random() * (TROLL_RETRY_IMAGES.length - 1))) %
              TROLL_RETRY_IMAGES.length;
          }
          lastTrollIdxRef.current = idx;
          const nextId = Date.now() + Math.floor(Math.random() * 1000);
          setTrollPopup({ id: nextId, item: TROLL_RETRY_IMAGES[idx] });
          if (trollTimerRef.current !== null) {
            window.clearTimeout(trollTimerRef.current);
          }
          trollTimerRef.current = window.setTimeout(() => {
            setTrollPopup((cur) => (cur && cur.id === nextId ? null : cur));
          }, 1880);
        } else if (snapshot.phase !== 'gameover' && prevPhase === 'gameover') {
          if (trollTimerRef.current !== null) {
            window.clearTimeout(trollTimerRef.current);
            trollTimerRef.current = null;
          }
          setTrollPopup(null);
        }

        if (snapshot.phase === 'title' && prevPhase !== 'title') {
          setRetryCount(0);
        }
      },
      autostart,
    );
    engineRef.current = engine;

    return () => {
      if (trollTimerRef.current !== null) {
        window.clearTimeout(trollTimerRef.current);
      }
      engineRef.current = null;
      engine.dispose();
    };
  }, []);

  const handleStart = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (phaseRef.current === 'gameover') {
      setRetryCount((prev) => prev + 1);
    }
    engineRef.current?.startGame(false);
  }, []);

  const handleReturnTitle = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    engineRef.current?.returnToTitle();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleAsiaMode = useCallback(() => {
    engineRef.current?.toggleAsiaMode();
  }, []);

  const handleSubmitMath = useCallback((raw: string) => {
    return engineRef.current?.submitMathAnswer(raw) ?? 'invalid';
  }, []);

  const handleContinueTroll50 = useCallback(() => {
    engineRef.current?.continueFromTroll50();
  }, []);

  const handleFinishVictory = useCallback(() => {
    engineRef.current?.finishVictoryNow();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (blockedRef.current) return;
      const code = e.code;
      const phase = phaseRef.current;

      if (code === 'Space' || code === 'Enter') {
        if (phase === 'title' || phase === 'gameover') {
          e.preventDefault();
          handleStart();
        } else if (phase === 'playing') {
          e.preventDefault();
          engineRef.current?.dropBlock();
        }
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (phase === 'playing' || phase === 'paused') {
          e.preventDefault();
          handleTogglePause();
        }
        return;
      }

      if (code === 'KeyR') {
        if (phase === 'playing' || phase === 'paused' || phase === 'gameover') {
          e.preventDefault();
          handleStart();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStart, handleTogglePause]);

  const handlePlayfieldPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (phaseRef.current !== 'playing' || blockedRef.current) return;
    engineRef.current?.dropBlock();
  }, []);

  const t = VI_COPY;
  const streakTotal = GAME_CONFIG.streakForRestore;
  const activePips = hud.nextIsRestore ? streakTotal : hud.streakPips;

  return (
    <main className="relative h-full w-full overflow-hidden">
      {/* Dedicated isolated WebGL canvas mount (never re-rendered on HUD changes) */}
      <div
        ref={mountRef}
        data-testid="game-canvas-mount"
        aria-label={t.ariaCanvas}
        role="application"
        onPointerDown={handlePlayfieldPointerDown}
        className={`absolute inset-0 h-full w-full transition-[filter,scale,transform] ${
          hud.phase === 'playing' ? 'cursor-pointer' : 'cursor-default'
        } ${
          hud.phase === 'gameover'
            ? 'scale-[1.06] blur-[16px] saturate-135 duration-400'
            : 'scale-100 blur-0 saturate-100 duration-200'
        }`}
      />

      {/* WebGL unavailable fallback */}
      {hud.webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900 p-6 text-center text-white">
          <div className="max-w-sm space-y-3">
            <h1 className="font-display text-2xl font-bold">{t.webglUnavailableTitle}</h1>
            <p className="text-sm text-slate-300">{t.webglUnavailableBody}</p>
          </div>
        </div>
      )}

      {/* Full-viewport pointer-pass-through HUD shell (zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none fixed inset-0 z-20">
        {/* Top-right single pause button (shown only during active play or pause) */}
        {(hud.phase === 'playing' || hud.phase === 'paused') && !hud.mathQuiz && !hud.celebration && (
          <div className="pointer-events-auto absolute top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))]">
            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.phase === 'paused' ? t.ariaResume : t.ariaPause}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                handleTogglePause();
              }}
              className="ui-surface-transition flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl bg-[var(--ui-utility-bg)] text-white hover:bg-black/45 active:scale-95 focus-visible:outline-2 focus-visible:outline-white"
            >
              {hud.phase === 'paused' ? (
                <Play className="h-5 w-5 fill-current" />
              ) : (
                <Pause className="h-5 w-5 fill-current" />
              )}
            </button>
          </div>
        )}

        {/* Playing HUD: top-center odometer score, optional Asia goal, 3-pip streak charge, transient callout */}
        {hud.phase === 'playing' && !hud.mathQuiz && !hud.celebration && (
          <div className="absolute inset-x-0 top-[4.6rem] flex flex-col items-center sm:top-[max(1.25rem,3.6vh)]">
            <ScoreOdometer value={hud.score} label={t.score} />

            {hud.asiaMode && (
              <div
                data-asia-goal-label="true"
                className="mt-1 text-xs font-extrabold tracking-wide text-amber-100/95 hud-shadow sm:text-sm"
              >
                {t.asiaGoalFormat(hud.asiaGoal)}
              </div>
            )}

            {/* 3-pip perfect streak meter for Full Block restore */}
            <div
              className="mt-2 flex items-center gap-1.5"
              aria-label={`${t.streak}: ${activePips}/${streakTotal}`}
            >
              {Array.from({ length: streakTotal }).map((_, i) => {
                const filled = i < activePips;
                const golden = hud.nextIsRestore;
                return (
                  <span
                    key={i}
                    className={`h-2 w-2 rotate-45 rounded-[2px] transition-transform duration-200 ${
                      golden
                        ? 'scale-115 bg-amber-200 shadow-[0_0_8px_rgba(253,230,138,0.85)]'
                        : filled
                          ? 'scale-110 bg-white shadow-[0_1px_6px_rgba(15,23,42,0.28)]'
                          : 'bg-white/30'
                    }`}
                  />
                );
              })}
            </div>

            {hud.nextIsRestore && (
              <p className="mt-1.5 text-xs font-bold tracking-wide text-amber-100 hud-shadow">
                {t.fullRestoreReady}
              </p>
            )}

            {hud.callout && (
              <div
                key={hud.callout.id}
                className={`animate-callout-pop mt-3 font-display text-lg font-extrabold tracking-tight sm:text-xl ${
                  hud.callout.kind === 'restore'
                    ? 'text-amber-200 hud-shadow-strong'
                    : hud.callout.kind === 'cursed'
                      ? 'text-2xl text-rose-200 cursed-callout-shadow sm:text-3xl'
                      : hud.callout.kind === 'slip'
                        ? 'text-sky-100 hud-shadow-strong'
                        : 'text-white hud-shadow-strong'
                }`}
              >
                {hud.callout.kind === 'restore'
                  ? t.fullRestoreHit
                  : hud.callout.kind === 'cursed'
                    ? t.cursedPenalty
                    : hud.callout.kind === 'slip'
                      ? t.slipped
                      : hud.callout.combo > 1
                        ? `${t.perfect} ×${hud.callout.combo}`
                        : t.perfect}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Title Screen — frames the live 3D pedestal in the unobstructed center */}
      {hud.phase === 'title' && !hud.webglError && (
        <section
          aria-label={t.title}
          className="pointer-events-none fixed inset-0 z-10 flex flex-col items-center justify-between px-6 pt-[max(3.25rem,8vh)] pb-[max(2.75rem,8vh)] text-center"
        >
          <div className="flex flex-col items-center">
            <TitleEmblem />
            <h1 className="mt-3 font-display text-5xl font-extrabold leading-[1.02] tracking-tight text-white hud-shadow-strong sm:text-6xl">
              {t.title}
            </h1>
          </div>

          <div className="pointer-events-auto flex flex-col items-center gap-3">
            <button
              type="button"
              data-asia-mode="true"
              aria-pressed={hud.asiaMode}
              aria-label={t.ariaAsiaMode}
              onClick={handleToggleAsiaMode}
              className={`asia-btn flex min-h-11 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border px-6 py-2 text-sm font-extrabold tracking-wide uppercase hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white sm:text-[15px] ${
                hud.asiaMode ? 'asia-btn-active' : 'asia-btn-inactive'
              }`}
            >
              <Flame
                className={`h-4 w-4 transition-transform duration-300 ${
                  hud.asiaMode ? 'scale-115 fill-amber-200 text-amber-200' : 'text-amber-200/90'
                }`}
              />
              {t.asiaMode}
            </button>

            <button
              type="button"
              data-start="true"
              onClick={handleStart}
              className="ui-surface-transition min-h-12 cursor-pointer whitespace-nowrap rounded-xl bg-[var(--ui-cta-bg)] px-12 py-3.5 text-base font-extrabold tracking-tight text-[var(--ui-cta-ink)] shadow-[0_14px_34px_rgba(15,23,42,0.24)] transition-transform duration-150 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white sm:text-lg"
            >
              {t.start}
            </button>
          </div>
        </section>
      )}

      {/* Paused Modal (solid translucent scrim, zero backdrop-filter, fluid theme tokens) */}
      {hud.phase === 'paused' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-heading"
          className="ui-surface-transition fixed inset-0 z-30 flex items-center justify-center bg-[var(--ui-scrim)] p-6"
        >
          <div className="ui-surface-transition animate-modal-enter w-full max-w-xs rounded-2xl border border-[var(--ui-card-border)] bg-[var(--ui-card-bg)] p-7 text-center text-[var(--ui-card-ink)] shadow-[0_24px_64px_rgba(15,23,42,0.34)]">
            <h2 id="pause-heading" className="font-display text-2xl font-extrabold tracking-tight">
              {t.paused}
            </h2>

            <div className="mt-5 grid grid-cols-2 divide-x divide-[var(--ui-card-border)] border-y border-[var(--ui-card-border)] py-3.5">
              <div>
                <div className="text-xs font-semibold text-[var(--ui-card-muted)]">{t.score}</div>
                <div className="mt-0.5 font-display text-2xl font-extrabold tabular-nums">
                  {formatScoreDisplay(hud.score)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-[var(--ui-card-muted)]">{t.streak}</div>
                <div className="mt-0.5 font-display text-2xl font-extrabold tabular-nums">
                  {hud.combo}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="ui-surface-transition flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--ui-btn-bg)] px-5 py-2.5 text-sm font-bold text-[var(--ui-btn-ink)] transition-transform duration-150 hover:opacity-92 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-btn-bg)]"
              >
                <Play className="h-4 w-4 fill-current" />
                {t.resume}
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="ui-surface-transition flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[var(--ui-btn-sec-bg)] px-5 py-2.5 text-sm font-bold text-[var(--ui-btn-sec-ink)] hover:opacity-90 active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" />
                {t.restart}
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="min-h-10 w-full cursor-pointer whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold text-[var(--ui-card-muted)] transition-colors duration-150 hover:text-[var(--ui-card-ink)]"
              >
                {t.toTitle}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay — floating score and pill button directly over the softly blurred tower */}
      {hud.phase === 'gameover' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-heading"
          className="animate-gameover-fade ui-surface-transition fixed inset-0 z-30 flex flex-col items-center justify-center bg-[var(--ui-gameover-veil)] p-6 text-center"
        >
          <h2
            id="gameover-heading"
            className="animate-label-rise gameover-label-shadow text-sm font-bold tracking-[0.06em] text-white/95 uppercase sm:text-base"
          >
            {t.yourScore}
          </h2>

          <div className="relative mt-1.5 flex items-center justify-center">
            <div className="animate-score-pop gameover-score-shadow font-display text-[clamp(4.5rem,18vw,7.25rem)] font-black leading-none tracking-tight text-white tabular-nums">
              {formatScoreDisplay(hud.endScore)}
            </div>

            {/* Troll popup: anchored dead-center over the score digits across every viewport */}
            {trollPopup && (
              <div
                key={trollPopup.id}
                data-troll-popup="true"
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-1/2 z-50 flex h-[clamp(11.25rem,45vw,18.5rem)] w-[clamp(11.25rem,45vw,18.5rem)] -translate-x-1/2 -translate-y-1/2 items-center justify-center"
              >
                <img
                  src={trollPopup.item.src}
                  alt=""
                  draggable={false}
                  className={`animate-troll-pop ${trollPopup.item.sizeClass} object-contain drop-shadow-[0_24px_48px_rgba(0,0,0,0.45)] select-none`}
                />
              </div>
            )}
          </div>

          <button
            type="button"
            data-start="true"
            onClick={handleStart}
            className="animate-btn-rise ui-surface-transition mt-6 min-h-12 cursor-pointer whitespace-nowrap rounded-full bg-[var(--ui-cta-bg)] px-11 py-3.5 text-base font-bold tracking-tight text-[var(--ui-cta-ink)] shadow-[0_12px_30px_rgba(15,23,42,0.18)] hover:-translate-y-0.5 hover:shadow-[0_14px_34px_rgba(15,23,42,0.24)] active:translate-y-0 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white sm:text-lg"
          >
            {t.restart}
          </button>

          <p
            data-retry-count="true"
            className="animate-btn-rise gameover-label-shadow mt-3 text-xs font-semibold tracking-[0.02em] text-white/85 tabular-nums sm:text-sm"
          >
            {t.retryCount(retryCount)}
          </p>
        </div>
      )}

      {/* Modifier 11: Standalone Grade-12 Math Exam modal at 30 stacks */}
      {hud.mathQuiz && (
        <MathQuizModal quiz={hud.mathQuiz} onSubmitAnswer={handleSubmitMath} />
      )}

      {/* Modifier 12: Fireworks & confetti celebrations at 50 (troll) and 100 (true finale) */}
      {hud.celebration && (
        <CelebrationOverlay
          celebration={hud.celebration}
          onContinueTroll50={handleContinueTroll50}
          onFinishVictory={handleFinishVictory}
        />
      )}
    </main>
  );
}
