// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { matchOfflineIntent, runOfflineCommand } from '../src/lib/voice/offlineCommands';
import { validateGlbBuffer } from '../src/lib/avatar/glbAsset';
import { runChat } from '../src/lib/ai/agent';
import type { HttpTransport } from '../src/lib/ai/transport';
import type { ToolContext } from '../src/lib/tools';

function buildMinimalGlb(jsonObj: unknown): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(jsonObj));
  const paddedLen = (jsonBytes.byteLength + 3) & ~3;
  const totalLen = 12 + 8 + paddedLen;
  const out = new Uint8Array(totalLen);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true); // glTF
  view.setUint32(4, 2, true);          // version 2
  view.setUint32(8, totalLen, true);
  view.setUint32(12, paddedLen, true);
  view.setUint32(16, 0x4e4f534a, true); // JSON
  out.set(jsonBytes, 20);
  for (let i = 20 + jsonBytes.byteLength; i < totalLen; i += 1) out[i] = 0x20;
  return out;
}

describe('Vani Ultra v2.8.0 features', () => {
  it('matches Hindi, Hinglish, and English offline Jarvis intents without cloud APIs', () => {
    expect(matchOfflineIntent('time kya hua hai')?.tool).toBe('get_time');
    expect(matchOfflineIntent('समय बताओ')?.tool).toBe('get_time');
    expect(matchOfflineIntent('battery kitni hai')?.tool).toBe('device_status');
    expect(matchOfflineIntent('torch on karo')?.args).toEqual({ enabled: true });
    expect(matchOfflineIntent('flashlight band karo')?.args).toEqual({ enabled: false });
    expect(matchOfflineIntent('volume 60 karo')?.args).toEqual({ level: 60 });
    expect(matchOfflineIntent('open whatsapp')?.args).toEqual({ name: 'whatsapp' });
    expect(matchOfflineIntent('brightness settings kholo')?.args).toEqual({ target: 'brightness' });
    expect(matchOfflineIntent('nfc settings')?.args).toEqual({ target: 'nfc' });
    expect(matchOfflineIntent('remind me in 15 minutes to drink water')).toMatchObject({
      tool: 'reminder_add',
      label: 'reminder',
      args: { in_minutes: 15, title: 'drink water' },
      executionClass: 'local-knowledge',
    });
    expect(matchOfflineIntent('write me a poem about rain')).toBeNull();
  });

  it('executes real offline time command through runOfflineCommand', async () => {
    const ctx: ToolContext = {
      agentEnabled: () => true,
      saveMemory: () => {},
      addStudyCard: () => {},
      device: {
        kind: 'web',
        status: async () => ({
          battery: 80, charging: false, online: false, network: 'offline', volume: 50, ringer: 'normal', sdk: 35, model: 'test',
        }),
        setVolume: async () => ({ level: 50, max: 100, percent: 50 }),
        setRinger: async () => ({ ringer: 'normal' }),
        mediaControl: async (action) => ({ action }),
        vibrate: async (ms) => ({ ms }),
        openApp: async (app) => ({ opened: app }),
        openUrl: async (url) => ({ url }),
        addReminder: async (input) => ({ id: input.id ?? 'r1', title: input.title, body: input.body ?? '', triggerAt: input.triggerAt }),
        listReminders: async () => [],
        cancelReminder: async () => true,
        cancelAllReminders: async () => 0,
        ensureNotifications: async () => 'granted',
      },
      installedSkills: {},
      installedPlugins: {},
    };
    const res = await runOfflineCommand('time kya hua?', ctx);
    expect(res.handled).toBe(true);
    expect(res.outcome?.ok).toBe(true);
    expect(res.outcome?.summary.length).toBeGreaterThan(3);
  });

  it('validates binary glTF 2.0 (.glb) files and detects viseme/blink morph targets', () => {
    const good = buildMinimalGlb({
      asset: { version: '2.0', copyright: 'CC0 Public Domain', generator: 'Blender' },
      meshes: [{ extras: { targetNames: ['viseme_aa', 'viseme_oh', 'eyeBlinkLeft'] } }],
      skins: [{}],
      animations: [{}],
    });
    const parsed = validateGlbBuffer(good);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.hasLipSyncVisemes).toBe(true);
      expect(parsed.hasBlinkTarget).toBe(true);
      expect(parsed.skinCount).toBe(1);
      expect(parsed.copyright).toBe('CC0 Public Domain');
    }

    const bad = new Uint8Array(24);
    expect(validateGlbBuffer(bad).ok).toBe(false);
    expect(validateGlbBuffer(new Uint8Array(4)).ok).toBe(false);
  });

  it('retries transient failures and automatically fails over to secondary provider', async () => {
    const seenUrls: string[] = [];
    const transport: HttpTransport = {
      kind: 'web',
      async request(req) {
        seenUrls.push(req.url);
        if (req.url.includes('generativelanguage.googleapis.com')) {
          return { status: 429, headers: {}, body: JSON.stringify({ error: { message: 'rate limit' } }) };
        }
        return {
          status: 200,
          headers: {},
          body: JSON.stringify({ choices: [{ message: { content: 'Groq backup reply' } }] }),
        };
      },
      async stream() { return { status: 200, headers: {} }; },
    };

    const res = await runChat({
      provider: 'gemini',
      key: 'fake-gemini-key',
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', text: 'Hi' }],
      stream: false,
      maxRetries: 1,
      fallbackCandidates: [{ provider: 'groq', key: 'fake-groq-key' }],
      transport,
    });
    expect(res.text).toBe('Groq backup reply');
    expect(seenUrls.filter((u) => u.includes('googleapis.com'))).toHaveLength(2);
    expect(seenUrls.some((u) => u.includes('api.groq.com'))).toBe(true);
  });

  it('ships INT8 wake-word engine, Colab notebook, validator, shortcuts, and QA checklist', () => {
    const root = resolve(__dirname, '..');
    const ww = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordEngine.java'), 'utf8');
    expect(ww).toContain('DataType.INT8');
    expect(ww).toContain('quantizeInt8');
    expect(ww).toContain('public synchronized boolean detect(');

    const auto = readFileSync(resolve(root, 'android/app/src/main/java/com/akashtyagi/vani/VaniAutomationPlugin.java'), 'utf8');
    expect(auto).toContain('case "wifi_panel":');
    expect(auto).toContain('case "nfc":');
    expect(auto).toContain('case "brightness":');

    const nb = JSON.parse(readFileSync(resolve(root, 'scripts/wakeword/train_hey_vani_colab.ipynb'), 'utf8')) as { nbformat: number; cells: unknown[] };
    expect(nb.nbformat).toBe(4);
    expect(nb.cells.length).toBeGreaterThanOrEqual(4);

    const checklist = readFileSync(resolve(root, 'docs/qa/DEVICE_QA_CHECKLIST_V28.md'), 'utf8');
    expect(checklist).toContain('PENDING');
  });
});
