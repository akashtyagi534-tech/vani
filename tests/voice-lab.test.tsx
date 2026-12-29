// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProvider } from '../src/store/AppStore';
import { VoiceLabScreen } from '../src/screens/VoiceLabScreen';
import {
  MAX_SCRIPT_CHARS,
  VOICE_LAB_MODELS,
  VOICE_LAB_STORAGE_KEY,
  VoiceLabError,
  addVoiceReference,
  assessAndroidDevice,
  cleanVoiceName,
  deleteVoiceReference,
  detectScriptPreference,
  generateWithVoiceLab,
  joinWavBuffers,
  loadVoiceLibrary,
  modelEngineCode,
  pieceCharsFor,
  recommendForHost,
  renameVoiceReference,
  safeDownloadName,
  speaksLanguage,
  splitScript,
  validateReferenceWav,
} from '../src/lib/voiceLab';
import type { TtsEngine } from '../src/lib/voice/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makePcm16Wav(seconds: number, sampleRate = 16000, channels = 1): Uint8Array {
  const frames = Math.round(seconds * sampleRate);
  const dataLen = frames * channels * 2;
  const buf = new Uint8Array(44 + dataLen);
  const view = new DataView(buf.buffer);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, 36 + dataLen, true);
  buf.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  buf.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  buf.set([0x64, 0x61, 0x74, 0x61], 36); // data
  view.setUint32(40, dataLen, true);
  return buf;
}

function makeFakeTtsEngine(kind: TtsEngine['kind'] = 'native') {
  const speak = vi.fn().mockResolvedValue(undefined);
  const engine: TtsEngine = {
    kind,
    init: vi.fn().mockResolvedValue({ ready: true, voices: [] }),
    listVoices: vi.fn().mockResolvedValue([]),
    speak,
    stop: vi.fn().mockResolvedValue(undefined),
    subscribe: vi.fn().mockReturnValue(() => undefined),
  };
  return { engine, speak };
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Voice Lab catalog & language matrix', () => {
  it('keeps wake-word separation and exact non-commercial flag on OmniVoice', () => {
    expect(VOICE_LAB_MODELS.chatterbox.nonCommercial).toBe(false);
    expect(VOICE_LAB_MODELS.voxcpm2.nonCommercial).toBe(false);
    expect(VOICE_LAB_MODELS.omnivoice.nonCommercial).toBe(true);
    expect(VOICE_LAB_MODELS.chatterbox.isWakeWordModel).toBe(false);
    expect(VOICE_LAB_MODELS.voxcpm2.isWakeWordModel).toBe(false);
    expect(VOICE_LAB_MODELS.omnivoice.isWakeWordModel).toBe(false);
    expect(VOICE_LAB_MODELS.chatterbox.primaryArtifact.sizeBytes).toBe(2_088_393_668);
    expect(VOICE_LAB_MODELS.voxcpm2.primaryArtifact.sizeBytes).toBe(2_955_000_480);
  });

  it('routes Hindi, Hinglish, English, and regional Indian languages accurately', () => {
    expect(speaksLanguage('chatterbox', 'hi')).toBe(true);
    expect(speaksLanguage('chatterbox', 'bn')).toBe(false);
    expect(speaksLanguage('voxcpm2', 'ja')).toBe(true);
    expect(speaksLanguage('chatterbox', 'ja')).toBe(false);
    expect(speaksLanguage('omnivoice', 'bn')).toBe(true);
    expect(modelEngineCode('omnivoice', 'ar')).toBe('arb');
    expect(modelEngineCode('omnivoice', 'tl')).toBe('fil');
    expect(modelEngineCode('voxcpm2', 'ar')).toBe('ar');

    expect(detectScriptPreference('नमस्ते दुनिया', 'hi').suggestedModel).toBe('chatterbox');
    expect(detectScriptPreference('Namaste duniya', 'hi').suggestedModel).toBe('voxcpm2');
    expect(detectScriptPreference('Hello world', 'en').mode).toBe('en');
    expect(detectScriptPreference('নমস্কার', 'bn').suggestedModel).toBe('omnivoice');
  });
});

