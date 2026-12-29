import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAYA_VOICE_PRESETS,
  VOICE_GUIDE_CLIPS,
  getMayaVoiceById,
  getVoiceGuideUrl,
} from '../src/lib/voice/mayaVoices';
import { GEMINI_FALLBACK_MODELS, PINNED_GEMINI_MODEL, defaultModel } from '../src/lib/ai/catalog';

const root = resolve(__dirname, '..');

describe('Maya v5.2.83 extracted voice pack & pinned Gemini model', () => {
  it('bundles all 43 real voice preview OGG files (13 Maya, 13 Friday, 17 Venom)', () => {
    expect(MAYA_VOICE_PRESETS).toHaveLength(43);
    expect(MAYA_VOICE_PRESETS.filter((v) => v.group === 'maya')).toHaveLength(13);
    expect(MAYA_VOICE_PRESETS.filter((v) => v.group === 'friday')).toHaveLength(13);
    expect(MAYA_VOICE_PRESETS.filter((v) => v.group === 'venom')).toHaveLength(17);
    for (const v of MAYA_VOICE_PRESETS) {
      const diskPath = resolve(root, 'public', v.url.replace(/^\.\//, ''));
      expect(existsSync(diskPath), `missing voice file ${diskPath}`).toBe(true);
    }
    expect(getMayaVoiceById('venom_Puck').pitch).toBeLessThan(1);
    expect(getMayaVoiceById('maya_Aoede').pitch).toBeGreaterThan(1);
  });

  it('bundles all 39 HI/EN/BN voice guidance OGG files', () => {
    let count = 0;
    for (const lang of ['hi', 'en', 'bn'] as const) {
      for (const clip of VOICE_GUIDE_CLIPS) {
        const url = getVoiceGuideUrl(lang, clip);
        const diskPath = resolve(root, 'public', url.replace(/^\.\//, ''));
        expect(existsSync(diskPath), `missing guide clip ${diskPath}`).toBe(true);
        count += 1;
      }
    }
    expect(count).toBe(39);
  });

  it('pins gemini-2.5-flash as the permanent default Gemini model', () => {
    expect(PINNED_GEMINI_MODEL).toBe('gemini-2.5-flash');
    expect(defaultModel('gemini')).toBe('gemini-2.5-flash');
    expect(GEMINI_FALLBACK_MODELS[0]).toBe('gemini-2.5-flash');
  });
});
