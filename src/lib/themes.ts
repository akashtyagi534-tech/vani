export type ThemeId =
  | 'cyber'
  | 'midnight'
  | 'obsidian'
  | 'abyss'
  | 'ember'
  | 'rosewood'
  | 'nocturne'
  | 'aurora'
  | 'cherry'
  | 'frost'
  | 'amethyst-glass'
  | 'daybreak';

export type ThemeMeta = {
  id: ThemeId;
  name: string;
  blurb: string;
  mode: 'dark' | 'light';
  /** preview colours used on swatches, mirrors the CSS tokens in index.css */
  swatch: [string, string, string];
  orb: [string, string, string];
};

export const THEMES: ThemeMeta[] = [
  { id: 'frost', name: 'Frost', blurb: 'Soft ice-blue neumorphic daylight theme — default Vani look.', mode: 'light', swatch: ['#e6eef8', '#f5f9ff', '#2e86f5'], orb: ['#3b82f6', '#06b6d4', '#60a5fa'] },
  { id: 'cyber', name: 'Cyber Vani', blurb: 'Neon blue & violet dark glass companion HUD.', mode: 'dark', swatch: ['#05091c', '#131d47', '#38bdf8'], orb: ['#38bdf8', '#a855f7', '#60a5fa'] },
  { id: 'amethyst-glass', name: 'Amethyst Glass', blurb: 'Deep purple, blue & cyan dark glass palette (MIT Color.kt).', mode: 'dark', swatch: ['#0a0a0f', '#1a1a2e', '#9c27b0'], orb: ['#9c27b0', '#2196f3', '#00bcd4'] },
  { id: 'midnight', name: 'Midnight', blurb: 'Deep navy night with a clean cyan pulse.', mode: 'dark', swatch: ['#070b14', '#0f1729', '#4cc9f0'], orb: ['#4cc9f0', '#7b61ff', '#22d3ee'] },
  { id: 'obsidian', name: 'Obsidian', blurb: 'Neutral graphite with an icy silver accent. Minimal and sharp.', mode: 'dark', swatch: ['#0a0b0d', '#15181d', '#e6edf3'], orb: ['#e6edf3', '#7dd3fc', '#94a3b8'] },
  { id: 'abyss', name: 'Abyss', blurb: 'Deep-sea teal and electric aqua. Cool, focused, quiet.', mode: 'dark', swatch: ['#031317', '#0a2a31', '#1ee3cf'], orb: ['#1ee3cf', '#38bdf8', '#0ea5a5'] },
  { id: 'ember', name: 'Ember', blurb: 'Warm carbon and amber glow for late-night sessions.', mode: 'dark', swatch: ['#120b08', '#22160f', '#ff9f43'], orb: ['#ffb347', '#ff5e3a', '#ffd166'] },
  { id: 'rosewood', name: 'Rosewood', blurb: 'Plum dusk softened with rose and lilac.', mode: 'dark', swatch: ['#150a11', '#26131f', '#ff6fa5'], orb: ['#ff6fa5', '#c084fc', '#ffb3d1'] },
  { id: 'nocturne', name: 'Nocturne', blurb: 'Indigo depth with a violet glow. Calm, warm, a little dreamy.', mode: 'dark', swatch: ['#0c0a1e', '#18153d', '#a78bfa'], orb: ['#a78bfa', '#6366f1', '#e879f9'] },
  { id: 'aurora', name: 'Aurora', blurb: 'Pine-dark green with mint and sky ribbons.', mode: 'dark', swatch: ['#051210', '#0c2923', '#5eead4'], orb: ['#5eead4', '#86efac', '#38bdf8'] },
  { id: 'cherry', name: 'Cherry Neon', blurb: 'Black cherry with a hot pink shock. Loud on purpose.', mode: 'dark', swatch: ['#14060f', '#250d1c', '#ff2d87'], orb: ['#ff2d87', '#ff6b6b', '#ff9ecd'] },
  { id: 'daybreak', name: 'Daybreak', blurb: 'Warm paper light with an ember-orange accent.', mode: 'light', swatch: ['#faf4ec', '#fffdf9', '#ea580c'], orb: ['#fb923c', '#f59e0b', '#f472b6'] },
];

export const THEME_IDS = THEMES.map((t) => t.id);
export const DEFAULT_THEME: ThemeId = 'frost';

export function getTheme(id: string | undefined | null): ThemeMeta {
  return THEMES.find((t) => t.id === id) ?? THEMES.find((t) => t.id === DEFAULT_THEME) ?? THEMES[0];
}

export function isThemeId(v: unknown): v is ThemeId {
  return typeof v === 'string' && (THEME_IDS as string[]).includes(v);
}

export function applyTheme(id: ThemeId) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', id);
  const meta = getTheme(id);
  const scheme = meta.mode === 'light' ? 'light' : 'dark';
  document.documentElement.style.colorScheme = scheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', meta.swatch[0]);
}

export type FontChoice = 'grotesk' | 'mono' | 'system';
export const FONTS: { id: FontChoice; name: string; blurb: string; css: string }[] = [
  { id: 'grotesk', name: 'Space Grotesk', blurb: 'Geometric, friendly, modern', css: "'Space Grotesk Variable', 'Space Grotesk', system-ui, sans-serif" },
  { id: 'mono', name: 'JetBrains Mono', blurb: 'Terminal-flavoured, technical', css: "'JetBrains Mono', ui-monospace, monospace" },
  { id: 'system', name: 'System', blurb: 'Your phone’s default font', css: "system-ui, -apple-system, 'Segoe UI', sans-serif" },
];

export function applyFont(choice: FontChoice) {
  if (typeof document === 'undefined') return;
  const f = FONTS.find((x) => x.id === choice) ?? FONTS[0];
  document.documentElement.style.setProperty('--font-ui', f.css);
}

export function applyScale(scale: number) {
  if (typeof document === 'undefined') return;
  const s = Math.min(1.25, Math.max(0.86, scale));
  document.documentElement.style.setProperty('--scale', String(s));
}

export function applyRadius(radius: number) {
  if (typeof document === 'undefined') return;
  const r = Math.min(28, Math.max(8, radius));
  document.documentElement.style.setProperty('--radius', `${r}px`);
  document.documentElement.style.setProperty('--radius-sm', `${Math.max(8, r - 8)}px`);
}

export function applyMotion(reduce: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-motion', reduce ? 'reduce' : 'full');
}

export function applyOrbTint(hex: string | null) {
  if (typeof document === 'undefined') return;
  if (!hex) document.documentElement.style.removeProperty('--orb-a');
  else document.documentElement.style.setProperty('--orb-a', hex);
}