describe('Voice Lab script splitting & WAV utilities', () => {
  it('splits Devanagari danda sentences and enforces dense-script 70-char cap', () => {
    const hindi = 'पहला वाक्य यहाँ खत्म होता है। दूसरा वाक्य भी यहीं है॥ तीसरा वाक्य!';
    expect(splitScript(hindi, 40).length).toBeGreaterThanOrEqual(2);
    expect(pieceCharsFor('ja')).toBe(70);
    expect(pieceCharsFor('hi')).toBe(250);
    const longJa = 'あ'.repeat(160);
    const jaChunks = splitScript(longJa, pieceCharsFor('ja'));
    expect(jaChunks.every((c) => c.length <= 70)).toBe(true);
    expect(jaChunks.length).toBeGreaterThanOrEqual(3);
  });

  it('preserves Devanagari matras in download filenames', () => {
    const name = safeDownloadName('नमस्ते! मेरी आवाज़ कैसी है?', '20261229-abcdef');
    expect(name).toContain('नमस्ते');
    expect(name).toContain('मेरी');
    expect(name.endsWith('-abcdef.wav')).toBe(true);
  });

  it('joins matching PCM16 WAV chunks with silence gap and rejects format mismatches', () => {
    const a = makePcm16Wav(1.0, 16000, 1);
    const b = makePcm16Wav(0.5, 16000, 1);
    const joined = joinWavBuffers([a, b], 0.25);
    expect(joined.sampleRate).toBe(16000);
    expect(joined.durationSeconds).toBeCloseTo(1.75, 2);

    const mismatch = makePcm16Wav(0.5, 24000, 1);
    expect(() => joinWavBuffers([a, mismatch])).toThrow(/format/i);
  });
});

describe('Voice Lab hardware recommender & Android honesty check', () => {
  it('picks VoxCPM2 on strong CUDA GPU, Chatterbox on CPU 8 GB, none on 4 GB', () => {
    const rtx = recommendForHost({
      ramGb: 32,
      diskFreeGb: 50,
      gpus: [{ vendor: 'nvidia', name: 'RTX 5060 Ti', vramGb: 16 }],
    });
    expect(rtx.device).toBe('cuda');
    expect(rtx.pick).toBe('voxcpm2');

    const cpu8 = recommendForHost({ ramGb: 8, diskFreeGb: 20, gpus: [] });
    expect(cpu8.device).toBe('cpu');
    expect(cpu8.pick).toBe('chatterbox');

    const tiny = recommendForHost({ ramGb: 4, diskFreeGb: 2, gpus: [] });
    expect(tiny.pick).toBeNull();
    expect(tiny.notes.length).toBeGreaterThanOrEqual(2);
  });

  it('reports PC-bridge-only honestly on Android', () => {
    const noBridge = assessAndroidDevice({ hasPcBridge: false, hasPiperOfflinePack: true });
    expect(noBridge.canRunDesktopModelsLocally).toBe(false);
    expect(noBridge.recommendedPhoneMode).toBe('vani-piper-offline');

    const sysOnly = assessAndroidDevice({ hasPcBridge: false, hasPiperOfflinePack: false });
    expect(sysOnly.recommendedPhoneMode).toBe('android-system-tts');

    const withBridge = assessAndroidDevice({ hasPcBridge: true });
    expect(withBridge.recommendedPhoneMode).toBe('hunter-pc-bridge');
  });
});

describe('Voice Lab consented voice library', () => {
  it('enforces explicit consent, WAV duration 3–30s, name cleanup, and isolated storage key', () => {
    expect(cleanVoiceName('  <b>Riya\nVoice</b>  ')).toBe('bRiyaVoice/b');
    expect(validateReferenceWav(makePcm16Wav(1.5)).ok).toBe(false);
    expect(validateReferenceWav(makePcm16Wav(35)).ok).toBe(false);
    expect(validateReferenceWav(makePcm16Wav(5)).ok).toBe(true);

    expect(() =>
      addVoiceReference({ name: 'Test', wavBytes: makePcm16Wav(5), consentConfirmed: false }),
    ).toThrow(/consent/i);

    const added = addVoiceReference({
      name: 'Narrator',
      wavBytes: makePcm16Wav(6),
      consentConfirmed: true,
    });
    expect(localStorage.getItem(VOICE_LAB_STORAGE_KEY)).toContain('Narrator');
    expect(loadVoiceLibrary().length).toBe(1);

    renameVoiceReference(added.id, 'Hindi Lead');
    expect(loadVoiceLibrary()[0].name).toBe('Hindi Lead');

    deleteVoiceReference(added.id);
    expect(loadVoiceLibrary().length).toBe(0);
  });
});

