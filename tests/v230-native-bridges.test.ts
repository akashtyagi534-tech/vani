import { describe, expect, it, vi } from 'vitest';
import {
  createHybridTtsEngine,
  normalizeBaseOrigin,
  synthesizeHunterTtsLab,
  testRemoteTtsEndpoint,
  type AudioPlayerLike,
  type TtsAdapterConfig,
} from '../src/lib/voice/ttsAdapter';
import type { SpeakOptions, TtsEngine, TtsEvent } from '../src/lib/voice/types';
import { OPEN_SOURCE_MODELS } from '../src/lib/models/manager';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function hunterCfg(overrides: Partial<TtsAdapterConfig> = {}): TtsAdapterConfig {
  return {
    mode: 'hunter-tts-lab',
    serverUrl: 'http://192.168.1.50:8765',
    model: 'voxcpm2',
    voice: 'owner-voice-1',
    language: 'hi',
    autoFallback: true,
    timeoutMs: 3_000,
    ...overrides,
  };
}

function makeFallback() {
  const listeners = new Set<(e: TtsEvent) => void>();
  const calls: SpeakOptions[] = [];
  const engine: TtsEngine = {
    kind: 'native',
    async init() { return { ready: true, engine: 'android', voices: [] }; },
    async listVoices() { return []; },
    async speak(o) {
      calls.push(o);
      listeners.forEach((f) => f({ type: 'start', id: o.id }));
      listeners.forEach((f) => f({ type: 'done', id: o.id }));
    },
    async stop() {},
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
  };
  return { engine, calls };
}

