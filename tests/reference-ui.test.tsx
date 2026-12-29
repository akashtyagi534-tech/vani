// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, STORAGE_KEY, type AppData } from '../src/store/state';
import { DEFAULT_THEME, getTheme } from '../src/lib/themes';
import {
  setSpeechEngineForTests,
  type SpeechEngine,
  type SpeechEvent,
  type SpeechPermission,
  type SpeechStartOptions,
} from '../src/lib/voice';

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

class MiniSpeech implements SpeechEngine {
  readonly kind = 'native' as const;
  listeners = new Set<(ev: SpeechEvent) => void>();
  permissionState: SpeechPermission = 'granted';
  startCalls: SpeechStartOptions[] = [];
  async available() { return true; }
  async permission() { return this.permissionState; }
  async requestPermission() { return this.permissionState; }
  async start(opts: SpeechStartOptions = {}) { this.startCalls.push(opts); }
  async stop() {}
  async cancel() {}
  subscribe(listener: (ev: SpeechEvent) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => makeCtx()) as unknown as HTMLCanvasElement['getContext'];
  Element.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.requestAnimationFrame = vi.fn(() => 0) as unknown as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = vi.fn();
  class RO { observe() {} unobserve() {} disconnect() {} }
  (globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  (window as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  window.matchMedia = window.matchMedia ?? ((q: string) => ({
    matches: false, media: q, onchange: null,
    addListener: () => {}, removeListener: () => {},
    addEventListener: () => {}, removeEventListener: () => {},
    dispatchEvent: () => false,
  }) as unknown as MediaQueryList);
});

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function readyData(): AppData {
  return { ...createInitialData(1_700_000_000_000), onboardingDone: true };
}

async function boot(route: string, data = readyData()) {
  localStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  window.location.hash = `#/${route}`;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => { root!.render(<App />); });
  await act(async () => { await vi.advanceTimersByTimeAsync(1400); });
  return host;
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function buttonByText(el: HTMLElement, pattern: RegExp): HTMLButtonElement {
  const btn = Array.from(el.querySelectorAll('button')).find((b) => pattern.test((b.textContent || '').trim()));
  if (!btn) throw new Error(`No button matching ${pattern}`);
  return btn;
}

async function flushMicro(times = 5) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => { await Promise.resolve(); });
  }
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(async () => {
  if (root) { await act(async () => { root!.unmount(); }); root = null; }
  if (host) { host.remove(); host = null; }
  setSpeechEngineForTests(null);
  vi.useRealTimers();
});

describe('v0.9.0 Reference UI & Flows', () => {
  it('defaults to cyber neon companion theme and falls back to cyber on unknown theme ids', async () => {
    expect(DEFAULT_THEME).toBe('cyber');
    expect(getTheme('unknown-id').id).toBe('cyber');
    await boot('home');
    expect(document.documentElement.getAttribute('data-theme')).toBe('cyber');
  });

  it('opens the slide-out drawer, filters items, and navigates to Persona', async () => {
    const el = await boot('home');
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="More modules"]')!.click();
    });
    expect(el.querySelector('[role="dialog"][aria-label="Vani menu"]')).not.toBeNull();
    const search = el.querySelector<HTMLInputElement>('input[placeholder="Settings me dhundo"]')!;
    await act(async () => { typeInto(search, 'Persona'); });
    await act(async () => { buttonByText(el, /^Persona$/).click(); });
    expect(window.location.hash).toBe('#/settings/persona');
    expect(el.textContent).toContain('Dance karo');
  });

  it('toggles Dance mode on Persona page', async () => {
    const el = await boot('settings/persona');
    await act(async () => { buttonByText(el, /Dance karo/).click(); });
    expect(el.textContent).toContain('Stop dance');
    expect(el.querySelector('.orb-dance')).not.toBeNull();
  });

  it('shows Notifications announcement and clears it on Sab hatao', async () => {
    const el = await boot('notifications');
    expect(el.textContent).toContain('Vani Ultra 2.9.0');
    expect(el.textContent).toContain('1 notification');
    await act(async () => { buttonByText(el, /Sab hatao/).click(); });
    expect(el.textContent).toContain('Sab saaf hai');
  });

  it('renders Scan HUD, Yaadein memory CRUD, and built-in macros', async () => {
    const scanEl = await boot('scan');
    expect(scanEl.textContent).toContain('Scanner · Vani Vision');
    expect(scanEl.textContent).toContain('Camera / Gallery');
    await act(async () => { root!.unmount(); root = null; host!.remove(); host = null; });

    const yEl = await boot('yaadein');
    expect(yEl.textContent).toContain('Sikhe hue tasks');
    const memInput = yEl.querySelector<HTMLInputElement>('input[placeholder="Nayi yaad likho…"]')!;
    await act(async () => { typeInto(memInput, 'Meri chai bina cheeni'); });
    await act(async () => { buttonByText(yEl, /^Add$/).click(); });
    expect(yEl.textContent).toContain('Meri chai bina cheeni');
  });

  it('keeps WhatsApp, Telegram, and imo auto-reply switches OFF by default and toggles cleanly', async () => {
    const el = await boot('settings/messages');
    const wa = el.querySelector<HTMLButtonElement>('button[aria-label="WhatsApp auto-reply"]')!;
    const tg = el.querySelector<HTMLButtonElement>('button[aria-label="Telegram auto-reply"]')!;
    const imo = el.querySelector<HTMLButtonElement>('button[aria-label="imo auto-reply"]')!;
    expect(wa.getAttribute('aria-checked')).toBe('false');
    expect(tg.getAttribute('aria-checked')).toBe('false');
    expect(imo.getAttribute('aria-checked')).toBe('false');
    await act(async () => { tg.click(); });
    expect(tg.getAttribute('aria-checked')).toBe('true');
  });

  it('hands off the center mic FAB from non-Home tabs into live listening on Home', async () => {
    const speech = new MiniSpeech();
    setSpeechEngineForTests(speech);
    const el = await boot('yaadein');
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button.nav-mic-fab[aria-label="Speak to Vani"]')!.click();
    });
    await flushMicro();
    expect(window.location.hash).toBe('#/home');
    expect(speech.startCalls).toHaveLength(1);
    expect(el.querySelector('button.nav-mic-fab[aria-label="Stop listening"]')).not.toBeNull();
  });
});
