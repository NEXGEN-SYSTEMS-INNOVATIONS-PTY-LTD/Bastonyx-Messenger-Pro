export interface AppThemeColors {
  bg: string;
  surface: string;
  surfaceSubtle: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  buttonBg: string;
}

export interface AppThemePreset {
  id: string;
  name: string;
  tagline: string;
  isDark: boolean;
  isDefault?: boolean;
  colors: AppThemeColors;
}

export interface QuickAccentOption {
  id: 'green' | 'blue' | 'red' | 'yellow';
  label: string;
  accentDark: string;
  buttonDark: string;
  accentLight: string;
  buttonLight: string;
}

export const QUICK_ACCENTS: QuickAccentOption[] = [
  {
    id: 'blue',
    label: 'Bright Blue',
    accentDark: '#38bdf8',
    buttonDark: '#2563eb',
    accentLight: '#1d4ed8',
    buttonLight: '#2563eb',
  },
  {
    id: 'green',
    label: 'Green',
    accentDark: '#34d399',
    buttonDark: '#10b981',
    accentLight: '#047857',
    buttonLight: '#059669',
  },
  {
    id: 'red',
    label: 'Red',
    accentDark: '#f87171',
    buttonDark: '#dc2626',
    accentLight: '#b91c1c',
    buttonLight: '#dc2626',
  },
  {
    id: 'yellow',
    label: 'Yellow',
    accentDark: '#facc15',
    buttonDark: '#eab308',
    accentLight: '#a16207',
    buttonLight: '#ca8a04',
  },
];

export const THEME_PRESETS: AppThemePreset[] = [
  {
    id: 'default-dark-blue',
    name: 'Default Dark · Bright Blue',
    tagline: 'Deep obsidian dark background with highlighted bright electric blue accents',
    isDark: true,
    isDefault: true,
    colors: {
      bg: '#070b14',
      surface: '#0e1525',
      surfaceSubtle: '#152038',
      border: '#223354',
      text: '#f1f5f9',
      textMuted: '#94a3b8',
      accent: '#38bdf8',
      buttonBg: '#2563eb',
    },
  },
  {
    id: 'dark-green',
    name: 'Obsidian · Green',
    tagline: 'Deep obsidian slate with emerald green menu & header fonts',
    isDark: true,
    colors: {
      bg: '#090e17',
      surface: '#101725',
      surfaceSubtle: '#162033',
      border: '#233047',
      text: '#f1f5f9',
      textMuted: '#94a3b8',
      accent: '#34d399',
      buttonBg: '#10b981',
    },
  },
  {
    id: 'dark-red',
    name: 'Carbon · Red',
    tagline: 'Charcoal matte surface with bold crimson red header & menu type',
    isDark: true,
    colors: {
      bg: '#0f0b0d',
      surface: '#181215',
      surfaceSubtle: '#221a1e',
      border: '#35272d',
      text: '#f8fafc',
      textMuted: '#a89ba2',
      accent: '#f87171',
      buttonBg: '#dc2626',
    },
  },
  {
    id: 'dark-yellow',
    name: 'Graphite · Yellow',
    tagline: 'Neutral dark graphite with high-clarity amber yellow accents',
    isDark: true,
    colors: {
      bg: '#0d0e11',
      surface: '#15171c',
      surfaceSubtle: '#1e2128',
      border: '#2e333d',
      text: '#f8fafc',
      textMuted: '#9ca3af',
      accent: '#facc15',
      buttonBg: '#eab308',
    },
  },
  {
    id: 'light-slate-blue',
    name: 'Crisp Light · Blue',
    tagline: 'Clean bright workspace with cool slate borders and cobalt accents',
    isDark: false,
    colors: {
      bg: '#ffffff',
      surface: '#f8fafc',
      surfaceSubtle: '#f1f5f9',
      border: '#e2e8f0',
      text: '#0f172a',
      textMuted: '#475569',
      accent: '#1d4ed8',
      buttonBg: '#0f172a',
    },
  },
  {
    id: 'light-paper-green',
    name: 'Editorial Light · Green',
    tagline: 'Soft mineral canvas with forest emerald menu & header fonts',
    isDark: false,
    colors: {
      bg: '#fcfdfc',
      surface: '#f4f7f5',
      surfaceSubtle: '#eaf0ec',
      border: '#d6e2da',
      text: '#0f1f17',
      textMuted: '#4b6356',
      accent: '#047857',
      buttonBg: '#065f46',
    },
  },
];

export const DEFAULT_THEME_PRESET = THEME_PRESETS[0];

export function isValidHexColor(val: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = isValidHexColor(hex) ? hex.trim().slice(1) : '090e17';
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getReadableForeground(bgHex: string): string {
  const lum = getRelativeLuminance(bgHex);
  return lum > 0.42 ? '#090e17' : '#ffffff';
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function applyThemeToDocument(colors: AppThemeColors): void {
  const root = document.documentElement;
  const isDark = getRelativeLuminance(colors.bg) < 0.35;

  root.classList.toggle('dark', isDark);
  root.style.colorScheme = isDark ? 'dark' : 'light';

  root.style.setProperty('--theme-bg', colors.bg);
  root.style.setProperty('--theme-surface', colors.surface);
  root.style.setProperty('--theme-surface-subtle', colors.surfaceSubtle);
  root.style.setProperty('--theme-border', colors.border);
  root.style.setProperty('--theme-text', colors.text);
  root.style.setProperty('--theme-text-muted', colors.textMuted);
  root.style.setProperty('--theme-accent', colors.accent);
  root.style.setProperty('--theme-accent-soft', hexWithAlpha(colors.accent, isDark ? 0.16 : 0.1));
  root.style.setProperty('--theme-accent-border', hexWithAlpha(colors.accent, isDark ? 0.4 : 0.28));
  root.style.setProperty('--theme-btn-bg', colors.buttonBg);
  root.style.setProperty('--theme-btn-fg', getReadableForeground(colors.buttonBg));
}
