// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, maskKey, STORAGE_KEY, type AppData } from '../src/store/state';
import { PAGES } from '../src/screens/settings/registry';
import { buildBackup } from '../src/lib/backup';
import { WEB_SECRETS_KEY } from '../src/lib/secrets';
import {
  setSpeechEngineForTests, setTtsEngineForTests, type SpeakOptions, type SpeechEngine, type SpeechEvent,
  type SpeechPermission, type SpeechStartOptions, type TtsEngine, type TtsEvent, type TtsVoice,
} from '../src/lib/voice';

const GEMINI_KEY = 'AIzaFakeTestKey0000000001';
const GROQ_KEY = 'gsk_test_fake_key_0001';

// ── jsdom shims for APIs the app touches ────────────────────────────────────
function makeCtx(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => {} };
  const target: Record<string | symbol, unknown> = {};
  return new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient' || prop === 'createConicGradient') {
        return () => gradient;
      }
      if (prop === 'measureText') return () => ({ width: 10 });
      if (prop === 'canvas') return undefined;
      return () => {};
    },
    set(t, prop, value) {
      t[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => makeCtx()) as unknown as HTMLCanvasElement['getContext'];
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.requestAnimationFrame = vi.fn(() => 0) as unknown as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = vi.fn();
  class RO {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  (window as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  window.matchMedia =
    window.matchMedia ??
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList);
});

function readyData(overrides: Partial<AppData> = {}): AppData {
  return { ...createInitialData(1_700_000_000_000), onboardingDone: true, ...overrides };
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

async function boot(route: string, data?: AppData | null) {
  localStorage.clear();
  if (data) localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  window.location.hash = `#/${route}`;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<App />);
  });
  // Splash lasts ~1.15s, then redirects settle.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1400);
  });
  return host;
}

async function cleanup() {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  if (host) {
    host.remove();
    host = null;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await cleanup();
  setSpeechEngineForTests(null);
  setTtsEngineForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

type FakeResponseOptions = { status?: number; headers?: Record<string, string>; stream?: ReadableStream<Uint8Array> };

function fakeRes(body: string, opts: FakeResponseOptions = {}): Response {
  const status = opts.status ?? 200;
  const headers = opts.headers ?? {};
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      forEach: (cb: (value: string, key: string) => void) => {
        for (const [k, v] of Object.entries(headers)) cb(v, k);
      },
    },
    body: opts.stream ?? null,
    text: async () => body,
  } as unknown as Response;
}

/** Stub global fetch and return the mock for call assertions. */
function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init ?? {}));
  vi.stubGlobal('fetch', mock);
  return mock;
}

function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function buttonByText(container: HTMLElement, pattern: RegExp): HTMLButtonElement {
  const btn = Array.from(container.querySelectorAll('button')).find((b) => pattern.test((b.textContent || '').trim()));
  if (!btn) throw new Error(`No button matching ${pattern}`);
  return btn;
}

