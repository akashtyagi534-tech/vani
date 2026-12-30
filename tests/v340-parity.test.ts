import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RELATIONSHIP_MODE,
  RELATIONSHIP_ALLOWED_COPY,
  RELATIONSHIP_MINOR_POLICY_COPY,
  RELATIONSHIP_MODES,
  VOICE_MODE_BLOCKED_REPLY,
  isMinorSafetyTrigger,
  isVoiceModeChangeBlocked,
  relationshipPromptBlock,
  resolveEffectiveRelationshipMode,
} from '../src/lib/relationshipMode';
import {
  EXTRA_PERSONA_PROFILES,
  MAYA_VOICE_PRESETS,
  VOICE_CHARACTER_TABS,
  VOICE_NORMAL_PROFILES,
  getVoiceNormalProfile,
} from '../src/lib/voice/mayaVoices';
import { runOfflineCommand } from '../src/lib/voice/offlineCommands';
import { DEFAULT_THEME, THEMES } from '../src/lib/themes';
import { createWebDriver, loadOptionalSecret, saveOptionalSecret } from '../src/lib/secrets';
import { runWebResearch } from '../src/lib/tools/webSearch';
import { buildSystemPrompt } from '../src/lib/ai/providers';
import { PAGES } from '../src/screens/settings/registry';

describe('v3.4.0 Maya Frost Parity — Relationship / Girlfriend Mode & Safety', () => {
  it('defaults to romantic babu-shona-jaanu style and exposes all 3 modes with safety copy', () => {
    expect(DEFAULT_RELATIONSHIP_MODE).toBe('romantic');
    expect(RELATIONSHIP_MODES.map((m) => m.id)).toEqual(['friendly', 'romantic', 'intense']);
    expect(RELATIONSHIP_ALLOWED_COPY).toContain('private parts');
    expect(RELATIONSHIP_MINOR_POLICY_COPY).toContain('18');
    const romanticPrompt = relationshipPromptBlock('romantic');
    expect(romanticPrompt).toContain('babu');
    expect(romanticPrompt).toContain('sona');
    expect(romanticPrompt).toContain('jaanu');
    expect(romanticPrompt).toContain('darling');
    expect(romanticPrompt).toContain('meri jaan');
    expect(romanticPrompt).toContain('shona');
    expect(romanticPrompt).toContain('Mera babu kya kar raha hai?');
    expect(romanticPrompt).toContain('Bolo Boss');
  });

  it('requires age confirmation for intense mode and locks to friendly on minor cues', () => {
    expect(resolveEffectiveRelationshipMode({ active: 'intense', ageConfirmed: false })).toBe('friendly');
    expect(resolveEffectiveRelationshipMode({ active: 'intense', ageConfirmed: true })).toBe('intense');
    expect(resolveEffectiveRelationshipMode({ active: 'romantic', ageConfirmed: true, minorLocked: true })).toBe('friendly');
    expect(resolveEffectiveRelationshipMode({ active: 'intense', ageConfirmed: true, minorLocked: true })).toBe('friendly');
  });

  it('detects minor safety cues in English and Hinglish', () => {
    expect(isMinorSafetyTrigger('she is 15 years old')).toBe(true);
    expect(isMinorSafetyTrigger('ek bachchi bol rahi hai')).toBe(true);
    expect(isMinorSafetyTrigger('school girl roleplay')).toBe(true);
    expect(isMinorSafetyTrigger('under 18')).toBe(true);
    expect(isMinorSafetyTrigger('aaj mausam kaisa hai dost')).toBe(false);
    expect(isMinorSafetyTrigger('25 year old friend')).toBe(false);
  });

  it('blocks voice/command attempts to switch Girlfriend Mode', async () => {
    expect(isVoiceModeChangeBlocked('girlfriend mode romantic karo')).toBe(true);
    expect(isVoiceModeChangeBlocked('switch to intense mode')).toBe(true);
    expect(isVoiceModeChangeBlocked('turn on 18+ mode')).toBe(true);
    expect(isVoiceModeChangeBlocked('battery status batao')).toBe(false);

    const out = await runOfflineCommand('girlfriend mode intense kar do', {
      agentEnabled: () => true,
      saveMemory: vi.fn(),
      addStudyCard: vi.fn(),
      device: {} as never,
    });
    expect(out.handled).toBe(true);
    expect(out.outcome?.ok).toBe(false);
    expect(out.outcome?.summary).toBe(VOICE_MODE_BLOCKED_REPLY);
  });

  it('injects non-explicit safety boundaries into buildSystemPrompt()', () => {
    const prompt = buildSystemPrompt({
      userName: 'Akash',
      relationshipHint: relationshipPromptBlock('intense'),
    });
    expect(prompt).toContain('deeply affectionate 18+ girlfriend-style persona');
    expect(prompt).toContain('Never use explicit pornographic language');
    expect(prompt).toContain('Never engage in romantic, flirtatious or intimate conversation involving minors');

    const locked = relationshipPromptBlock('intense', { minorLocked: true });
    expect(locked).toContain('Minor-safety lock is active');
  });
});

