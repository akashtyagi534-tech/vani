// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, STORAGE_KEY, type AppData } from '../src/store/state';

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

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function readyData(overrides: Partial<AppData> = {}): AppData {
  return { ...createInitialData(1_700_000_000_000), onboardingDone: true, ...overrides };
}

async function boot(route: string, data: AppData = readyData()) {
  localStorage.clear();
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

async function flush(turns = 6) {
  for (let i = 0; i < turns; i += 1) {
    await act(async () => {
      await Promise.resolve();
      await vi.advanceTimersByTimeAsync(20);
    });
  }
}

function persisted(): AppData {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as AppData;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(async () => {
  await cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe('v3.3.0 Cyber Companion HUD & unified drawer', () => {
  it('renders the Cyber Companion Home HUD: VANI branding, online status, left rail, hero, mood buttons and dock', async () => {
    const el = await boot('home');

    expect(el.textContent).toContain('VANI');
    expect(el.textContent).toContain('Your AI Companion');
    expect(el.textContent).toContain('My Special Features');
    expect(el.querySelectorAll('.cyber-rail .cyber-rail-btn').length).toBe(6);
    expect(el.querySelectorAll('.cyber-mood-row .cyber-mood-btn').length).toBe(4);
    expect(el.querySelectorAll('.cyber-dock .cyber-dock-btn').length).toBe(6);
    expect(el.querySelector('button[aria-label="Play last reply"]')).not.toBeNull();
    expect(el.querySelector('button[aria-label="Stop speaking or listening"]')).not.toBeNull();
    expect(el.querySelector('button[aria-label="Clear reply"]')).not.toBeNull();
    expect(el.querySelector('button[aria-label="Toggle background voice mode"]')).not.toBeNull();
    expect(el.querySelector('button[aria-label="Toggle full screen"]')).not.toBeNull();
    expect(el.querySelector('button[aria-label="More modules"]')).not.toBeNull();
    expect(el.querySelector('input[aria-label="Message Vani"]')).not.toBeNull();
    expect(el.textContent).toContain('Gemini 2.5 Flash ✓');
  });

  it('keeps live voice / wake controls intact on the Cyber Home HUD', async () => {
    const el = await boot('home');
    expect(el.querySelector('button[aria-label="Wake word on karo"]')).not.toBeNull();
    expect(el.textContent).toContain('Wake off');
    expect(el.querySelector('button.nav-mic-fab[aria-label="Speak to Vani"]')).not.toBeNull();
  });

  it('switches into 3D bust Orb mode when logo toggle is tapped', async () => {
    const base = readyData();
    const el = await boot('home', { ...base, flags: { ...base.flags, 'ui.avatar3d': true } });
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Toggle portrait or orb mode"]')!.click();
    });
    expect(el.querySelectorAll('.cyber-hero-bg canvas').length).toBeGreaterThanOrEqual(1);
    expect(el.textContent).toContain('Ready,');
  });

  it('uses the big-title top bar with avatar bubble on custom settings pages', async () => {
    const el = await boot('settings/study');
    expect(el.querySelector('.topbar-title')?.textContent).toBe('Study Mode');
    expect(el.querySelector('.topbar .avatar-bubble')).not.toBeNull();
    expect(el.querySelector('.topbar button[aria-label="Back"]')).not.toBeNull();
  });

  it('opens the restyled drawer with logo tile, KAAM-KAAJ / SYSTEM / AUR groups and pill items', async () => {
    const el = await boot('home');
    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="More modules"]')!.click();
    });
    const panel = el.querySelector('.drawer-panel');
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('.drawer-logo')).not.toBeNull();
    expect(panel?.textContent).toContain('by akashtyagi534-tech');
    expect(panel?.querySelector('input[placeholder="Settings me dhundo"]')).not.toBeNull();

    const groups = Array.from(panel!.querySelectorAll('.drawer-group')).map((g) => (g.textContent || '').trim());
    expect(groups).toEqual(['KAAM-KAAJ', 'SYSTEM', 'AUR']);
    expect(panel!.textContent).not.toContain('VANI ULTRA (10 MODULES)');
    expect(panel!.querySelectorAll('.drawer-item').length).toBeGreaterThanOrEqual(20);
    expect(panel!.querySelector('.drawer-foot')?.textContent).toContain('v3.3.0');
  });

  it('renders Look & Voice Style presets as a horizontal card strip with orb thumbnails and working apply + preview actions', async () => {
    const el = await boot('settings/persona');
    const strip = el.querySelector('[data-testid="style-presets"]');
    expect(strip?.classList.contains('style-presets')).toBe(true);
    const cards = Array.from(strip!.querySelectorAll('.style-preset-card'));
    expect(cards.length).toBe(5);
    expect(strip!.querySelectorAll('.style-preset-thumb').length).toBe(5);
    expect(cards[0].getAttribute('data-active')).toBe('true');

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Warm Companion preset lagao"]')!.click();
    });
    await flush();
    expect(el.querySelector('[data-preset="warm"]')!.getAttribute('data-active')).toBe('true');
    expect(el.querySelector('[data-preset="classic"]')!.getAttribute('data-active')).toBe('false');
    expect(persisted().values['style.preset']).toBe('warm');
    expect(el.querySelector('[data-testid="style-preset-notice"]')?.textContent).toContain('Warm Companion');

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Warm Companion awaaz suno"]')!.click();
    });
    await flush();
    // Preview must never throw or navigate away (jsdom has no TTS, so the friendly notice shows).
    expect(window.location.hash).toBe('#/settings/persona');
    expect(el.querySelector('[data-testid="style-preset-notice"]')?.textContent).toMatch(/TTS|Warm Companion/);
  });

  it('shows the light scanner stage and Yaadein header avatar without breaking existing labels', async () => {
    const el = await boot('scan');
    expect(el.textContent).toContain('Scanner · Vani Vision');
    expect(el.querySelector('.scan-stage .scan-reticle')).not.toBeNull();
    expect(el.querySelector('.topbar .avatar-bubble')).not.toBeNull();
    await cleanup();

    const y = await boot('yaadein');
    expect(y.querySelector('.topbar .avatar-bubble')).not.toBeNull();
    expect(y.querySelector('button[aria-label="Notifications"]')).not.toBeNull();
    expect(y.textContent).toContain('Sikhe hue tasks');
  });
});
