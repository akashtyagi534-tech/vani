// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildFallbackChain,
  isProviderCreditsExhausted,
  resetCreditsExhaustedForTests,
} from '../src/lib/ai/fallback';
import { runChat } from '../src/lib/ai/agent';
import type { HttpTransport } from '../src/lib/ai/transport';
import { clearCustomGlbMeta, loadCustomGlbMeta, saveCustomGlbMeta } from '../src/lib/avatar/glbAsset';
import { AppProvider } from '../src/store/AppStore';
import { WakeWordStudioScreen } from '../src/screens/WakeWordStudioScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Vani Ultra v2.9.0 studio, GLB metadata & 402 hard-skip hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    resetCreditsExhaustedForTests();
  });

  it('hard-skips HTTP 402 depleted providers without retrying and un-skips on key update', async () => {
    const calls: string[] = [];
    const transport: HttpTransport = {
      kind: 'web',
      async request(req) {
        calls.push(req.url);
        if (req.url.includes('generativelanguage.googleapis.com')) {
          return { status: 402, headers: {}, body: JSON.stringify({ error: { message: 'insufficient credits' } }) };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ choices: [{ message: { content: 'Groq ok' } }] }),
        };
      },
      async stream() { return { status: 200, headers: {} }; },
    };

    const r1 = await runChat({
      provider: 'gemini',
      key: 'key-old-402',
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', text: 'hi' }],
      stream: false,
      maxRetries: 2, // Must NOT retry on 402!
      fallbackCandidates: [{ provider: 'groq', key: 'groq-ok' }],
      transport,
    });
    expect(r1.text).toBe('Groq ok');
    expect(calls.filter((u) => u.includes('googleapis.com'))).toHaveLength(1);
    expect(isProviderCreditsExhausted('gemini', 'key-old-402')).toBe(true);
    expect(buildFallbackChain('gemini', { gemini: 'key-old-402', groq: 'groq-ok' }).map((c) => c.provider)).toEqual(['groq']);

    // Second turn with the SAME depleted key skips Gemini completely (0 requests).
    calls.length = 0;
    const r2 = await runChat({
      provider: 'gemini',
      key: 'key-old-402',
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', text: 'hi again' }],
      stream: false,
      fallbackCandidates: [{ provider: 'groq', key: 'groq-ok' }],
      transport,
    });
    expect(r2.text).toBe('Groq ok');
    expect(calls.filter((u) => u.includes('googleapis.com'))).toHaveLength(0);

    // Updating the API key immediately un-skips Gemini.
    expect(isProviderCreditsExhausted('gemini', 'key-new-funded')).toBe(false);
    expect(buildFallbackChain('gemini', { gemini: 'key-new-funded', groq: 'groq-ok' }).map((c) => c.provider)).toEqual(['gemini', 'groq']);
  });

  it('persists and clears CustomGlbMeta cleanly', () => {
    saveCustomGlbMeta({
      fileName: 'vani_cc0.glb',
      byteLength: 102400,
      meshCount: 2,
      skinCount: 1,
      animationCount: 1,
      hasLipSyncVisemes: true,
      hasBlinkTarget: true,
      copyright: 'CC0',
      licenseConfirmed: true,
      importedAt: Date.now(),
    });
    expect(loadCustomGlbMeta()?.fileName).toBe('vani_cc0.glb');
    expect(loadCustomGlbMeta()?.hasLipSyncVisemes).toBe(true);
    clearCustomGlbMeta();
    expect(loadCustomGlbMeta()).toBeNull();
  });

  it('renders WakeWordStudioScreen cleanly in browser preview mode', async () => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    const root = createRoot(div);
    await act(async () => {
      root.render(
        <AppProvider>
          <WakeWordStudioScreen />
        </AppProvider>,
      );
    });
    expect(div.textContent).toContain('Hey Vani Studio');
    expect(div.textContent).toContain('Record Clip');
    expect(div.textContent).toContain('Export Training ZIP');
    expect(div.textContent).toContain('Import model.tflite');
    expect(div.textContent).toContain('Clear / Disable');
    await act(async () => { root.unmount(); });
    div.remove();
  });

  it('ships native WakeWordStudio, Avatar/Filament plugins, and hardened NaN/Inf quantization', () => {
    const root = resolve(__dirname, '..');
    const studio = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordStudioPlugin.java'), 'utf8');
    expect(studio).toContain('ACTION_OPEN_DOCUMENT');
    expect(studio).toContain('FileProvider.getUriForFile');
    expect(studio).toContain("raw[4] != 'T' || raw[5] != 'F'");

    const ww = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordEngine.java'), 'utf8');
    expect(ww).toContain('Float.isFinite(value)');
    expect(ww).toContain('Double.isFinite(scaled)');
    expect(ww).toContain('getShared()');

    const gradle = readFileSync(resolve(root, 'android/app/build.gradle'), 'utf8');
    expect(gradle).toContain('filament-android:1.82.0');
    expect(gradle).toContain('gltfio-android:1.82.0');

    const manifest = readFileSync(resolve(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toContain('VaniFilamentViewerActivity');
  });
});