describe('v3.4.0 Voice Engine Picker & Maya Voices', () => {
  it('provides Swift, Soul (Thoda dheema) and Mind profiles with Gemini model mapping', () => {
    expect(VOICE_NORMAL_PROFILES.map((p) => p.id)).toEqual(['swift', 'soul', 'mind']);
    expect(getVoiceNormalProfile('soul').badge).toBe('Thoda dheema');
    expect(getVoiceNormalProfile('swift').geminiModel).toBe('gemini-2.5-flash');
    expect(getVoiceNormalProfile('mind').geminiModel).toBe('gemini-2.5-pro');
  });

  it('maps Maya Hinglish labels and clean-room Jarvis/Asur/Kaal TTS profiles', () => {
    const aoede = MAYA_VOICE_PRESETS.find((v) => v.id === 'maya_Aoede');
    expect(aoede?.styleLabel).toBe('Halki-phulki');
    expect(MAYA_VOICE_PRESETS.length).toBe(43);
    expect(VOICE_CHARACTER_TABS.map((t) => t.id)).toEqual(['maya', 'friday', 'venom', 'jarvis', 'asur', 'kaal']);
    expect(EXTRA_PERSONA_PROFILES.some((p) => p.group === 'jarvis')).toBe(true);
    expect(EXTRA_PERSONA_PROFILES.some((p) => p.group === 'asur')).toBe(true);
    expect(EXTRA_PERSONA_PROFILES.some((p) => p.group === 'kaal')).toBe(true);
  });
});

describe('v3.4.0 Frost Default Theme, Optional Keystore APIs & Settings Registry', () => {
  it('restores frost as default theme while keeping cyber available', () => {
    expect(DEFAULT_THEME).toBe('frost');
    expect(THEMES.some((t) => t.id === 'cyber')).toBe(true);
    expect(THEMES.length).toBe(12);
  });

  it('registers Advanced, Optional, Behaviour and Secret Settings pages', () => {
    const ids = PAGES.map((p) => p.id);
    expect(ids).toContain('advanced');
    expect(ids).toContain('optional');
    expect(ids).toContain('behaviour');
    expect(ids).toContain('secret');
    expect(PAGES.find((p) => p.id === 'secret')?.sub).toContain('Girlfriend mode');
  });

  it('stores optional keys via encrypted driver abstraction', async () => {
    const driver = createWebDriver();
    await saveOptionalSecret('tavily', 'tvly-test-123', driver);
    expect(await loadOptionalSecret('tavily', driver)).toBe('tvly-test-123');
    await saveOptionalSecret('tavily', '', driver);
    expect(await loadOptionalSecret('tavily', driver)).toBe('');
  });

  it('uses Tavily when key is supplied and falls back to Wikipedia/DDG on failure', async () => {
    const resTavily = await runWebResearch('Vani AI', {
      tavilyKey: 'tvly-demo',
      braveKey: '',
      transport: {
        kind: 'web',
        stream: async () => ({ status: 200, headers: {}, body: '' }),
        request: async () => ({
          status: 200,
          headers: {},
          body: JSON.stringify({
            results: [{ title: 'Vani Docs', content: 'Voice AI assistant', url: 'https://example.com/vani' }],
          }),
        }),
      },
    });
    expect(resTavily.ok).toBe(true);
    expect(resTavily.citations[0]?.source).toBe('tavily');

    const resFallback = await runWebResearch('OpenAI', {
      tavilyKey: 'tvly-bad',
      braveKey: '',
      transport: {
        kind: 'web',
        stream: async () => ({ status: 200, headers: {}, body: '' }),
        request: async (req) => {
          if (req.url.includes('tavily')) throw new Error('rate limited');
          if (req.url.includes('wikipedia')) {
            return {
              status: 200,
              headers: {},
              body: JSON.stringify(['OpenAI', ['OpenAI'], ['AI research org'], ['https://en.wikipedia.org/wiki/OpenAI']]),
            };
          }
          return { status: 404, headers: {}, body: '{}' };
        },
      },
    });
    expect(resFallback.ok).toBe(true);
    expect(resFallback.citations[0]?.source).toBe('wikipedia');
  });
});
