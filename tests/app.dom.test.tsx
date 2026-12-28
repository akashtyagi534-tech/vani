// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, STORAGE_KEY, type AppData } from '../src/store/state';
import { PAGES } from '../src/screens/settings/registry';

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
  vi.useRealTimers();
});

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

  it('sends a chat message and gets the local demo reply', async () => {
    const data = readyData();
    data.conversations = [];
    data.activeConversationId = null;
    const el = await boot('chat', data);
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Message"]');
    expect(input).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(input!, 'chai banao');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(el.textContent).toContain('chai banao');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(el.textContent).toContain('adrak-elaichi');
    expect(el.textContent).toContain('Dobara bolo');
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