describe('Voice Lab inference orchestrator', () => {
  it('blocks OmniVoice without explicit non-commercial opt-in and rejects incompatible languages', async () => {
    await expect(
      generateWithVoiceLab({ text: 'नमस्ते', modelId: 'omnivoice', language: 'bn' }),
    ).rejects.toMatchObject({ code: 'license_blocked' });

    await expect(
      generateWithVoiceLab({ text: 'Hello', modelId: 'chatterbox', language: 'bn' }),
    ).rejects.toMatchObject({ code: 'unsupported_language' });

    await expect(
      generateWithVoiceLab({ text: 'a'.repeat(MAX_SCRIPT_CHARS + 1), modelId: 'voxcpm2', language: 'en' }),
    ).rejects.toMatchObject({ code: 'script_too_long' });
  });

  it('falls back transparently to Vani Piper/System TTS when no PC bridge URL is set', async () => {
    const fake = makeFakeTtsEngine('native');
    const result = await generateWithVoiceLab({
      text: 'Namaste, kaise ho?',
      modelId: 'voxcpm2',
      language: 'hi',
      fallbackEngine: fake.engine,
    });
    expect(result.backendUsed).toBe('vani-piper-or-system');
    if (result.backendUsed === 'vani-piper-or-system') {
      expect(result.locale).toBe('hi-IN');
    }
    expect(fake.speak).toHaveBeenCalledTimes(1);
  });

  it('chunks, calls PC bridge async job API, joins returned WAVs, and warns on LAN HTTP', async () => {
    const partWav = makePcm16Wav(1.0, 16000, 1);
    const seenUrls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      seenUrls.push(url);
      if (url.endsWith('/api/generate')) {
        return new Response(JSON.stringify({ job: 'job-1' }), { status: 200 });
      }
      if (url.endsWith('/api/jobs')) {
        return new Response(
          JSON.stringify({ jobs: [{ id: 'job-1', status: 'done', result: { clip: { id: 'clip-123456' } } }] }),
          { status: 200 },
        );
      }
      if (url.includes('/media/clip/clip-123456.wav')) {
        return new Response(new Uint8Array(partWav), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const longScript = `${'A'.repeat(180)}. ${'B'.repeat(180)}.`;
    const result = await generateWithVoiceLab({
      text: longScript,
      modelId: 'voxcpm2',
      language: 'en',
      pcBridgeUrl: 'http://192.168.1.50:8443',
      pollIntervalMs: 10,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.backendUsed).toBe('hunter-pc-bridge');
    if (result.backendUsed === 'hunter-pc-bridge') {
      expect(result.chunks).toBe(2);
      expect(result.durationSeconds).toBeCloseTo(2.3, 1);
      expect(result.cleartextWarning).toContain('HTTPS');
    }
    expect(seenUrls.filter((u) => u.endsWith('/api/generate')).length).toBe(2);
  });

  it('falls back to Vani TTS if PC bridge errors with auto-fallback enabled', async () => {
    const fake = makeFakeTtsEngine('native');
    const fetchMock = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const result = await generateWithVoiceLab({
      text: 'Hello Vani',
      modelId: 'voxcpm2',
      language: 'en',
      pcBridgeUrl: 'https://pc.example.local:8443',
      fetchImpl: fetchMock as unknown as typeof fetch,
      fallbackEngine: fake.engine,
    });
    expect(result.backendUsed).toBe('vani-piper-or-system');
    expect(fake.speak).toHaveBeenCalledTimes(1);

    await expect(
      generateWithVoiceLab({
        text: 'Hello Vani',
        modelId: 'voxcpm2',
        language: 'en',
        pcBridgeUrl: 'https://pc.example.local:8443',
        autoFallbackToVaniTts: false,
        fetchImpl: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toBeInstanceOf(VoiceLabError);
  });
});

describe('VoiceLabScreen UI', () => {
  it('renders separation banner, locked OmniVoice gate, and PC-bridge-only badges', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => {
      root.render(
        <AppProvider>
          <VoiceLabScreen />
        </AppProvider>,
      );
    });
    const text = host.textContent || '';
    expect(text).toContain('Vani Voice Lab');
    expect(text).toContain('Voice Cloning Lab ≠ Wake-Word Detection');
    expect(text).toContain('PC Bridge Only');
    expect(text).toContain('CC-BY-NC');
    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
