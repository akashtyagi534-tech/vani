// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, STORAGE_KEY, type AppData } from '../src/store/state';
import { AppProvider } from '../src/store/AppStore';
import { AppDrawer } from '../src/ui/AppDrawer';
import {
  PIN_HASH_KEY,
  PIN_LENGTH_KEY,
  PIN_SALT_KEY,
  SESSION_KEY,
  hashPin,
  makeSalt,
} from '../src/lib/lock/appLock';
import { RAG_STORAGE_KEY } from '../src/lib/rag/engine';

beforeAll(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as HTMLCanvasElement['getContext'];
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

function armedData(pin = '2468'): AppData {
  const base = readyData();
  const salt = makeSalt();
  return {
    ...base,
    flags: { ...base.flags, 'safety.appLock': true },
    values: {
      ...base.values,
      [PIN_SALT_KEY]: salt,
      [PIN_HASH_KEY]: hashPin(pin, salt),
      [PIN_LENGTH_KEY]: pin.length,
    },
  };
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

async function boot(route: string, data: AppData) {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  window.location.hash = `#/${route}`;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<App />);
  });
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

function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function buttonByText(scope: HTMLElement, pattern: RegExp): HTMLButtonElement {
  const btn = Array.from(scope.querySelectorAll('button')).find((b) => pattern.test((b.textContent || '').trim()));
  if (!btn) throw new Error(`No button matching ${pattern}`);
  return btn;
}

async function clickButton(scope: HTMLElement, pattern: RegExp) {
  await act(async () => {
    buttonByText(scope, pattern).click();
  });
}

function pressKey(scope: HTMLElement, key: string) {
  const btn = Array.from(scope.querySelectorAll<HTMLButtonElement>('.applock-key')).find((b) => (b.textContent || '').trim() === key);
  if (!btn) throw new Error(`No lock key ${key}`);
  act(() => {
    btn.click();
  });
}

function pressPin(scope: HTMLElement, pin: string) {
  for (const digit of pin) pressKey(scope, digit);
}

function persisted(): AppData {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as AppData;
}

async function flushSave() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Real App Lock UI', () => {
  it('sets a hashed PIN in Settings, locks on demand, rejects wrong PINs and unlocks with the right one', async () => {
    const el = await boot('settings/applock', readyData());
    expect(el.textContent).toContain('Asli App Lock');
    expect(el.textContent).toContain('PIN: Set nahi');
    expect(el.querySelector('.applock-overlay')).toBeNull();

    const pinInput = el.querySelector<HTMLInputElement>('input[aria-label="Naya PIN"]')!;
    const confirmInput = el.querySelector<HTMLInputElement>('input[aria-label="PIN confirm karo"]')!;
    await act(async () => {
      typeInto(pinInput, '12ab34');
      typeInto(confirmInput, '1234');
    });
    await clickButton(el, /PIN set karo aur App Lock ON karo/);
    await flushSave();

    expect(el.textContent).toContain('App Lock ON hai');
    expect(el.querySelector('.applock-overlay')).toBeNull();
    const saved = persisted();
    expect(saved.flags['safety.appLock']).toBe(true);
    expect(saved.values[PIN_HASH_KEY]).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.values[PIN_HASH_KEY]).not.toContain('1234');
    expect(saved.values[PIN_LENGTH_KEY]).toBe(4);
    expect(saved.values['applock.pin']).toBeUndefined();
    expect(localStorage.getItem(STORAGE_KEY)).not.toContain('"1234"');

    await clickButton(el, /Abhi lock karo/);
    const overlay = el.querySelector<HTMLElement>('.applock-overlay');
    expect(overlay).not.toBeNull();
    expect(overlay!.textContent).toContain('App lock ON');
    expect(overlay!.textContent).toContain('4-digit PIN daal kar Vani kholo');

    pressPin(overlay!, '9999');
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat PIN. 4 koshish baaki.');
    expect(el.querySelector('.applock-overlay')).not.toBeNull();

    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '1234');
    expect(el.querySelector('.applock-overlay')).toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toBe('1');
    expect(el.textContent).toContain('Asli App Lock');
  }, 20_000);

  it('boots locked when armed, throttles after 5 wrong tries, unlocks with PIN, and re-locks on background', async () => {
    const el = await boot('home', armedData('2468'));
    expect(el.querySelector('.applock-overlay')).not.toBeNull();

    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '0000');
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat PIN. 4 koshish baaki.');
    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '0000');
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat PIN. 3 koshish baaki.');
    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '0000');
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat PIN. 2 koshish baaki.');
    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '0000');
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat PIN. 1 koshish baaki.');
    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '0000');

    const lockedOverlay = el.querySelector<HTMLElement>('.applock-overlay')!;
    expect(lockedOverlay.textContent).toContain('Bahut baar galat PIN. 30 second baad try karo.');
    expect(Array.from(lockedOverlay.querySelectorAll<HTMLButtonElement>('.applock-key')).every((b) => b.disabled)).toBe(true);

    // Even the correct PIN is ignored while the 30 s lockout is active.
    pressPin(lockedOverlay, '2468');
    expect(el.querySelector('.applock-overlay')).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_100);
    });
    expect(Array.from(el.querySelectorAll<HTMLButtonElement>('.applock-key')).some((b) => !b.disabled)).toBe(true);

    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '2468');
    expect(el.querySelector('.applock-overlay')).toBeNull();

    // Backgrounding the app locks it again (lock on background defaults ON).
    const original = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(el.querySelector('.applock-overlay')).not.toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
    if (original) Object.defineProperty(document, 'visibilityState', original);
    else Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });

    pressPin(el.querySelector<HTMLElement>('.applock-overlay')!, '2468');
    expect(el.querySelector('.applock-overlay')).toBeNull();
  });

  it('never shows the lock overlay for a legacy plaintext PIN that was dropped during hydration', async () => {
    const base = readyData();
    const legacy: AppData = {
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: { ...base.values, 'applock.pin': '1234' },
    };
    const el = await boot('home', legacy);
    expect(el.querySelector('.applock-overlay')).toBeNull();
    await flushSave();
    expect(persisted().flags['safety.appLock']).toBe(false);
    expect(persisted().values['applock.pin']).toBeUndefined();
  });
});