function geminiSse(parts: string[]): string {
  const events = parts.map(
    (text) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}`,
  );
  return ['', ...events, '', 'data: [DONE]', ''].join('\n');
}

async function sendChat(el: HTMLElement, text: string) {
  const input = el.querySelector<HTMLInputElement>('input[aria-label="Message"]');
  expect(input).not.toBeNull();
  await act(async () => {
    typeInto(input!, text);
  });
  await act(async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

async function flush(ms = 60) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Flush pending promise microtasks (fake speech / TTS engines resolve immediately). */
async function flushMicro(times = 5) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

class FakeSpeechEngine implements SpeechEngine {
  readonly kind = 'native' as const;
  listeners = new Set<(ev: SpeechEvent) => void>();
  availableResult = true;
  permissionState: SpeechPermission = 'prompt';
  requestResult: SpeechPermission = 'granted';
  startCalls: SpeechStartOptions[] = [];
  requestCalls = 0;
  stopCalls = 0;
  cancelCalls = 0;

  async available() {
    return this.availableResult;
  }
  async permission() {
    return this.permissionState;
  }
  async requestPermission() {
    this.requestCalls += 1;
    this.permissionState = this.requestResult;
    return this.permissionState;
  }
  async start(opts: SpeechStartOptions = {}) {
    this.startCalls.push(opts);
  }
  async stop() {
    this.stopCalls += 1;
  }
  async cancel() {
    this.cancelCalls += 1;
  }
  subscribe(listener: (ev: SpeechEvent) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit(ev: SpeechEvent) {
    for (const l of Array.from(this.listeners)) l(ev);
  }
}

class FakeTtsEngine implements TtsEngine {
  readonly kind = 'native' as const;
  listeners = new Set<(ev: TtsEvent) => void>();
  voices: TtsVoice[] = [
    { id: 'hi-in-x-hie-local', label: 'Hindi · hi-in-x-hie-local', locale: 'hi-IN', network: false },
    { id: 'en-in-x-ene-network', label: 'English (India) · en-in-x-ene-network', locale: 'en-IN', network: true },
  ];
  spoken: SpeakOptions[] = [];
  initCalls = 0;
  stopCalls = 0;
  autoDone = false;

  async init() {
    this.initCalls += 1;
    return { ready: true, engine: 'com.example.tts', voices: this.voices };
  }
  async listVoices() {
    return this.voices;
  }
  async speak(opts: SpeakOptions) {
    this.spoken.push(opts);
    if (this.autoDone) {
      this.emit({ type: 'start', id: opts.id });
      this.emit({ type: 'done', id: opts.id });
    }
  }
  async stop() {
    this.stopCalls += 1;
  }
  subscribe(listener: (ev: TtsEvent) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  emit(ev: TtsEvent) {
    for (const l of Array.from(this.listeners)) l(ev);
  }
}

function setSelectValue(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
  setter.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('App shell (jsdom smoke)', () => {
  it('shows the splash first, then onboarding for a brand-new install', async () => {
    localStorage.clear();
    window.location.hash = '#/home';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<App />);
    });
    expect(host.textContent).toContain('Starting up');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400);
    });
    expect(host.textContent).toContain('Namaste, main');
    expect(host.textContent).toContain('STEP 1/5');
    expect(window.location.hash).toBe('#/onboarding');
    expect(host.querySelector('.bottom-nav')).toBeNull();
  });

  it('redirects back to home when onboarding is already done', async () => {
    const el = await boot('onboarding', readyData());
    expect(el.textContent).not.toContain('STEP 1/5');
    expect(el.querySelector('.home-mini-grid')).not.toBeNull();
    expect(window.location.hash).toBe('#/home');
  });

  it('renders home with frost layout, quick pills, mini cards, theme tokens and bottom nav', async () => {
    const data = readyData();
    data.settings = { ...data.settings, userName: 'Aakash', theme: 'aurora', orbStyle: 'solar' };
    const el = await boot('home', data);
    expect(el.textContent).toContain('Aakash');
    expect(el.textContent).toContain('Gaane');
    expect(el.querySelector('canvas')).not.toBeNull();
    expect(el.querySelectorAll('.home-mini-grid .home-mini-card').length).toBe(3);
    expect(el.querySelector('.bottom-nav')).not.toBeNull();
    expect(document.documentElement.getAttribute('data-theme')).toBe('aurora');
    // canvas drawing was actually exercised (HeaderAvatar / Orb)
    expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalled();
  });

  it('navigates between tabs via the bottom nav', async () => {
    const el = await boot('chat', readyData());
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.bottom-nav .nav-item'));
    expect(buttons.length).toBe(4);
    expect(el.querySelector('button.nav-mic-fab[aria-label="Speak to Vani"]')).not.toBeNull();
    await act(async () => {
      buttons[1].click();
    });
    expect(window.location.hash).toBe('#/scan');
    expect(el.textContent).toContain('Scanner');
    await act(async () => {
      buttons[2].click();
    });
    expect(window.location.hash).toBe('#/yaadein');
    expect(el.textContent).toContain('Yaadein');
    await act(async () => {
      buttons[3].click();
    });
    expect(window.location.hash).toBe('#/chat');
    expect(el.querySelector('input[aria-label="Message"]')).not.toBeNull();
  });

  it('streams a real Gemini reply into chat and keeps the key out of app storage', async () => {
    const fetchMock = stubFetch((url) => {
      if (url.includes('generativelanguage.googleapis.com')) return fakeRes(geminiSse(['Namaste, ', 'Aakash!']));
      throw new Error(`unexpected fetch ${url}`);
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    // Legacy Phase 1 key in the blob must migrate into the separate secret vault on boot.
    data.secrets = { gemini: GEMINI_KEY, groq: '', openrouter: '' };
    const el = await boot('chat', data);

    await sendChat(el, 'chai banao');
    expect(el.textContent).toContain('chai banao');
    await flush(200);

    expect(el.textContent).toContain('Namaste, Aakash!');
    expect(el.textContent).toContain('Dobara bolo');
    expect(el.textContent).toContain('gemini · gemini-2.5-flash');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('models/gemini-2.5-flash:streamGenerateContent?alt=sse');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(GEMINI_KEY);
    expect(init.body).toContain('chai banao');
    expect(init.body).toContain('You are Vani');

    // Key lives only in the dedicated secret vault; the app state blob stays clean even after save.
    await flush(500);
    expect(localStorage.getItem(WEB_SECRETS_KEY)).toContain(GEMINI_KEY);
    const persisted = localStorage.getItem(STORAGE_KEY) ?? '';
    expect(persisted).not.toContain(GEMINI_KEY);
    expect(persisted).toContain('Namaste, Aakash!');
  });

  it('shows a clear no-key error with a shortcut to Brain settings', async () => {
    const fetchMock = stubFetch(() => fakeRes('{}'));
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.settings = { ...data.settings, provider: 'groq' };
    const el = await boot('chat', data);

    await sendChat(el, 'hello');
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Jawab nahi aa paya');
    expect(el.textContent).toContain('Groq ki API key saved nahi hai');
    expect(el.textContent).toContain('No key');

    await act(async () => {
      buttonByText(el, /API key daalo/).click();
    });
    expect(window.location.hash).toBe('#/settings/brain');
    expect(el.textContent).toContain('Brain & Providers');
  });

  it('shows a rate-limit error and lets the user retry the same message', async () => {
    let calls = 0;
    const fetchMock = stubFetch(() => {
      calls += 1;
      if (calls === 1) {
        return fakeRes('{"error":{"message":"quota exceeded for free tier"}}', {
          status: 429,
          headers: { 'retry-after': '30' },
        });
      }
      return fakeRes(geminiSse(['Ab jawab aa gaya.']));
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.secrets = { gemini: GEMINI_KEY, groq: '', openrouter: '' };
    const el = await boot('chat', data);

    await sendChat(el, 'aaj ka plan');
    await flush(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Jawab nahi aa paya');
    expect(el.textContent).toContain('rate limit');
    expect(el.textContent).toContain('30 second');

    await act(async () => {
      buttonByText(el, /Dobara koshish karo/).click();
    });
    await flush(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('Ab jawab aa gaya.');
    expect(el.textContent).not.toContain('Jawab nahi aa paya');
    // Retry must not duplicate the user's message.
    expect((el.textContent!.match(/aaj ka plan/g) ?? []).length).toBe(1);
  });

  it('stops an in-flight reply and keeps the partial text', async () => {
    const enc = new TextEncoder();
    let streamCtrl: ReadableStreamDefaultController<Uint8Array> | null = null;
    const fetchMock = stubFetch((_url, init) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          streamCtrl = controller;
          controller.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Adhoora jawab' } }] })}\n\n`));
        },
      });
      init.signal?.addEventListener('abort', () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        try {
          streamCtrl?.error(err);
        } catch {
          /* already closed */
        }
      });
      return fakeRes('', { stream });
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.secrets = { gemini: '', groq: GROQ_KEY, openrouter: '' };
    data.settings = { ...data.settings, provider: 'groq', models: { gemini: '', groq: 'llama-3.3-70b-versatile', openrouter: '' } };
    const el = await boot('chat', data);

    await sendChat(el, 'kuch bolo');
    await flush(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Adhoora jawab');
    const stopBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Reply rok do"]');
    expect(stopBtn).not.toBeNull();

    await act(async () => {
      stopBtn!.click();
    });
    await flush(100);
    expect(el.textContent).toContain('Adhoora jawab');
    expect(el.textContent).toContain('Rok diya');
    expect(el.querySelector('button[aria-label="Reply rok do"]')).toBeNull();
    expect(el.querySelector('input[aria-label="Message"]')).not.toBeNull();
  });

  it('runs a live key test, saves the key securely, and switches models on the Brain page', async () => {
    const fetchMock = stubFetch((url) => {
      if (url.includes('generativelanguage.googleapis.com')) {
        return fakeRes(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }));
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    const el = await boot('settings/brain', readyData());

    const input = el.querySelector<HTMLInputElement>('input[aria-label="Google Gemini API key"]');
    expect(input).not.toBeNull();
    await act(async () => {
      typeInto(input!, GEMINI_KEY);
    });
    await act(async () => {
      buttonByText(el, /Live test karo/).click();
    });
    await flush(120);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('models/gemini-2.5-flash:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(GEMINI_KEY);
    expect(el.textContent).toContain('Connection healthy');
    expect(el.textContent).toContain('gemini-2.5-flash');

    await act(async () => {
      buttonByText(el, /Save karo/).click();
    });
    await flush(150);
    expect(localStorage.getItem(WEB_SECRETS_KEY)).toContain(GEMINI_KEY);
    expect(el.textContent).toContain(maskKey(GEMINI_KEY));
    expect(el.textContent).toContain('Connection test');
    expect(el.querySelector('input[aria-label="Google Gemini API key"]')).toBeNull();

    // Switching model chips updates the active model pill.
    await act(async () => {
      buttonByText(el, /Gemini 2\.5 Pro/).click();
    });
    await flush(200);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as AppData;
    expect(stored.settings.models.gemini).toBe('gemini-2.5-pro');
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain(GEMINI_KEY);
    expect(el.textContent).toContain('gemini-2.5-pro');
  });

  it('restores API keys from a backup into secure storage, not into app state', async () => {
    const el = await boot('settings/backup', readyData());
    const source = readyData();
    source.secrets = { gemini: '', groq: GROQ_KEY, openrouter: '' };
    const backupJson = JSON.stringify(buildBackup(source, true));

    const textarea = el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Backup JSON"]');
    expect(textarea).not.toBeNull();
    await act(async () => {
      typeInto(textarea!, backupJson);
    });
    await act(async () => {
      buttonByText(el, /Import karo/).click();
    });
    await flush(200);

    expect(el.textContent).toContain('1 API key secure storage me wapas aa gaye');
    expect(localStorage.getItem(WEB_SECRETS_KEY)).toContain(GROQ_KEY);
    const persisted = localStorage.getItem(STORAGE_KEY) ?? '';
    expect(persisted).not.toContain(GROQ_KEY);
  });

  it('renders every game, tool and settings screen without crashing', async () => {
    const routes = [
      'play/chess', 'play/snake', 'play/ludo', 'play/carrom',
      'tools/terminal', 'tools/market', 'tools/browser', 'tools/study', 'tools/images', 'tools/code', 'tools/relay',
    ];
    const data = readyData();
    for (const route of routes) {
      const el = await boot(route, data);
      expect(el.textContent!.length, `${route} produced an empty screen`).toBeGreaterThan(30);
      expect(el.textContent, `${route} fell through to NotFound`).not.toContain('Ye page nahi mila');
      expect(el.textContent, `${route} fell through to settings NotFound`).not.toContain('Ye settings page nahi mila');
      await cleanup();
    }
  }, 20_000);

  it('renders all 35 settings pages', async () => {
    expect(PAGES.length).toBe(35);
    const data = readyData();
    for (const p of PAGES) {
      const el = await boot(`settings/${p.id}`, data);
      expect(el.textContent!.length, `settings/${p.id} produced an empty screen`).toBeGreaterThan(30);
      expect(el.textContent, `settings/${p.id} hit settings NotFound`).not.toContain('Ye settings page nahi mila');
      expect(el.textContent, `settings/${p.id} hit route NotFound`).not.toContain('Ye page nahi mila');
      expect(window.location.hash).toBe(`#/settings/${p.id}`);
      await cleanup();
    }
  }, 20_000);

  it('shows MIT licences on a separate page and opens the full licence text', async () => {
    const data = readyData();
    const el = await boot('settings/mit-licences', data);
    expect(el.textContent).toContain('MIT Licences');
    expect(el.textContent).toContain('MIT-licensed components');
    expect(el.textContent).toContain('Silero VAD');
    expect(el.textContent).toContain('DTLN-AEC');
    expect(el.textContent).toContain('ONNX Runtime Android 1.22.0');
    expect(el.textContent).not.toContain('Permission is hereby granted');
    await act(async () => {
      buttonByText(el, /Silero VAD/).click();
    });
    expect(el.textContent).toContain('Permission is hereby granted');
    expect(el.textContent).toContain('Copyright (c) 2020-present Silero Team');
    expect(el.textContent).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
    await cleanup();
  });

  it('links to the MIT Licences page from About & Licences', async () => {
    const data = readyData();
    const el = await boot('settings/about', data);
    expect(el.textContent).toContain('About & Licences');
    expect(el.textContent).not.toContain('React & React DOM');
    await act(async () => {
      buttonByText(el, /MIT Licences/).click();
    });
    expect(window.location.hash).toBe('#/settings/mit-licences');
    await cleanup();
  });

  it('shows clean NotFound screens for unknown routes and unknown settings ids', async () => {
    const data = readyData();
    let el = await boot('definitely-not-a-route', data);
    expect(el.textContent).toContain('Ye page nahi mila');
    await cleanup();
    el = await boot('settings/not-a-page', data);
    expect(el.textContent).toContain('Ye settings page nahi mila');
    await cleanup();
    el = await boot('play/not-a-game', data);
    expect(el.textContent).toContain('Ye page nahi mila');
  });

  it('opens the secret settings page directly to Girlfriend mode and gates Experiments with passcode', async () => {
    const data = readyData();
    data.secretUnlocked = false;
    const el = await boot('settings/secret', data);
    expect(el.textContent).toContain('Girlfriend mode');
    expect(el.textContent).toContain('Har level me kya allowed hai');
    await act(async () => {
      buttonByText(el, /Experimental zone kholo/).click();
    });
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Secret passcode"]');
    expect(input).not.toBeNull();
    const unlockBtn = () => Array.from(el.querySelectorAll('button')).find((b) => /Unlock karo/i.test(b.textContent || ''))!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    expect(el.textContent).toContain('Sirf janne walon ke liye');

    await act(async () => {
      setter.call(input!, 'wrong-pass');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      unlockBtn().click();
    });
    expect(el.textContent).toContain('Galat passcode');
    expect(el.textContent).not.toContain('Experimental zone unlocked');

    await act(async () => {
      setter.call(input!, 'vani');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      unlockBtn().click();
    });
    expect(el.textContent).toContain('Experimental zone unlocked');
  });
});

