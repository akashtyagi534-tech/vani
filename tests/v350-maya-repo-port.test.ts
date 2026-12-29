import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  CARTESIA_API_VERSION,
  CARTESIA_DEFAULT_MODEL,
  fetchCartesiaVoices,
  loadCartesiaConfig,
  saveCartesiaConfig,
  synthesizeCartesiaSpeech,
} from '../src/lib/voice/cartesiaTts';
import { DEFAULT_THEME, THEMES } from '../src/lib/themes';

const root = resolve(__dirname, '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

describe('v3.5.0 Maya-ai-automation-android (MIT) selective port', () => {
  it('preserves MIT LICENSE and exact provenance commit SHA', () => {
    expect(existsSync(resolve(root, 'third_party/maya-ai-automation-android/LICENSE'))).toBe(true);
    const prov = read('third_party/maya-ai-automation-android/PROVENANCE.md');
    expect(prov).toContain('c9a0581083bfa2775e1a59ff1560e0a106ebfa06');
    expect(prov).toContain('MIT License');
  });

  it('registers VaniFloatingBubbleService cleanly in AndroidManifest', () => {
    const svc = read('android/app/src/main/java/com/akashtyagi/vani/VaniFloatingBubbleService.java');
    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(svc).toContain('Settings.canDrawOverlays');
    expect(svc).toContain('TYPE_APPLICATION_OVERLAY');
    expect(svc).toContain('Band karo');
    expect(svc).toContain('onTimeout(');
    expect(manifest).toContain('.VaniFloatingBubbleService');
    expect(manifest).toContain('SYSTEM_ALERT_WINDOW');
  });

  it('adds selectable amethyst-glass theme #12 while keeping frost default', () => {
    expect(DEFAULT_THEME).toBe('frost');
    expect(THEMES.length).toBe(12);
    expect(THEMES.some((t) => t.id === 'amethyst-glass')).toBe(true);
    expect(read('src/index.css')).toContain("[data-theme='amethyst-glass'] {");
    expect(read('src/index.css')).toContain('.thinking-dots');
  });

  it('fetches Cartesia voices and handles missing key / HTTP errors gracefully', async () => {
    const bad = await fetchCartesiaVoices('');
    expect(bad.ok).toBe(false);

    const okFetch = vi.fn(async () => new Response(JSON.stringify([
      { id: 'voice-hi-girl', name: 'Aanya', language: 'hi', gender: 'female' },
    ]), { status: 200 }));
    const res = await fetchCartesiaVoices('sk_test', okFetch as unknown as typeof fetch);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.voices[0]).toMatchObject({ id: 'voice-hi-girl', name: 'Aanya', language: 'hi' });
    }
    expect(okFetch).toHaveBeenCalledWith(
      'https://api.cartesia.ai/voices',
      expect.objectContaining({
        headers: expect.objectContaining({ 'Cartesia-Version': CARTESIA_API_VERSION }),
      }),
    );
  });

  it('synthesizes MP3 bytes via Cartesia sonic-multilingual /tts/bytes API', async () => {
    const fakeMp3 = new Uint8Array([73, 68, 51, 3, 0]);
    const mockFetch = vi.fn(async () => new Response(fakeMp3, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }));
    const res = await synthesizeCartesiaSpeech({
      text: 'Haan babu, kaise ho aap?',
      apiKey: 'sk_test',
      voiceId: 'voice-hi-girl',
      language: 'hi-IN',
      fetchFn: mockFetch as unknown as typeof fetch,
    });
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.blob.size).toBe(5);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.cartesia.ai/tts/bytes',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining(CARTESIA_DEFAULT_MODEL),
      }),
    );

    const mem = new Map<string, string>();
    const store = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); },
      clear: () => { mem.clear(); },
      key: () => null,
      length: 0,
    } as Storage;
    saveCartesiaConfig({ enabled: true, voiceId: 'voice-1' }, store);
    expect(loadCartesiaConfig(store)).toEqual({ enabled: true, voiceId: 'voice-1' });
  });
});
