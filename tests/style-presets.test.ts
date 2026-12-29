import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STYLE_PRESET,
  STYLE_PRESETS,
  STYLE_PRESET_KEY,
  cleanStylePreset,
  getStylePreset,
  isStylePresetId,
  stylePresetPatch,
  stylePreviewLine,
  styleToneHint,
} from '../src/lib/stylePresets';
import { THEMES } from '../src/lib/themes';
import { ORB_STYLES } from '../src/lib/orbs';
import { MOODS } from '../src/lib/moods';
import { VOICE_LANGS } from '../src/lib/voice/language';
import { buildSystemPrompt } from '../src/lib/ai/providers';
import { createInitialData, sanitizeHydrated } from '../src/store/state';

describe('clean-room look & voice style presets', () => {
  it('ships five valid presets with unique ids and Vani Classic as the default', () => {
    expect(STYLE_PRESETS).toHaveLength(5);
    expect(new Set(STYLE_PRESETS.map((p) => p.id)).size).toBe(5);
    expect(DEFAULT_STYLE_PRESET).toBe('classic');
    expect(getStylePreset('classic').name).toBe('Vani Classic');
    expect(getStylePreset('warm').name).toBe('Warm Companion');
    expect(getStylePreset('unknown').id).toBe('classic');
    expect(getStylePreset(undefined).id).toBe('classic');
    expect(isStylePresetId('warm')).toBe(true);
    expect(isStylePresetId('maya')).toBe(false);
    expect(isStylePresetId(42)).toBe(false);
  });

  it('every preset points at a real theme, orb style, mood, font and voice language', () => {
    const themeIds = THEMES.map((t) => t.id) as string[];
    const orbIds = ORB_STYLES.map((o) => o.id) as string[];
    const moodIds = MOODS.map((m) => m.id) as string[];
    const langs = VOICE_LANGS.map((l) => l.value);
    const fonts = ['grotesk', 'mono', 'system'];
    for (const preset of STYLE_PRESETS) {
      expect(themeIds).toContain(preset.theme);
      expect(orbIds).toContain(preset.orbStyle);
      expect(moodIds).toContain(preset.mood);
      expect(langs).toContain(preset.voiceLang);
      expect(fonts).toContain(preset.font);
      expect(preset.ttsRate).toBeGreaterThanOrEqual(0.6);
      expect(preset.ttsRate).toBeLessThanOrEqual(1.6);
      expect(preset.pitch).toBeGreaterThanOrEqual(0.6);
      expect(preset.pitch).toBeLessThanOrEqual(1.5);
      expect(preset.orbTint === null || /^#[0-9a-f]{6}$/i.test(preset.orbTint)).toBe(true);
      expect(preset.name.length).toBeGreaterThan(2);
      expect(preset.blurb.length).toBeGreaterThan(10);
      expect(stylePreviewLine(preset.id).length).toBeGreaterThan(10);
    }
    // The app UI never claims to be or use another assistant's brand.
    const copy = JSON.stringify(STYLE_PRESETS).toLowerCase();
    expect(copy).not.toContain('maya');
  });

  it('gives each non-classic preset its own reply tone and leaves classic on Vani defaults', () => {
    expect(styleToneHint('classic')).toBe('');
    expect(styleToneHint('nope')).toBe('');
    for (const preset of STYLE_PRESETS.filter((p) => p.id !== 'classic')) {
      expect(styleToneHint(preset.id)).toBe(preset.toneHint);
      expect(preset.toneHint.length).toBeGreaterThan(30);
      expect(preset.toneHint.toLowerCase()).not.toContain('maya');
    }
    // Different presets actually differ in voice/look.
    expect(STYLE_PRESETS.filter((p) => p.id !== 'classic').every((p) => p.ttsRate !== 1 || p.pitch !== 1 || p.theme !== 'frost')).toBe(true);
  });

  it('normalises stored ids and builds clamped apply patches', () => {
    expect(cleanStylePreset('warm')).toBe('warm');
    expect(cleanStylePreset('bogus')).toBe('classic');
    expect(cleanStylePreset(undefined)).toBe('classic');
    expect(cleanStylePreset(123)).toBe('classic');

    const warm = stylePresetPatch('warm');
    expect(warm.settings).toMatchObject({ theme: 'rosewood', orbStyle: 'nebula', orbTint: '#ff8fb8', mood: 'loving', ttsRate: 0.98, pitch: 1.12, autoSpeak: true });
    expect(warm.voiceLang).toBe('hi-IN');
    expect(warm.avatar3d).toBe(true);

    const pro = stylePresetPatch('pro');
    expect(pro.settings).toMatchObject({ theme: 'obsidian', font: 'mono', ttsRate: 1.08, pitch: 0.98 });
    expect(pro.voiceLang).toBe('en-IN');
    expect(pro.avatar3d).toBe(false);

    const classic = stylePresetPatch('classic');
    expect(classic.settings).toMatchObject({ theme: 'frost', orbStyle: 'nebula', orbTint: null, mood: 'chill', ttsRate: 1, pitch: 1 });
    expect(classic.avatar3d).toBe(false);
  });

  it('persists the preset id defensively through hydration and defaults to classic', () => {
    const base = createInitialData(1_000);
    expect(base.values[STYLE_PRESET_KEY]).toBe('classic');
    expect(sanitizeHydrated({ ...base, values: { ...base.values, [STYLE_PRESET_KEY]: 'drama' } }).values[STYLE_PRESET_KEY]).toBe('drama');
    expect(sanitizeHydrated({ ...base, values: { ...base.values, [STYLE_PRESET_KEY]: 'evil' } }).values[STYLE_PRESET_KEY]).toBe('classic');
    expect(sanitizeHydrated({ ...base, values: { ...base.values, [STYLE_PRESET_KEY]: 99 } }).values[STYLE_PRESET_KEY]).toBe('classic');
  });

  it('adds the companion style line to the system prompt only when the preset defines one', () => {
    const plain = buildSystemPrompt({ userName: 'Asha', moodHint: 'Calm, steady, easy-going' });
    expect(plain).not.toContain('Companion style:');
    const styled = buildSystemPrompt({
      userName: 'Asha',
      moodHint: 'Gentle, warm, a little protective',
      styleHint: styleToneHint('warm'),
    });
    expect(styled).toContain('Companion style: Be extra warm, expressive and playful');
    expect(styled).toContain('You are Vani');
    expect(styled).not.toContain('Maya');
    const blankish = buildSystemPrompt({ styleHint: styleToneHint('classic') });
    expect(blankish).not.toContain('Companion style:');
  });
});
