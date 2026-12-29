import { describe, expect, it } from 'vitest';
import { VOICE_LANGS, cleanVoiceLangPref, resolveVoiceLang } from '../src/lib/voice/language';
import { VOICE_GUIDE_COPY, evaluateVoiceSample, resolveGuideLang } from '../src/lib/voice/guardian';
import { OPEN_SOURCE_MODELS, EXCLUDED_PROPRIETARY_ASSETS, formatBytes } from '../src/lib/models/manager';
import { BUILTIN_MACROS, executeMacro, type MacroExecutor } from '../src/lib/macros/engine';
import { TOOLS } from '../src/lib/tools/registry';

function mockExecutor(overrides: Partial<MacroExecutor> = {}): MacroExecutor {
  return {
    isAccessibilityReady: async () => true,
    openApp: async () => true,
    tapText: async () => true,
    typeText: async () => true,
    readScreen: async () => 'Sample screen text: Generated image ready',
    goBack: async () => true,
    pressHome: async () => true,
    sleep: async () => {},
    ...overrides,
  };
}

describe('Voice Engine languages & Voice Guardian', () => {
  it('supports Hindi/Hinglish, English, and Bengali locales', () => {
    const vals = VOICE_LANGS.map((l) => l.value);
    expect(vals).toContain('hi-IN');
    expect(vals).toContain('en-IN');
    expect(vals).toContain('bn-IN');
    expect(vals).toContain('bn-BD');
    expect(cleanVoiceLangPref('bn-IN')).toBe('bn-IN');
    expect(resolveVoiceLang('bn-IN')).toBe('bn-IN');
    expect(resolveGuideLang('bn-IN')).toBe('bn');
    expect(resolveGuideLang('hi-IN')).toBe('hi');
    expect(resolveGuideLang('en-US')).toBe('en');
  });

  it('classifies speech quality accurately via RMS energy and provides EN/HI/BN copy', () => {
    expect(evaluateVoiceSample({ rmsValues: [0.02], durationMs: 300 }).verdict).toBe('too_short');
    expect(evaluateVoiceSample({ rmsValues: [0.01, 0.02, 0.03], durationMs: 1200 }).verdict).toBe('too_quiet');
    expect(evaluateVoiceSample({ rmsValues: [0.9, 0.99, 0.98], durationMs: 1200 }).verdict).toBe('too_loud');
    expect(evaluateVoiceSample({ rmsValues: [0.45, 0.48, 0.5], durationMs: 1500, noiseFloor: 0.44 }).verdict).toBe('noisy_background');
    expect(evaluateVoiceSample({ rmsValues: [0.08, 0.35, 0.55, 0.22], durationMs: 1500 }).verdict).toBe('ok');
    expect(VOICE_GUIDE_COPY.bn.too_quiet.length).toBeGreaterThan(5);
    expect(VOICE_GUIDE_COPY.hi.too_loud.length).toBeGreaterThan(5);
  });
});

describe('Open-source Model Manager', () => {
  it('pins verified official MIT/Apache-2.0 bundled models with real 64-char SHA-256 and HTTPS URLs', () => {
    expect(OPEN_SOURCE_MODELS).toHaveLength(11);
    const bundled = OPEN_SOURCE_MODELS.filter((m) => m.status === 'ready-native-runtime');
    expect(bundled).toHaveLength(5);
    for (const m of bundled) {
      expect(['MIT', 'Apache-2.0']).toContain(m.license);
      expect(m.url).toMatch(/^https:\/\//);
      expect(m.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(m.bytes).toBeGreaterThan(200_000);
    }
    const downloadable = OPEN_SOURCE_MODELS.filter((m) => m.status === 'downloadable');
    expect(downloadable).toHaveLength(6);
    for (const m of downloadable) {
      expect(['MIT', 'Apache-2.0']).toContain(m.license);
      expect(m.url).toMatch(/^https:\/\//);
      expect(m.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(m.bytes).toBeGreaterThan(10_000_000);
    }
    expect(EXCLUDED_PROPRIETARY_ASSETS.length).toBeGreaterThanOrEqual(5);
    expect(formatBytes(2_204_103)).toBe('2.10 MB');
  });
});

describe('Macro Engine & Recovery Tools', () => {
  it('blocks macros cleanly when AccessibilityService is disabled', async () => {
    const res = await executeMacro(
      BUILTIN_MACROS[0],
      { prompt: 'sunset' },
      mockExecutor({ isAccessibilityReady: async () => false }),
    );
    expect(res.ok).toBe(false);
    expect(res.summary).toContain('Accessibility');
  });

  it('executes built-in macro steps, skips optional missing labels, and returns screen text', async () => {
    const tapped: string[] = [];
    const typed: string[] = [];
    const res = await executeMacro(
      BUILTIN_MACROS[0],
      { prompt: 'neon mountain' },
      mockExecutor({
        tapText: async (label) => {
          tapped.push(label);
          return label !== 'New chat';
        },
        typeText: async (txt) => {
          typed.push(txt);
          return true;
        },
      }),
    );
    expect(res.ok).toBe(true);
    expect(tapped).toContain('New chat');
    expect(tapped).toContain('Send');
    expect(typed[0]).toContain('neon mountain');
    expect(res.screenText).toContain('Generated image ready');
  });

  it('stops on required failing step and exposes all recovery tools in registry', async () => {
    const fail = await executeMacro(
      BUILTIN_MACROS[0],
      { prompt: 'test' },
      mockExecutor({ openApp: async () => false }),
    );
    expect(fail.ok).toBe(false);
    expect(fail.logs[0].tool).toBe('open_app_by_name');

    const names = TOOLS.map((t) => t.name);
    for (const req of ['list_macros', 'run_macro', 'read_screen', 'read_notifications', 'set_flashlight', 'set_alarm', 'set_timer', 'share_text']) {
      expect(names).toContain(req);
    }
  });
});
