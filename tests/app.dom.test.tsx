// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, maskKey, STORAGE_KEY, type AppData } from '../src/store/state';
import { PAGES } from '../src/screens/settings/registry';
import { buildBackup } from '../src/lib/backup';
import { WEB_SECRETS_KEY } from '../src/lib/secrets';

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
  const btn = Array.from(container.querySelectorAll('button')).find((b) => pattern.test(b.textContent || ''));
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
    expect(el.querySelector('.bottom-nav')).not.toBeNull();
    expect(window.location.hash).toBe('#/home');
  });

  it('renders home with greeting, orb, theme tokens and bottom nav', async () => {
    const data = readyData();
    data.settings = { ...data.settings, userName: 'Aakash', theme: 'aurora', orbStyle: 'solar' };
    const el = await boot('home', data);
    expect(el.textContent).toContain('Aakash');
    expect(el.querySelector('canvas')).not.toBeNull();
    expect(el.querySelectorAll('.bottom-nav .nav-item').length).toBe(4);
    expect(document.documentElement.getAttribute('data-theme')).toBe('aurora');
    // canvas drawing was actually exercised (once per effect; rAF is stubbed)
    expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalled();
  });

  it('navigates between tabs via the bottom nav', async () => {
    const el = await boot('home', readyData());
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('.bottom-nav .nav-item'));
    expect(buttons.length).toBe(4);
    await act(async () => {
      buttons[1].click();
    });
    expect(window.location.hash).toBe('#/chat');
    expect(el.querySelector('input[aria-label="Message"]')).not.toBeNull();
    await act(async () => {
      buttons[2].click();
    });
    expect(window.location.hash).toBe('#/play');
    await act(async () => {
      buttons[3].click();
    });
    expect(window.location.hash).toBe('#/settings');
    expect(el.textContent).toContain('Settings');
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
    await flush(300);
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
  });

  it('renders all 21 settings pages', async () => {
    expect(PAGES.length).toBe(21);
    const data = readyData();
    for (const p of PAGES) {
      const el = await boot(`settings/${p.id}`, data);
      expect(el.textContent!.length, `settings/${p.id} produced an empty screen`).toBeGreaterThan(30);
      expect(el.textContent, `settings/${p.id} hit settings NotFound`).not.toContain('Ye settings page nahi mila');
      expect(el.textContent, `settings/${p.id} hit route NotFound`).not.toContain('Ye page nahi mila');
      expect(window.location.hash).toBe(`#/settings/${p.id}`);
      await cleanup();
    }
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

  it('opens the secret settings page only after the passcode', async () => {
    const data = readyData();
    data.secretUnlocked = false;
    const el = await boot('settings/secret', data);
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
