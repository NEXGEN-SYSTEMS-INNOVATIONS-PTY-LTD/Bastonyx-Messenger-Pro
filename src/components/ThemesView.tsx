import { Check, Monitor, Palette, RotateCcw, Type } from 'lucide-react';
import {
  FONT_OPTIONS,
  type FontPreference,
} from '../lib/autonomousShield';
import {
  formatScreenClassLabel,
  type AdaptiveDisplayState,
  type DisplayDensityMode,
} from '../hooks/useAdaptiveDisplay';
import {
  DEFAULT_THEME_PRESET,
  QUICK_ACCENTS,
  THEME_PRESETS,
  getContrastRatio,
  getRelativeLuminance,
  isValidHexColor,
  type AppThemeColors,
} from '../lib/themes';

interface ThemesViewProps {
  themeColors: AppThemeColors;
  activePresetId: string | null;
  fontPref: FontPreference;
  display: AdaptiveDisplayState;
  onApplyPreset: (presetId: string) => void;
  onUpdateColors: (colors: AppThemeColors) => void;
  onUpdateFont: (pref: FontPreference) => void;
  onUpdateDensity: (mode: DisplayDensityMode) => void;
}

const COLOR_FIELDS: Array<{ key: keyof AppThemeColors; label: string }> = [
  { key: 'bg', label: 'Canvas Background' },
  { key: 'surface', label: 'Surface Panel' },
  { key: 'surfaceSubtle', label: 'Subtle Surface' },
  { key: 'border', label: 'Hairline Border' },
  { key: 'text', label: 'Primary Text' },
  { key: 'textMuted', label: 'Muted Metadata' },
  { key: 'accent', label: 'Accent Highlight' },
  { key: 'buttonBg', label: 'Primary Button' },
];