describe('v2.3.0 Hunter TTS Lab native job API & model catalog', () => {
  it('normalizes base origin cleanly and rejects unsafe schemes', () => {
    expect(normalizeBaseOrigin('http://192.168.1.50:8765/')).toBe('http://192.168.1.50:8765');
    expect(normalizeBaseOrigin('https://pc.local:8443/v1/audio/speech')).toBe('https://pc.local:8443');
    expect(normalizeBaseOrigin('https://pc.local:8443/api/generate')).toBe('https://pc.local:8443');
    expect(normalizeBaseOrigin('file:///etc/passwd')).toBeNull();
    expect(normalizeBaseOrigin('javascript:void(0)')).toBeNull();
  });

  it('runs /api/ping health check in hunter-tts-lab mode', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe('http://192.168.1.50:8765/api/ping');
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await testRemoteTtsEndpoint({ config: hunterCfg(), fetchImpl });
    expect(res.ok).toBe(true);
    expect(res.message).toMatch(/api\/ping/i);
  });

  it('submits /api/generate, polls /api/jobs, and fetches /media/clip/<id>.wav', async () => {
    let pollCount = 0;
    const seenUrls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      seenUrls.push(u);
      if (u.endsWith('/api/generate')) {
        return new Response(JSON.stringify({ job: 'job12345' }), { status: 200 });
      }
      if (u.endsWith('/api/jobs')) {
        pollCount += 1;
        return new Response(JSON.stringify({
          jobs: [
            pollCount < 2
              ? { id: 'job12345', status: 'running', result: null, error: null }
              : { id: 'job12345', status: 'done', result: { clip: { id: 'clip-abc123' } }, error: null },
          ],
        }), { status: 200 });
      }
      if (u.endsWith('/media/clip/clip-abc123.wav')) {
        return new Response(new Uint8Array([82, 73, 70, 70]), {
          status: 200,
          headers: { 'content-type': 'audio/wav' },
        });
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;

    const res = await synthesizeHunterTtsLab({
      text: 'Namaste bro',
      config: hunterCfg(),
      fetchImpl,
      pollIntervalMs: 10,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.contentType).toBe('audio/wav');
      expect(res.audioBytes.byteLength).toBe(4);
    }
    expect(seenUrls).toContain('http://192.168.1.50:8765/api/generate');
    expect(seenUrls).toContain('http://192.168.1.50:8765/media/clip/clip-abc123.wav');
  });

  it('cancels active Hunter job on AbortSignal and falls back cleanly on failure', async () => {
    const cancelled: string[] = [];
    const ac = new AbortController();
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      if (u.endsWith('/api/generate')) return new Response(JSON.stringify({ job: 'j99' }), { status: 200 });
      if (u.endsWith('/api/jobs')) {
        ac.abort();
        return new Response(JSON.stringify({ jobs: [{ id: 'j99', status: 'running' }] }), { status: 200 });
      }
      if (u.endsWith('/api/jobs/cancel')) {
        cancelled.push(String(init?.body ?? ''));
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('err', { status: 500 });
    }) as unknown as typeof fetch;

    const aborted = await synthesizeHunterTtsLab({
      text: 'Cancel test',
      config: hunterCfg(),
      signal: ac.signal,
      fetchImpl,
      pollIntervalMs: 10,
    });
    expect(aborted.ok).toBe(false);
    expect(cancelled.some((b) => b.includes('j99'))).toBe(true);

    // Hybrid engine fallback to Android System TTS on Hunter server error
    const fb = makeFallback();
    const player: AudioPlayerLike = { async playBytes() {}, stop: vi.fn() };
    const hybrid = createHybridTtsEngine({
      fallback: fb.engine,
      getConfig: () => hunterCfg({ autoFallback: true }),
      fetchImpl: vi.fn(async () => new Response('down', { status: 503 })) as unknown as typeof fetch,
      player,
    });
    await hybrid.speak({ text: 'Fallback test', id: 'h1' });
    expect(fb.calls.length).toBe(1);
  });

  it('pins all 11 models with exact 64-hex SHA-256 digests and real runtime files on disk', () => {
    expect(OPEN_SOURCE_MODELS.length).toBe(11);
    for (const m of OPEN_SOURCE_MODELS) {
      expect(m.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    const byId = Object.fromEntries(OPEN_SOURCE_MODELS.map((m) => [m.id, m]));
    expect(byId['blazeface_short_range']?.status).toBe('ready-native-runtime');
    expect(byId['nemo_speakernet_onnx']?.status).toBe('downloadable');
    expect(byId['vosk_small_hi']?.status).toBe('downloadable');
    expect(byId['vosk_small_hi']?.sha256).toBe('7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48');
    expect(byId['vosk_small_en_in']?.status).toBe('downloadable');
    expect(byId['vosk_small_en_in']?.sha256).toBe('20663dcac4d5cb783a579c54d98339344a688e4ec6e1b4a4b059fd1235454cc7');

    const root = process.cwd();
    const requiredFiles = [
      'android/app/src/main/assets/models/blaze_face_short_range.tflite',
      'android/app/src/main/assets/models/LICENSE_BLAZEFACE_APACHE2.txt',
      'android/app/src/main/java/com/akashtyagi/vani/MelFilterbank.java',
      'android/app/src/main/java/com/akashtyagi/vani/SpeakerNetVerifier.java',
      'android/app/src/main/java/com/akashtyagi/vani/VaniSpeakerIdPlugin.java',
      'android/app/src/main/java/com/akashtyagi/vani/VaniVoskPlugin.java',
      'android/app/src/main/java/com/akashtyagi/vani/BlazeFaceDetector.java',
      'android/app/src/main/java/com/akashtyagi/vani/VaniFaceSecurityPlugin.java',
    ];
    for (const rel of requiredFiles) {
      expect(existsSync(join(root, rel))).toBe(true);
    }
    const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
    expect(gradle).toContain('com.alphacephei:vosk-android:0.3.75');
    const mainAct = readFileSync(join(root, 'android/app/src/main/java/com/akashtyagi/vani/MainActivity.java'), 'utf8');
    expect(mainAct).toContain('VaniVoskPlugin.class');
    expect(mainAct).toContain('VaniSpeakerIdPlugin.class');
    expect(mainAct).toContain('VaniFaceSecurityPlugin.class');
  });
});
