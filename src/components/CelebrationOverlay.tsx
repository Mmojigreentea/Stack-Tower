import { useEffect, useRef } from 'react';
import { VI_COPY } from '../game/i18n';
import type { CelebrationState } from '../game/types';
import { FlamingChoiceText } from './FlamingChoiceText';

interface CelebrationOverlayProps {
  celebration: CelebrationState;
  onContinueTroll50: () => void;
  onFinishVictory: () => void;
}

interface FireworkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  spin: number;
  color: string;
  wobble: number;
  wobbleSpeed: number;
}

const COLORS = ['#fde047', '#fb7185', '#38bdf8', '#4ade80', '#f97316', '#c084fc', '#ffffff'];

/**
 * Celebration overlay:
 * - troll50: fireworks & confetti + huge bold 2-line message with hardcore "lựa chọn"
 * - victory100: NO fireworks/confetti; 6s startled mom text shake -> 2s pause -> text + giant slow-growing smirk held 10s
 */
export function CelebrationOverlay({
  celebration,
  onContinueTroll50,
  onFinishVictory,
}: CelebrationOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const showFireworks = celebration.kind === 'troll50';

  useEffect(() => {
    if (!showFireworks) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const fireworks: FireworkParticle[] = [];
    const confetti: ConfettiPiece[] = [];

    const spawnBurst = (bx: number, by: number, count: number) => {
      const baseColor = COLORS[Math.floor(Math.random() * COLORS.length)];
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
        const speed = 110 + Math.random() * 240;
        fireworks.push({
          x: bx,
          y: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.65,
          color: Math.random() < 0.72 ? baseColor : COLORS[Math.floor(Math.random() * COLORS.length)],
          size: 2.5 + Math.random() * 3,
        });
      }
    };

    const spawnConfettiBatch = (count: number) => {
      for (let i = 0; i < count; i++) {
        confetti.push({
          x: Math.random() * width,
          y: -20 - Math.random() * 140,
          vx: (Math.random() - 0.5) * 70,
          vy: 120 + Math.random() * 190,
          w: 7 + Math.random() * 9,
          h: 12 + Math.random() * 14,
          angle: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 9,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
          wobble: Math.random() * Math.PI * 2,
          wobbleSpeed: 3 + Math.random() * 4,
        });
      }
    };

    spawnBurst(width * 0.25, height * 0.3, 48);
    spawnBurst(width * 0.75, height * 0.28, 48);
    spawnBurst(width * 0.5, height * 0.22, 56);
    spawnConfettiBatch(110);

    let lastMs = performance.now();
    let burstTimer = 0.5;

    const tick = (nowMs: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      ctx.clearRect(0, 0, width, height);

      burstTimer -= dt;
      if (burstTimer <= 0) {
        burstTimer = 0.6 + Math.random() * 0.4;
        spawnBurst(width * (0.14 + Math.random() * 0.72), height * (0.16 + Math.random() * 0.42), 42);
      }

      if (confetti.length < 150) {
        spawnConfettiBatch(4);
      }

      for (let i = confetti.length - 1; i >= 0; i--) {
        const c = confetti[i];
        c.wobble += c.wobbleSpeed * dt;
        c.x += (c.vx + Math.sin(c.wobble) * 52) * dt;
        c.y += c.vy * dt;
        c.angle += c.spin * dt;
        if (c.y > height + 36) {
          c.y = -24;
          c.x = Math.random() * width;
        }
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.angle);
        ctx.scale(1, Math.cos(c.wobble) * 0.75 + 0.25);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }

      for (let i = fireworks.length - 1; i >= 0; i--) {
        const p = fireworks[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          fireworks.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.28, dt);
        p.vy = p.vy * Math.pow(0.32, dt) + 190 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = 1 - p.life / p.maxLife;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [showFireworks]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (celebration.kind === 'victory100' && celebration.step === 3) {
          onFinishVictory();
        }
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className={`fixed inset-0 z-40 flex flex-col items-center justify-center px-6 text-center ${
        celebration.kind === 'victory100' ? 'bg-slate-950/88' : 'troll50-backdrop'
      }`}
    >
      {showFireworks && (
        <canvas
          ref={canvasRef}
          className="pointer-events-none fixed inset-0 h-full w-full"
          aria-hidden="true"
        />
      )}

      {celebration.kind === 'troll50' && (
        <div className="relative z-10 flex w-full max-w-6xl flex-col items-center">
          <h2 className="animate-label-rise gameover-score-shadow relative z-20 font-display font-black tracking-tight text-white">
            <span className="relative z-30 block text-[clamp(1.85rem,4.6vw,3.9rem)] leading-[1.12] sm:whitespace-nowrap">
              {VI_COPY.troll50Line1}
            </span>
            <span className="mt-7 sm:mt-8 flex flex-wrap items-baseline justify-center gap-x-[0.34em] text-[clamp(1.85rem,4.6vw,3.9rem)] leading-none">
              <span className="relative z-30 whitespace-nowrap">{VI_COPY.troll50Line2Prefix}</span>
              <span className="relative z-10 inline-block">
                <FlamingChoiceText text="LỰA CHỌN" />
              </span>
            </span>
          </h2>

          <button
            type="button"
            data-troll-continue="true"
            onClick={onContinueTroll50}
            className="animate-btn-rise relative z-30 mt-12 min-h-13 cursor-pointer whitespace-nowrap rounded-full bg-gradient-to-r from-amber-300 via-yellow-300 to-orange-400 px-12 py-4 text-base font-black text-slate-950 shadow-[0_14px_34px_rgba(251,191,36,0.5)] transition-transform duration-150 hover:-translate-y-0.5 hover:scale-[1.03] active:translate-y-0 active:scale-[0.97] sm:text-lg"
          >
            {VI_COPY.troll50Continue}
          </button>
        </div>
      )}

      {/* Victory 100 Step 1 (0..6s): Startled mom zooms in, shakes gently, shrinks away */}
      {celebration.kind === 'victory100' && celebration.step === 1 && (
        <div
          key="victory-step-1"
          className="animate-mom-shock relative z-10 flex max-w-5xl flex-col items-center"
        >
          <p className="gameover-score-shadow font-display text-[clamp(2rem,5.2vw,4.35rem)] font-black leading-[1.18] tracking-tight text-white">
            {VI_COPY.victory100Intro}
          </p>
        </div>
      )}

      {/* Victory 100 Step 2 (6..8s): Dramatic 2-second blank pause */}
      {celebration.kind === 'victory100' && celebration.step === 2 && (
        <div key="victory-step-2" className="sr-only">
          ...
        </div>
      )}

      {/* Victory 100 Step 3 (8..21.2s): Message + tiny smirk slowly zooming to near fullscreen, held 10s */}
      {celebration.kind === 'victory100' && celebration.step === 3 && (
        <div
          key="victory-step-3"
          className="relative z-10 flex h-full w-full flex-col items-center justify-center overflow-hidden"
        >
          <p className="animate-modal-enter gameover-score-shadow relative z-20 max-w-5xl font-display text-[clamp(1.75rem,3.9vw,3.3rem)] font-black leading-[1.15] tracking-tight text-white lg:whitespace-nowrap">
            {VI_COPY.victory100Line}
          </p>

          <div
            className="animate-smirk-grow pointer-events-none relative z-10 -mt-2 text-[clamp(16rem,62vmin,44rem)] leading-none select-none drop-shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
            aria-label="biểu tượng cười nhếch mép"
          >
            😏
          </div>
        </div>
      )}
    </div>
  );
}
