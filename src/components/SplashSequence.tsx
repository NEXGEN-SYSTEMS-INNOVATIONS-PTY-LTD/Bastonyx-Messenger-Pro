import { useEffect, useState } from 'react';
import { BRAND_LOGO_URL } from '../lib/brand';

interface SplashSequenceProps {
  onComplete: () => void;
}

type SplashStage = 'loading' | 'logo' | 'exiting';

const LOADING_DURATION_MS = 2200;
const LOGO_SPIN_DURATION_MS = 3400;
const EXIT_FADE_MS = 380;

function getLoadingCaption(progress: number): string {
  if (progress < 35) return 'Initializing P-384 Web Crypto primitives';
  if (progress < 72) return 'Preparing volatile in-memory vault';
  if (progress < 96) return 'Verifying local session integrity';
  return 'Ready';
}

export default function SplashSequence({ onComplete }: SplashSequenceProps) {
  const [stage, setStage] = useState<SplashStage>('loading');
  const [progress, setProgress] = useState(0);
  const [logoVisible, setLogoVisible] = useState(false);

  // Stage 1: Smooth eased loading bar (0% -> 100%)
  useEffect(() => {
    if (stage !== 'loading') return;

    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / LOADING_DURATION_MS);
      // Cubic ease-out for crisp, deliberate bar progression
      const eased = 1 - Math.pow(1 - t, 3);
      const nextPct = Math.round(eased * 100);
      setProgress(nextPct);

      if (t < 1) {
        frameId = window.requestAnimationFrame(tick);
      } else {
        setStage('logo');
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [stage]);

  // Stage 2: Full-screen slow-to-moderate spinning logo for ~3.4s, then transition to homepage
  useEffect(() => {
    if (stage !== 'logo') return;

    const revealTimer = window.setTimeout(() => setLogoVisible(true), 30);
    const exitTimer = window.setTimeout(() => {
      setStage('exiting');
    }, LOGO_SPIN_DURATION_MS);

    return () => {
      window.clearTimeout(revealTimer);
      window.clearTimeout(exitTimer);
    };
  }, [stage]);

  // Final smooth fade into the Bastonyx homepage
  useEffect(() => {
    if (stage !== 'exiting') return;
    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, EXIT_FADE_MS);
    return () => window.clearTimeout(doneTimer);
  }, [stage, onComplete]);

  return (
    <div
      className={`h-app-viewport pt-safe pb-safe px-safe fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-app-bg text-app-ink transition-opacity duration-300 ${
        stage === 'exiting' ? 'opacity-0' : 'opacity-100'
      }`}
      role="region"
      aria-label="Bastonyx launch sequence"
    >
      {/* Subtle obsidian-to-cobalt radial vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.11) 0%, rgba(37, 99, 235, 0.05) 36%, rgba(7, 11, 20, 0) 70%)',
        }}
        aria-hidden="true"
      />

      {stage === 'loading' ? (
        <div className="relative z-10 flex w-full max-w-md flex-col items-center px-6">
          <div className="mb-6 flex flex-col items-center gap-3.5 sm:mb-8 sm:gap-4">
            <img
              src={BRAND_LOGO_URL}
              alt="Bastonyx Messenger"
              className="rounded-2xl border border-app-accent-border/70 object-cover shadow-[0_0_28px_rgba(56,189,248,0.22)]"
              style={{
                width: 'clamp(4.5rem, 16vmin, 6.5rem)',
                height: 'clamp(4.5rem, 16vmin, 6.5rem)',
              }}
            />
            <span className="font-display text-xl font-bold tracking-tight text-app-ink sm:text-2xl">
              Bastonyx Messenger
            </span>
          </div>

          {/* Loading Progress Track */}
          <div className="w-full space-y-3">
            <div className="flex items-center justify-between gap-3 text-xs text-app-muted">
              <span className="truncate">{getLoadingCaption(progress)}</span>
              <span className="shrink-0 font-mono font-semibold text-app-accent tabular-nums">
                {progress}%
              </span>
            </div>

            <div
              className="h-2 w-full overflow-hidden rounded-full border border-app-border bg-app-surface"
              role="progressbar"
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Loading Bastonyx"
            >
              <div
                className="h-full origin-left rounded-full bg-gradient-to-r from-[#2563eb] via-[#38bdf8] to-[#7dd3fc] transition-transform duration-75"
                style={{ transform: `scaleX(${progress / 100})` }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`relative z-10 flex flex-col items-center justify-center px-6 transition-all duration-500 ${
            logoVisible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
          }`}
        >
          {/* Full-screen centered spinning main logo assembly scaled to screen vmin */}
          <div
            className="relative flex items-center justify-center"
            style={{
              width: 'clamp(14rem, 56vmin, 26rem)',
              height: 'clamp(14rem, 56vmin, 26rem)',
            }}
          >
            {/* Subtle outer orbital hairline ring */}
            <svg
              viewBox="0 0 400 400"
              className="animate-bastonyx-ring-reverse pointer-events-none absolute inset-0 h-full w-full opacity-55"
              fill="none"
              aria-hidden="true"
            >
              <circle
                cx="200"
                cy="200"
                r="192"
                stroke="#223354"
                strokeWidth="1.5"
                strokeDasharray="10 14"
              />
              <circle
                cx="200"
                cy="200"
                r="170"
                stroke="#38bdf8"
                strokeOpacity="0.28"
                strokeWidth="1"
              />
            </svg>

            {/* Primary Bastonyx Messenger Main Logo spinning at a slow-to-moderate speed */}
            <div
              className="animate-bastonyx-logo-spin relative overflow-hidden rounded-3xl border border-app-accent-border/80 bg-[#070b14] shadow-[0_0_48px_rgba(56,189,248,0.32)]"
              style={{
                width: 'clamp(10.5rem, 42vmin, 20rem)',
                height: 'clamp(10.5rem, 42vmin, 20rem)',
              }}
            >
              <img
                src={BRAND_LOGO_URL}
                alt="Bastonyx Messenger Logo"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="mt-5 text-center sm:mt-7">
            <div className="font-display text-xl font-bold tracking-tight text-app-ink sm:text-3xl">
              Bastonyx Messenger
            </div>
            <p className="mt-1 text-xs text-app-muted">
              End-to-End Encrypted · Memory-Only Workspace
            </p>
          </div>
        </div>
      )}

      {/* Subtle Skip Control with safe-area offset */}
      <button
        type="button"
        onClick={onComplete}
        className="fixed z-20 rounded-lg border border-app-border bg-app-surface px-3.5 py-2 text-xs font-medium text-app-muted transition-colors hover:border-app-accent-border hover:text-app-ink whitespace-nowrap"
        style={{
          right: 'calc(1.25rem + env(safe-area-inset-right, 0px))',
          bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
        }}
      >
        Skip intro
      </button>
    </div>
  );
}