export default function ThemesView({
  themeColors,
  activePresetId,
  fontPref,
  display,
  onApplyPreset,
  onUpdateColors,
  onUpdateFont,
  onUpdateDensity,
}: ThemesViewProps) {
  const isDark = getRelativeLuminance(themeColors.bg) < 0.35;
  const textContrast = getContrastRatio(themeColors.text, themeColors.bg);
  const accentContrast = getContrastRatio(themeColors.accent, themeColors.surface);

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-app-border pb-5">
          <div>
            <h2 className="text-xl font-semibold text-app-ink">Appearance &amp; Display</h2>
            <p className="mt-1 text-sm text-app-muted">
              Switch dark or light workspaces, adjust display scaling, tune accent colors, and
              choose your preferred typeface.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onApplyPreset(DEFAULT_THEME_PRESET.id);
              onUpdateFont({ fontFamily: FONT_OPTIONS[0].value, fontSizePx: 14 });
              onUpdateDensity('auto');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-app-border bg-app-surface px-3.5 py-2 text-xs font-medium text-app-ink hover:border-app-accent-border whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
        </div>

        {/* Adaptive Display & Screen Scaling */}
        <section className="rounded-xl border border-app-border bg-app-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
              <Monitor className="h-4 w-4 text-app-accent" />
              <span>Display &amp; Auto-Scaling</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-app-muted tabular-nums">
              <span className="text-app-ink">{formatScreenClassLabel(display.screenClass)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {display.width}×{display.visualHeight}px
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{display.orientation}</span>
              <span aria-hidden="true">·</span>
              <span>{display.isTouch ? 'Touch Ergonomics' : 'Precision Pointer'}</span>
              {display.dpr > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{display.dpr}x HiDPI</span>
                </>
              )}
              {display.highContrast && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-app-accent">High Contrast</span>
                </>
              )}
            </div>
          </div>

          <p className="text-xs leading-relaxed text-app-muted">
            Bastonyx automatically detects your screen size, orientation, touch input, safe-area
            insets, and operating system contrast or motion settings. Keep Auto-Detect enabled or
            select a layout density below.
          </p>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                {
                  id: 'auto',
                  label: 'Auto-Detect',
                  note: `Active: ${display.effectiveDensity}`,
                },
                { id: 'compact', label: 'Compact', note: 'Tighter spacing' },
                { id: 'comfortable', label: 'Comfortable', note: 'Balanced layout' },
                { id: 'spacious', label: 'Spacious', note: 'Larger controls' },
              ] as const
            ).map((opt) => {
              const active = display.densityMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateDensity(opt.id)}
                  className={`flex flex-col items-start rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-app-accent-border bg-app-accent-soft text-app-accent'
                      : 'border-app-border bg-app-bg text-app-ink hover:border-app-accent-border'
                  }`}
                >
                  <span className="text-xs font-semibold">{opt.label}</span>
                  <span className="mt-0.5 text-[11px] capitalize text-app-muted">{opt.note}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Presets */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
            <Palette className="h-4 w-4 text-app-accent" />
            <span>Workspace Presets</span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {THEME_PRESETS.map((preset) => {
              const selected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset.id)}
                  className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-colors ${
                    selected
                      ? 'border-app-accent-border bg-app-accent-soft'
                      : 'border-app-border bg-app-surface hover:border-app-accent-border'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-app-ink">{preset.name}</span>
                      {selected && <Check className="h-4 w-4 text-app-accent" />}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-app-muted">{preset.tagline}</p>
                  </div>
                  <div className="mt-4 flex items-center gap-1.5">
                    {[
                      preset.colors.bg,
                      preset.colors.surface,
                      preset.colors.border,
                      preset.colors.accent,
                      preset.colors.buttonBg,
                    ].map((hex, i) => (
                      <span
                        key={i}
                        className="h-4 w-6 rounded border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Quick Accents & Contrast Check */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-app-border bg-app-surface p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-app-ink">Custom Palette Tokens</h3>
              <div className="flex items-center gap-1.5">
                {QUICK_ACCENTS.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() =>
                      onUpdateColors({
                        ...themeColors,
                        accent: isDark ? acc.accentDark : acc.accentLight,
                        buttonBg: isDark ? acc.buttonDark : acc.buttonLight,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-md border border-app-border bg-app-bg px-2.5 py-1 text-xs text-app-ink hover:border-app-accent-border"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: isDark ? acc.accentDark : acc.accentLight }}
                    />
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {COLOR_FIELDS.map(({ key, label }) => (
                <label
                  key={key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-app-border bg-app-bg px-3 py-2 text-xs"
                >
                  <span className="text-app-muted">{label}</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={isValidHexColor(themeColors[key]) ? themeColors[key] : '#090e17'}
                      onChange={(e) =>
                        onUpdateColors({ ...themeColors, [key]: e.target.value.toLowerCase() })
                      }
                      className="h-6 w-7 cursor-pointer rounded border border-app-border bg-transparent"
                    />
                    <span className="w-16 font-mono text-[11px] text-app-ink uppercase">
                      {themeColors[key]}
                    </span>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-app-border pt-3 font-mono text-xs text-app-muted tabular-nums">
              <span>
                Text / Canvas: {textContrast.toFixed(1)}:1{' '}
                {textContrast >= 4.5 ? '(WCAG AA pass)' : '(Low contrast)'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Accent / Surface: {accentContrast.toFixed(1)}:1{' '}
                {accentContrast >= 3 ? '(Readable)' : '(Low contrast)'}
              </span>
            </div>
          </div>

          {/* Typography */}
          <div className="space-y-4 rounded-xl border border-app-border bg-app-surface p-5 lg:col-span-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-app-ink">
              <Type className="h-4 w-4 text-app-accent" />
              <span>Typography</span>
            </div>

            <div className="space-y-1.5">
              {FONT_OPTIONS.map((opt) => {
                const active = fontPref.fontFamily === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onUpdateFont({ ...fontPref, fontFamily: opt.value })}
                    className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? 'border-app-accent-border bg-app-accent-soft text-app-accent'
                        : 'border-app-border bg-app-bg text-app-ink hover:border-app-accent-border'
                    }`}
                    style={{ fontFamily: opt.value }}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="h-4 w-4" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-2">
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-app-muted">Message Text Size</span>
                <span className="font-mono text-app-ink tabular-nums">{fontPref.fontSizePx}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={18}
                step={1}
                value={fontPref.fontSizePx}
                onChange={(e) =>
                  onUpdateFont({ ...fontPref, fontSizePx: Number(e.target.value) })
                }
                className="w-full accent-[var(--theme-accent)]"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