describe('Real voice UI (jsdom + fake engines)', () => {
  it('runs a live hands-free voice turn right on Home, streams Gemini and auto-speaks sentence-by-sentence', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    const tts = new FakeTtsEngine();
    tts.autoDone = true;
    setSpeechEngineForTests(speech);
    setTtsEngineForTests(tts);
    const fetchMock = stubFetch((url) => {
      if (url.includes('generativelanguage.googleapis.com')) return fakeRes(geminiSse(['Theek hai, ', 'plan bana diya.']));
      throw new Error(`unexpected fetch ${url}`);
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.secrets = { gemini: GEMINI_KEY, groq: '', openrouter: '' };
    const el = await boot('home', data);

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Speak to Vani"]')!.click();
    });
    await flushMicro();
    expect(speech.startCalls).toHaveLength(1);
    expect(speech.startCalls[0]).toEqual({ lang: 'hi-IN', preferOffline: false, partialResults: true, maxResults: 1 });
    expect(speech.requestCalls).toBe(0);
    expect(el.querySelector('button[aria-label="Stop listening"]')).not.toBeNull();
    expect(el.querySelector('button.nav-mic-fab[data-live="true"]')).not.toBeNull();
    expect(el.textContent?.toLowerCase()).toContain('sun rahi hoon');

    await act(async () => {
      speech.emit({ type: 'rms', value: 0.6 });
      speech.emit({ type: 'partial', text: 'aaj ka plan' });
    });
    expect(el.querySelector('[data-testid="home-partial"]')?.textContent).toContain('aaj ka plan');

    await act(async () => {
      speech.emit({ type: 'final', text: '  Aaj ka plan banao  ' });
    });
    await flush(500);
    // Live mode keeps conversation directly on Home and auto-speaks immediately.
    expect(window.location.hash).toBe('#/home');
    expect(el.querySelector('[data-testid="home-live-card"]')?.textContent).toContain('Aaj ka plan banao');
    expect(el.querySelector('[data-testid="home-live-card"]')?.textContent).toContain('Theek hai, plan bana diya.');
    expect(el.querySelector('[data-testid="home-partial"]')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(tts.spoken).toHaveLength(1);
    expect(tts.spoken[0]).toMatchObject({ text: 'Theek hai, plan bana diya.', lang: 'hi-IN', rate: 0.96, pitch: 1.14, queue: 'flush' });
    // After TTS finishes in Live Mode, the mic automatically re-opens for the next turn.
    expect(speech.startCalls.length).toBeGreaterThanOrEqual(2);
  });

  it('shows a clear permission error on Home and returns to idle without starting the engine', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'denied';
    setSpeechEngineForTests(speech);
    const el = await boot('home', readyData());

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Speak to Vani"]')!.click();
    });
    await flushMicro();
    expect(speech.startCalls).toHaveLength(0);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Microphone ki permission nahi mili');
    expect(el.querySelector('[data-testid="home-partial"]')).toBeNull();
    expect(el.querySelector('button[aria-label="Speak to Vani"]')).not.toBeNull();
  });

  it('enables the foreground wake word from Home and sends the trailing command to Chat', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    setSpeechEngineForTests(speech);
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    const el = await boot('home', data);
    expect(el.textContent).toContain('Wake off');

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Wake word on karo"]')!.click();
    });
    await flushMicro();
    expect(el.querySelector('button[aria-label="Wake word band karo"]')).not.toBeNull();
    expect(el.textContent).toContain('“Hey Vani” sun rahi hoon');
    expect(speech.startCalls).toHaveLength(1);
    expect(speech.startCalls[0]).toMatchObject({ lang: 'hi-IN', partialResults: true });

    await act(async () => {
      speech.emit({ type: 'partial', text: 'Hey Vani, ek chhoti kahani sunao' });
    });
    await flush(150);
    expect(window.location.hash).toBe('#/home');
    expect(el.querySelector('[data-testid="home-live-card"]')?.textContent).toContain('ek chhoti kahani sunao');
  });

  it('opens dictation for a follow-up command after a bare wake word', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    setSpeechEngineForTests(speech);
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    const el = await boot('home', data);

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Wake word on karo"]')!.click();
    });
    await flushMicro();
    expect(speech.startCalls).toHaveLength(1);

    await act(async () => {
      speech.emit({ type: 'partial', text: 'hey vani' });
    });
    await flushMicro();
    // Wake loop paused itself; Home started a normal dictation session for the command.
    expect(speech.startCalls).toHaveLength(2);
    expect(el.querySelector('button[aria-label="Stop listening"]')).not.toBeNull();
    expect(el.textContent?.toLowerCase()).toContain('sun rahi hoon');

    await act(async () => {
      speech.emit({ type: 'partial', text: 'chai banao' });
    });
    expect(el.querySelector('[data-testid="home-partial"]')?.textContent).toContain('chai banao');
    await act(async () => {
      speech.emit({ type: 'final', text: 'chai banao' });
    });
    await flush(150);
    expect(window.location.hash).toBe('#/home');
    expect(el.querySelector('[data-testid="home-live-card"]')?.textContent).toContain('chai banao');
  });

  it('dictates into the Chat composer without auto-sending in normal mode', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    setSpeechEngineForTests(speech);
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    const el = await boot('chat', data);

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Start talking"]')!.click();
    });
    await flushMicro();
    expect(speech.startCalls).toHaveLength(1);
    expect(el.querySelector('button[aria-label="Stop listening"]')).not.toBeNull();

    await act(async () => {
      speech.emit({ type: 'partial', text: 'namaste vani' });
    });
    expect(el.querySelector('[data-testid="chat-partial"]')?.textContent).toContain('namaste vani');

    // Tap mic again to stop: partial is kept and the engine final lands in the draft.
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Stop listening"]')!.click();
    });
    await flushMicro();
    expect(speech.stopCalls).toBe(1);
    await act(async () => {
      speech.emit({ type: 'final', text: 'namaste vani, kaise ho' });
    });
    await flushMicro();
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Message"]')!.value).toBe('namaste vani, kaise ho');
    expect(el.querySelector('[data-testid="chat-partial"]')).toBeNull();
    expect(el.querySelector('button[aria-label="Start talking"]')).not.toBeNull();
  });

  it('speaks replies through the shared TTS engine with Suno / Stop and surfaces engine errors', async () => {
    const tts = new FakeTtsEngine();
    setTtsEngineForTests(tts);
    const el = await boot('chat', readyData());

    await act(async () => {
      buttonByText(el, /Suno/).click();
    });
    expect(tts.spoken).toHaveLength(1);
    expect(tts.spoken[0]).toMatchObject({ id: 'm-seed-2', text: expect.stringContaining('Yaad hai'), lang: 'hi-IN', rate: 0.96, pitch: 1.14 });
    expect(buttonByText(el, /Stop/)).not.toBeNull();

    await act(async () => {
      tts.emit({ type: 'error', id: 'm-seed-2', code: 'tts_failed' });
    });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Awaaz nahi nikli');
    expect(buttonByText(el, /Suno/)).not.toBeNull();

    await act(async () => {
      buttonByText(el, /Suno/).click();
    });
    expect(buttonByText(el, /Stop/)).not.toBeNull();
    await act(async () => {
      buttonByText(el, /Stop/).click();
    });
    expect(tts.stopCalls).toBe(1);
    expect(buttonByText(el, /Suno/)).not.toBeNull();
  });

  it('auto-speaks a streamed reply through the active TTS engine', async () => {
    const tts = new FakeTtsEngine();
    tts.autoDone = true;
    setTtsEngineForTests(tts);
    stubFetch((url) => {
      if (url.includes('generativelanguage.googleapis.com')) return fakeRes(geminiSse(['Namaste, ', 'Aakash!']));
      throw new Error(`unexpected fetch ${url}`);
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.secrets = { gemini: GEMINI_KEY, groq: '', openrouter: '' };
    const el = await boot('chat', data);

    await sendChat(el, 'chai banao');
    await flush(500);
    expect(el.textContent).toContain('Namaste, Aakash!');
    expect(tts.spoken).toHaveLength(1);
    expect(tts.spoken[0]).toMatchObject({ text: 'Namaste, Aakash!', lang: 'hi-IN', rate: 0.96, pitch: 1.14 });
  });

  it('honours the barge-in setting when starting dictation during playback', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    let tts = new FakeTtsEngine();
    setSpeechEngineForTests(speech);
    setTtsEngineForTests(tts);
    const data = readyData();
    data.settings = { ...data.settings, bargeIn: false };
    const el = await boot('chat', data);

    await act(async () => {
      buttonByText(el, /Suno/).click();
    });
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Start talking"]')!.click();
    });
    await flushMicro();
    // Barge-in off: mic stays closed, TTS keeps playing, and the user is told why.
    expect(speech.startCalls).toHaveLength(0);
    expect(tts.stopCalls).toBe(0);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Barge-in off');
    expect(buttonByText(el, /Stop/)).not.toBeNull();

    await cleanup();
    tts = new FakeTtsEngine();
    setTtsEngineForTests(tts);
    const el2 = await boot('chat', readyData());
    await act(async () => {
      buttonByText(el2, /Suno/).click();
    });
    await act(async () => {
      el2.querySelector<HTMLButtonElement>('button[aria-label="Start talking"]')!.click();
    });
    await flushMicro();
    // Barge-in on (default): TTS stops immediately and dictation starts.
    expect(tts.stopCalls).toBe(1);
    expect(speech.startCalls).toHaveLength(1);
    expect(el2.querySelector('button[aria-label="Stop listening"]')).not.toBeNull();
    expect(buttonByText(el2, /Suno/)).not.toBeNull();
  });

  it('auto-sends in continuous mode and re-opens the mic after the reply until stopped manually', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    const tts = new FakeTtsEngine();
    setSpeechEngineForTests(speech);
    setTtsEngineForTests(tts);
    stubFetch((url) => {
      if (url.includes('generativelanguage.googleapis.com')) return fakeRes(geminiSse(['Theek hai.']));
      throw new Error(`unexpected fetch ${url}`);
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.secrets = { gemini: GEMINI_KEY, groq: '', openrouter: '' };
    data.settings = { ...data.settings, continuous: true, autoSpeak: false };
    const el = await boot('chat', data);

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Start talking"]')!.click();
    });
    await flushMicro();
    expect(speech.startCalls).toHaveLength(1);

    await act(async () => {
      speech.emit({ type: 'final', text: 'chai banao' });
    });
    await flush(500);
    expect(el.textContent).toContain('chai banao');
    expect(el.textContent).toContain('Theek hai.');
    expect(tts.spoken).toHaveLength(0);
    expect((el.textContent!.match(/chai banao/g) ?? []).length).toBe(1);
    expect(speech.startCalls).toHaveLength(2);
    expect(el.querySelector('button[aria-label="Stop listening"]')).not.toBeNull();

    // Tapping Stop ends continuous mode and keeps the transcript as a draft instead of sending it.
    await act(async () => {
      speech.emit({ type: 'partial', text: 'ruk gaya' });
    });
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Stop listening"]')!.click();
    });
    await flushMicro();
    await act(async () => {
      speech.emit({ type: 'final', text: 'ruk gaya' });
    });
    await flush(500);
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Message"]')!.value).toBe('ruk gaya');
    expect(speech.startCalls).toHaveLength(2);
  });

  it('waits for an auto-spoken reply to finish before re-opening the mic in continuous mode', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    const tts = new FakeTtsEngine();
    setSpeechEngineForTests(speech);
    setTtsEngineForTests(tts);
    stubFetch((url) => {
      if (url.includes('generativelanguage.googleapis.com')) return fakeRes(geminiSse(['Theek hai.']));
      throw new Error(`unexpected fetch ${url}`);
    });
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    data.secrets = { gemini: GEMINI_KEY, groq: '', openrouter: '' };
    data.settings = { ...data.settings, continuous: true, autoSpeak: true };
    const el = await boot('chat', data);

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Start talking"]')!.click();
    });
    await flushMicro();
    await act(async () => {
      speech.emit({ type: 'final', text: 'chai banao' });
    });
    await flush(500);
    expect(tts.spoken).toHaveLength(1);
    expect(speech.startCalls).toHaveLength(1);

    const id = tts.spoken[0].id ?? '';
    await act(async () => {
      tts.emit({ type: 'start', id });
      tts.emit({ type: 'done', id });
    });
    await flush(20);
    expect(speech.startCalls).toHaveLength(2);
    expect(el.querySelector('button[aria-label="Stop listening"]')).not.toBeNull();
  });

  it('Voice Engine loads real voices, saves language/voice choices and previews through TTS', async () => {
    const tts = new FakeTtsEngine();
    setTtsEngineForTests(tts);
    const el = await boot('settings/voice', readyData());
    await flushMicro();
    expect(tts.initCalls).toBe(1);
    expect(el.textContent).toContain('2 voices mili');

    const voiceSelect = el.querySelector<HTMLSelectElement>('select[aria-label="TTS voice"]')!;
    expect(voiceSelect).not.toBeNull();
    expect(Array.from(voiceSelect.options).map((o) => o.value)).toEqual(['', 'hi-in-x-hie-local', 'en-in-x-ene-network']);
    const langSelect = el.querySelector<HTMLSelectElement>('select[aria-label="Voice language"]')!;
    expect(langSelect.value).toBe('hi-IN');

    await act(async () => {
      setSelectValue(langSelect, 'en-IN');
    });
    await act(async () => {
      setSelectValue(voiceSelect, 'en-in-x-ene-network');
    });
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[role="switch"][aria-label="On-device speech recognition"]')!.click();
    });
    await flush(200);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!) as AppData;
    expect(stored.values['voice.lang']).toBe('en-IN');
    expect(stored.values['voice.ttsVoice']).toBe('en-in-x-ene-network');
    expect(stored.flags['voice.preferOfflineStt']).toBe(true);

    await act(async () => {
      buttonByText(el, /Awaaz sun ke dekho/).click();
    });
    expect(tts.spoken).toHaveLength(1);
    expect(tts.spoken[0]).toMatchObject({
      id: 'voice-preview', lang: 'en-IN', voice: 'en-in-x-ene-network', rate: 0.96, pitch: 1.14,
      text: expect.stringContaining('Haan babu'),
    });
    expect(el.textContent).toContain('Bol rahi hoon');
    expect(buttonByText(el, /Dobara sun ke dekho/)).not.toBeNull();

    await act(async () => {
      buttonByText(el, /^Stop$/).click();
    });
    expect(tts.stopCalls).toBe(1);
    expect(buttonByText(el, /Awaaz sun ke dekho/)).not.toBeNull();
  });

  it('Voice Engine mic test streams live transcripts and reports permission errors', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'granted';
    setSpeechEngineForTests(speech);
    const el = await boot('settings/voice', readyData());

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Mic test karo"]')!.click();
    });
    await flushMicro();
    expect(speech.startCalls).toHaveLength(1);
    expect(speech.startCalls[0]).toMatchObject({ lang: 'hi-IN', preferOffline: false });

    await act(async () => {
      speech.emit({ type: 'partial', text: 'mera naam aakash hai' });
    });
    expect(el.querySelector('[data-testid="mic-test-live"]')?.textContent).toContain('mera naam aakash hai');
    await act(async () => {
      speech.emit({ type: 'final', text: 'Mera naam Aakash hai' });
    });
    expect(el.querySelector('[data-testid="mic-test-result"]')?.textContent).toContain('Mera naam Aakash hai');

    speech.permissionState = 'denied';
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Mic test karo"]')!.click();
    });
    await flushMicro();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Microphone ki permission nahi mili');
  });

  it('onboarding asks for real microphone permission through the speech engine', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'prompt';
    speech.requestResult = 'granted';
    setSpeechEngineForTests(speech);
    localStorage.clear();
    window.location.hash = '#/home';
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<App />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400);
    });
    expect(host.textContent).toContain('Namaste, main');

    await act(async () => {
      buttonByText(host!, /Shuru karo/).click();
    });
    await act(async () => {
      buttonByText(host!, /Abhi skip karo/).click();
    });
    expect(host.textContent).toContain('Sunne do, phir');

    await act(async () => {
      buttonByText(host!, /Allow mic/).click();
    });
    await flushMicro();
    expect(speech.requestCalls).toBe(1);
    expect(buttonByText(host!, /Allowed/)).not.toBeNull();
    await act(async () => {
      buttonByText(host!, /Aage badho/).click();
    });
    expect(host.textContent).toContain('Taaki phone Vani');
  });

  it('Permissions page requests the real mic permission and reports OS denials', async () => {
    const speech = new FakeSpeechEngine();
    speech.permissionState = 'prompt';
    speech.requestResult = 'granted';
    setSpeechEngineForTests(speech);
    const el = await boot('settings/permissions', readyData());

    await act(async () => {
      buttonByText(el, /Allow mic/).click();
    });
    await flushMicro();
    expect(speech.requestCalls).toBe(1);
    expect(buttonByText(el, /Allowed/)).not.toBeNull();

    // Revoke in-app, then simulate the OS denying the next dialog.
    await act(async () => {
      buttonByText(el, /Allowed/).click();
    });
    speech.permissionState = 'prompt';
    speech.requestResult = 'denied';
    await act(async () => {
      buttonByText(el, /Allow mic/).click();
    });
    await flushMicro();
    expect(speech.requestCalls).toBe(2);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Mic permission deny ho gayi');

    // The user re-opens the system dialog from Settings (can ask again).
    speech.permissionState = 'prompt';
    await act(async () => {
      buttonByText(el, /Sab allow karo/).click();
    });
    await flushMicro();
    expect(speech.requestCalls).toBe(3);
    expect(el.textContent).toContain('8 of 9 allowed');
  });
});
