import { useEffect, useState } from 'react';

export type ScreenClass =
  | 'mobile-compact'
  | 'mobile'
  | 'tablet'
  | 'desktop'
  | 'ultrawide';

export type DisplayDensityMode = 'auto' | 'compact' | 'comfortable' | 'spacious';

export interface AdaptiveDisplayState {
  width: number;
  height: number;
  visualHeight: number;
  screenClass: ScreenClass;
  orientation: 'portrait' | 'landscape';
  isShortLandscape: boolean;
  isTouch: boolean;
  dpr: number;
  keyboardOpen: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  standalonePwa: boolean;
  densityMode: DisplayDensityMode;
  effectiveDensity: 'compact' | 'comfortable' | 'spacious';
}

export const DENSITY_STORAGE_KEY = 'bastonyx_display_density_v1';

export function loadDisplayDensityPreference(): DisplayDensityMode {
  try {
    const raw = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'compact' || raw === 'comfortable' || raw === 'spacious') {
      return raw;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'auto';
}

export function saveDisplayDensityPreference(mode: DisplayDensityMode): void {
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, mode);
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export function clearDisplayDensityPreference(): void {
  try {
    window.localStorage.removeItem(DENSITY_STORAGE_KEY);
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

function classifyScreen(width: number): ScreenClass {
  if (width < 480) return 'mobile-compact';
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  if (width < 1536) return 'desktop';
  return 'ultrawide';
}

function resolveEffectiveDensity(
  mode: DisplayDensityMode,
  screenClass: ScreenClass,
  isTouch: boolean,
  isShortLandscape: boolean
): 'compact' | 'comfortable' | 'spacious' {
  if (mode !== 'auto') return mode;
  if (isShortLandscape) return 'compact';
  if (screenClass === 'ultrawide') return 'spacious';
  if (screenClass === 'mobile-compact' && !isTouch) return 'compact';
  return 'comfortable';
}

function readAdaptiveDisplay(densityMode: DisplayDensityMode): AdaptiveDisplayState {
  if (typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      visualHeight: 900,
      screenClass: 'desktop',
      orientation: 'landscape',
      isShortLandscape: false,
      isTouch: false,
      dpr: 1,
      keyboardOpen: false,
      reducedMotion: false,
      highContrast: false,
      standalonePwa: false,
      densityMode,
      effectiveDensity: 'comfortable',
    };
  }

  const width = Math.max(320, Math.round(window.innerWidth));
  const height = Math.max(320, Math.round(window.innerHeight));
  const vv = window.visualViewport;
  const visualHeight = vv ? Math.round(vv.height) : height;

  const screenClass = classifyScreen(width);
  const orientation: 'portrait' | 'landscape' = width >= height ? 'landscape' : 'portrait';
  const isShortLandscape = orientation === 'landscape' && visualHeight < 520;

  const isTouch =
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(hover: none)').matches ||
    navigator.maxTouchPoints > 0;

  // Detect on-screen virtual keyboard when visualViewport shrinks substantially on touch/mobile
  const keyboardOpen =
    (isTouch || width < 1024) && vv !== null && vv !== undefined && height - visualHeight > 130;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const highContrast =
    window.matchMedia('(prefers-contrast: more)').matches ||
    window.matchMedia('(forced-colors: active)').matches;

  const standalonePwa =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

  const dpr = Math.min(4, Math.max(1, Number((window.devicePixelRatio || 1).toFixed(2))));
  const effectiveDensity = resolveEffectiveDensity(
    densityMode,
    screenClass,
    isTouch,
    isShortLandscape
  );

  return {
    width,
    height,
    visualHeight,
    screenClass,
    orientation,
    isShortLandscape,
    isTouch,
    dpr,
    keyboardOpen,
    reducedMotion,
    highContrast,
    standalonePwa,
    densityMode,
    effectiveDensity,
  };
}

function applyAdaptiveDisplayToDom(state: AdaptiveDisplayState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  root.dataset.screen = state.screenClass;
  root.dataset.orientation = state.orientation;
  root.dataset.shortLandscape = String(state.isShortLandscape);
  root.dataset.pointer = state.isTouch ? 'touch' : 'fine';
  root.dataset.density = state.effectiveDensity;
  root.dataset.contrast = state.highContrast ? 'more' : 'normal';
  root.dataset.reducedMotion = String(state.reducedMotion);
  root.dataset.displayMode = state.standalonePwa ? 'standalone' : 'browser';
  root.dataset.keyboard = state.keyboardOpen ? 'open' : 'closed';

  // Live dynamic viewport height so mobile browser bars and virtual keyboards never clip layouts
  root.style.setProperty('--app-dvh', `${state.visualHeight}px`);

  // Fluid layout proportions scaled to the detected display class & density
  const sidebarWidth =
    state.screenClass === 'tablet'
      ? '216px'
      : state.screenClass === 'ultrawide'
        ? state.effectiveDensity === 'compact'
          ? '240px'
          : '276px'
        : state.effectiveDensity === 'compact'
          ? '224px'
          : '248px';

  const threadListWidth =
    state.screenClass === 'tablet'
      ? '268px'
      : state.screenClass === 'ultrawide'
        ? state.effectiveDensity === 'compact'
          ? '328px'
          : '372px'
        : state.effectiveDensity === 'compact'
          ? '296px'
          : '328px';

  const contentMax = state.screenClass === 'ultrawide' ? '1440px' : '1280px';
  const touchMin = state.isTouch
    ? state.effectiveDensity === 'spacious'
      ? '48px'
      : '44px'
    : state.effectiveDensity === 'compact'
      ? '34px'
      : '38px';

  // Subtle root UI scale adjustment for compact/spacious density and ultrawide/HiDPI displays
  const uiScale =
    state.effectiveDensity === 'compact'
      ? state.width < 380
        ? '0.94'
        : '0.96'
      : state.effectiveDensity === 'spacious'
        ? '1.05'
        : state.width < 360
          ? '0.94'
          : state.screenClass === 'ultrawide'
            ? '1.04'
            : '1';

  root.style.setProperty('--app-sidebar-w', sidebarWidth);
  root.style.setProperty('--app-thread-list-w', threadListWidth);
  root.style.setProperty('--app-content-max', contentMax);
  root.style.setProperty('--app-touch-min', touchMin);
  root.style.setProperty('--app-ui-scale', uiScale);
}

export function useAdaptiveDisplay(densityMode: DisplayDensityMode): AdaptiveDisplayState {
  const [display, setDisplay] = useState<AdaptiveDisplayState>(() =>
    readAdaptiveDisplay(densityMode)
  );

  useEffect(() => {
    let rafId = 0;

    const sync = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const next = readAdaptiveDisplay(densityMode);
        applyAdaptiveDisplayToDom(next);
        setDisplay((prev) => {
          if (
            prev.width === next.width &&
            prev.height === next.height &&
            prev.visualHeight === next.visualHeight &&
            prev.screenClass === next.screenClass &&
            prev.orientation === next.orientation &&
            prev.isShortLandscape === next.isShortLandscape &&
            prev.isTouch === next.isTouch &&
            prev.dpr === next.dpr &&
            prev.keyboardOpen === next.keyboardOpen &&
            prev.reducedMotion === next.reducedMotion &&
            prev.highContrast === next.highContrast &&
            prev.standalonePwa === next.standalonePwa &&
            prev.densityMode === next.densityMode &&
            prev.effectiveDensity === next.effectiveDensity
          ) {
            return prev;
          }
          return next;
        });
      });
    };

    // Apply immediately on mount and whenever densityMode changes
    const initial = readAdaptiveDisplay(densityMode);
    applyAdaptiveDisplayToDom(initial);
    setDisplay(initial);

    window.addEventListener('resize', sync, { passive: true });
    window.addEventListener('orientationchange', sync, { passive: true });

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', sync, { passive: true });
      vv.addEventListener('scroll', sync, { passive: true });
    }

    const mediaQueries = [
      window.matchMedia('(pointer: coarse)'),
      window.matchMedia('(hover: none)'),
      window.matchMedia('(prefers-reduced-motion: reduce)'),
      window.matchMedia('(prefers-contrast: more)'),
      window.matchMedia('(forced-colors: active)'),
      window.matchMedia('(display-mode: standalone)'),
    ];

    for (const mq of mediaQueries) {
      mq.addEventListener?.('change', sync);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      if (vv) {
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      }
      for (const mq of mediaQueries) {
        mq.removeEventListener?.('change', sync);
      }
    };
  }, [densityMode]);

  return display;
}

export function formatScreenClassLabel(screenClass: ScreenClass): string {
  switch (screenClass) {
    case 'mobile-compact':
      return 'Compact Phone';
    case 'mobile':
      return 'Mobile';
    case 'tablet':
      return 'Tablet';
    case 'desktop':
      return 'Desktop';
    case 'ultrawide':
      return 'Ultrawide Display';
  }
}