describe('Vibes screen', () => {
  it('shows vibe presets, updates Vani mood + persisted vibe on selection', async () => {
    const el = await boot('vibes', readyData());
    expect(el.textContent).toContain('Aaj ka vibe?');
    expect(el.textContent).toContain('Chill');
    expect(el.textContent).toContain('Vani ko vibe batao');

    await clickButton(el, /Party/);
    expect(el.textContent).toContain('Full masti');
    expect(el.textContent).toContain('Mood: Dramatic');
    await flushSave();
    expect(persisted().values['vibes.current']).toBe('party');
    expect(persisted().settings.mood).toBe('dramatic');

    await clickButton(el, /Gym \/ Energy/);
    expect(el.textContent).toContain('Mood: Happy');
    await flushSave();
    expect(persisted().values['vibes.current']).toBe('energy');
    expect(persisted().settings.mood).toBe('happy');
  });
});

describe('Whiteboard tool', () => {
  it('draws pointer strokes, undoes, saves an SVG note and indexes a summary in RAG', async () => {
    const el = await boot('tools/whiteboard', readyData());
    const canvas = el.querySelector<HTMLCanvasElement>('[data-testid="whiteboard-canvas"]')!;
    expect(canvas).toBeTruthy();
    expect(el.querySelector('[data-testid="whiteboard-stats"]')!.textContent).toBe('0 strokes · 0 pts');
    expect(buttonByText(el, /Save PNG/).disabled).toBe(true);

    await act(async () => {
      canvas.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    await act(async () => {
      canvas.dispatchEvent(new Event('pointermove', { bubbles: true }));
    });
    await act(async () => {
      canvas.dispatchEvent(new Event('pointerup', { bubbles: true }));
    });
    expect(el.querySelector('[data-testid="whiteboard-stats"]')!.textContent).toBe('1 strokes · 2 pts');
    expect(buttonByText(el, /Notes me save/).disabled).toBe(false);

    await clickButton(el, /Notes me save/);
    expect(el.querySelector('[data-testid="whiteboard-notice"]')!.textContent).toContain('whiteboard-1.svg');
    await flushSave();
    const note = persisted().localFiles.find((file) => file.name === 'whiteboard-1.svg');
    expect(note).toBeTruthy();
    expect(note!.content.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(note!.content).toContain('<path d="M 0 0 L 0 0"');

    await clickButton(el, /RAG me index karo/);
    expect(el.querySelector('[data-testid="whiteboard-notice"]')!.textContent).toContain('RAG Knowledge Base me index ho gaya');
    const ragRaw = localStorage.getItem(RAG_STORAGE_KEY) || '';
    expect(ragRaw).toContain('whiteboard-');
    expect(ragRaw).toContain('Whiteboard sketch');

    await clickButton(el, /Undo/);
    expect(el.querySelector('[data-testid="whiteboard-stats"]')!.textContent).toBe('0 strokes · 0 pts');
    expect(buttonByText(el, /Undo/).disabled).toBe(true);
  });
});

describe('AppDrawer parity entries', () => {
  it('lists Vibes and Whiteboard in the drawer', async () => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(
        <AppProvider>
          <AppDrawer open onClose={() => undefined} />
        </AppProvider>,
      );
    });
    expect(host.textContent).toContain('Vibes — music mood');
    expect(host.textContent).toContain('Whiteboard');
  });
});
