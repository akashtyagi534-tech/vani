// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import App from '../src/App';
import { createInitialData, STORAGE_KEY, type AppData } from '../src/store/state';
import { AppProvider } from '../src/store/AppStore';
import { AppDrawer } from '../src/ui/AppDrawer';
import {
  PATTERN_HASH_KEY,
  PATTERN_SALT_KEY,
  PIN_HASH_KEY,
  PIN_LENGTH_KEY,
  PIN_SALT_KEY,
  SESSION_KEY,
  hashPattern,
  hashPin,
  makeSalt,
} from '../src/lib/lock/appLock';
import { SESSION_KEY as STUDY_SESSION_KEY, parseStudySessionValue } from '../src/lib/study';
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

function patternValues(pattern: number[], salt = makeSalt()): Record<string, string | number> {
  return { [PATTERN_SALT_KEY]: salt, [PATTERN_HASH_KEY]: hashPattern(pattern, salt) };
}

function patternOnlyData(pattern = [0, 1, 2, 4]): AppData {
  const base = readyData();
  return {
    ...base,
    flags: { ...base.flags, 'safety.appLock': true },
    values: { ...base.values, ...patternValues(pattern) },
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

/** Simulates dragging across pattern dots using pointerdown → pointerover → window pointerup. */
async function drawPattern(scope: HTMLElement, nodes: number[]) {
  const dots = Array.from(scope.querySelectorAll<HTMLButtonElement>('.pattern-dot'));
  if (dots.length !== 9) throw new Error(`Expected 9 pattern dots, got ${dots.length}`);
  await act(async () => {
    dots[nodes[0]].dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
  });
  for (const node of nodes.slice(1)) {
    await act(async () => {
      dots[node].dispatchEvent(new Event('pointerover', { bubbles: true }));
    });
  }
  await act(async () => {
    window.dispatchEvent(new Event('pointerup', { bubbles: true }));
  });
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

describe('3×3 pattern App Lock UI (gate)', () => {
  it('boots into pattern mode for a pattern-only lock, rejects a wrong draw and unlocks with the right one', async () => {
    const el = await boot('home', patternOnlyData([0, 1, 2, 4]));
    const overlay = el.querySelector<HTMLElement>('.applock-overlay')!;
    expect(overlay).not.toBeNull();
    expect(overlay.textContent).toContain('3×3 pattern draw karke Vani kholo');
    expect(overlay.querySelectorAll('.pattern-dot')).toHaveLength(9);
    // PIN is not configured, so the pattern/PIN switch must not be offered.
    expect(overlay.querySelector('.applock-method-switch')).toBeNull();
    expect(overlay.querySelector('.applock-pad')).toBeNull();

    await drawPattern(overlay, [0, 1, 2]);
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Pattern kam se kam 4 dots ka hona chahiye.');
    // A too-short draw never consumes a brute-force attempt.
    await flushSave();
    expect(persisted().values['applock.failedAttempts']).toBe(0);

    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [0, 1, 2, 3]);
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat pattern. 4 koshish baaki.');

    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [4, 2, 1, 0]);
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat pattern. 3 koshish baaki.');

    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [0, 1, 2, 4]);
    expect(el.querySelector('.applock-overlay')).toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toBe('1');
  }, 20_000);

  it('shares the brute-force lockout between pattern and PIN and lets the user switch methods when both exist', async () => {
    const base = readyData();
    const pinSalt = makeSalt();
    const data: AppData = {
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: {
        ...base.values,
        ...patternValues([0, 3, 6, 7]),
        [PIN_SALT_KEY]: pinSalt,
        [PIN_HASH_KEY]: hashPin('2468', pinSalt),
        [PIN_LENGTH_KEY]: 4,
      },
    };
    const el = await boot('home', data);
    const first = el.querySelector<HTMLElement>('.applock-overlay')!;
    // Pattern is the default method when configured.
    expect(first.textContent).toContain('3×3 pattern draw karke Vani kholo');
    expect(first.querySelector('.applock-method-switch')).not.toBeNull();

    await clickButton(first, /^PIN$/);
    const pinOverlay = el.querySelector<HTMLElement>('.applock-overlay')!;
    expect(pinOverlay.querySelector('.applock-pad')).not.toBeNull();
    expect(pinOverlay.textContent).toContain('4-digit PIN daal kar Vani kholo');

    const press = async (pin: string) => {
      for (const digit of pin) {
        const btn = Array.from(el.querySelectorAll<HTMLButtonElement>('.applock-key')).find((b) => (b.textContent || '').trim() === digit)!;
        await act(async () => {
          btn.click();
        });
      }
    };
    await press('0000');
    await press('0000');
    expect(el.querySelector('.applock-overlay')!.textContent).toContain('Galat PIN. 3 koshish baaki.');

    // Switch back to pattern: the attempt counter is shared, so only 3 tries remain.
    await clickButton(el.querySelector<HTMLElement>('.applock-overlay')!, /^Pattern$/);
    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [0, 1, 2, 3]);
    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [0, 1, 2, 4]);
    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [1, 2, 3, 5]);
    const lockedOverlay = el.querySelector<HTMLElement>('.applock-overlay')!;
    expect(lockedOverlay.textContent).toContain('Bahut baar galat pattern. 30 second baad try karo.');
    expect(Array.from(lockedOverlay.querySelectorAll<HTMLButtonElement>('.pattern-dot')).every((b) => b.disabled)).toBe(true);

    // Correct pattern is ignored while locked out.
    await drawPattern(lockedOverlay, [0, 3, 6, 7]);
    expect(el.querySelector('.applock-overlay')).not.toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_100);
    });
    await drawPattern(el.querySelector<HTMLElement>('.applock-overlay')!, [0, 3, 6, 7]);
    expect(el.querySelector('.applock-overlay')).toBeNull();
  });
});

describe('3×3 pattern App Lock UI (settings)', () => {
  it('sets a pattern with draw-twice confirmation, stores only a hash, and removes PIN without disarming', async () => {
    const el = await boot('settings/applock', readyData());
    expect(el.textContent).toContain('Pattern: Set nahi');

    // Too-short draw is rejected.
    await drawPattern(el, [0, 1, 2]);
    expect(el.textContent).toContain('Pattern kam se kam 4 dots ka hona chahiye.');
    expect(el.textContent).toContain('Pattern: Set nahi');

    // First draw arms "confirm" step, second mismatching draw resets both.
    await drawPattern(el, [0, 1, 2, 4]);
    expect(el.textContent).toContain('Ab wahi pattern dobara draw karo confirm karne ke liye.');
    await drawPattern(el, [0, 1, 2, 5]);
    expect(el.textContent).toContain('Dono pattern match nahi kiye. Pehle se dobara banao.');
    expect(el.textContent).toContain('Pattern: Set nahi');

    await drawPattern(el, [0, 1, 2, 4]);
    await drawPattern(el, [0, 1, 2, 4]);
    await flushSave();

    expect(el.textContent).toContain('Pattern set ho gaya aur App Lock ON hai');
    expect(el.textContent).toContain('Pattern: Set hai');
    expect(el.textContent).toContain('App Lock: ON');
    // The hash rounds are synchronous and can take a moment under fake timers; state should be persisted.
    const saved = persisted();
    expect(saved.flags['safety.appLock']).toBe(true);
    expect(saved.values[PATTERN_HASH_KEY]).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.values[PATTERN_SALT_KEY]).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(saved.values)).not.toContain('0-1-2-4');
    expect('applock.pattern' in saved.values).toBe(false);
    expect(saved.values[PATTERN_HASH_KEY]).not.toBe(saved.values[PIN_HASH_KEY]);

    // Add a PIN too, then remove it: the lock must stay armed and enabled via the pattern.
    const pinInput = el.querySelector<HTMLInputElement>('input[aria-label="Naya PIN"]')!;
    const confirmInput = el.querySelector<HTMLInputElement>('input[aria-label="PIN confirm karo"]')!;
    await act(async () => {
      typeInto(pinInput, '2468');
      typeInto(confirmInput, '2468');
    });
    await clickButton(el, /PIN set karo aur App Lock ON karo/);
    await flushSave();
    expect(el.textContent).toContain('PIN: Set hai');
    expect(persisted().values[PIN_HASH_KEY]).toMatch(/^[0-9a-f]{64}$/);

    await clickButton(el, /PIN hatao/);
    expect(el.textContent).toContain('Pakka? PIN hatne ke baad App Lock sirf pattern se khulega.');
    await clickButton(el, /Haan, hatao/);
    await flushSave();
    const afterPinRemove = persisted();
    expect(afterPinRemove.values[PIN_HASH_KEY]).toBe('');
    expect(afterPinRemove.values[PIN_LENGTH_KEY]).toBe(0);
    expect(afterPinRemove.flags['safety.appLock']).toBe(true);
    expect(el.textContent).toContain('PIN hata diya — ab App Lock pattern se khulega.');
    expect(el.textContent).toContain('App Lock: ON');

    // Now remove the pattern: with no PIN left, the lock disarms.
    const patternRemove = Array.from(el.querySelectorAll('button')).filter((b) => /Pattern hatao/.test(b.textContent || ''))[0];
    await act(async () => {
      patternRemove.click();
    });
    expect(el.textContent).toContain('Pakka? Pattern hatne ke baad App Lock OFF ho jayega.');
    await clickButton(el, /Haan, hatao/);
    await flushSave();
    const disarmed = persisted();
    expect(disarmed.flags['safety.appLock']).toBe(false);
    expect(disarmed.values[PATTERN_HASH_KEY]).toBe('');
    expect(el.textContent).toContain('App Lock: OFF');
  });
});

describe('Group Reports tool UI', () => {
  it('shows live preview, requires explicit confirmation before opening WhatsApp, and saves new templates', async () => {
    const openSpy = vi.fn();
    vi.stubGlobal('open', openSpy);
    const el = await boot('tools/reports', readyData());
    expect(el.textContent).toContain('Saved templates');
    expect(el.textContent).toContain('Daily Update');
    expect(el.querySelector('[data-testid="report-preview"]')!.textContent).toContain('{date}');
    expect(el.querySelector('[data-testid="report-missing"]')!.textContent).toContain('{date}');

    const senderInput = el.querySelector<HTMLInputElement>('input[aria-label="Value sender"]')!;
    const dateInput = el.querySelector<HTMLInputElement>('input[aria-label="Value date"]')!;
    await act(async () => {
      typeInto(senderInput, 'Asha');
      typeInto(dateInput, '29 Dec');
    });
    expect(el.querySelector('[data-testid="report-preview"]')!.textContent).toContain('29 Dec');
    expect(el.querySelector('[data-testid="report-preview"]')!.textContent).toContain('— Asha');
    expect(el.querySelector('[data-testid="report-missing"]')!.textContent).not.toContain('{date}');
    expect(el.querySelector('[data-testid="report-missing"]')!.textContent).toContain('{done}');

    // Clicking send only opens the confirm panel — nothing is opened or sent yet.
    await clickButton(el, /WhatsApp par bhejo/);
    expect(openSpy).not.toHaveBeenCalled();
    const confirm = el.querySelector<HTMLElement>('[data-testid="report-confirm"]')!;
    expect(confirm).not.toBeNull();
    expect(confirm.textContent).toContain('Vani khud message send nahi karti');
    expect(confirm.textContent).toContain('29 Dec');
    expect(confirm.textContent).toContain('WhatsApp me tum khud chat choose karoge');

    // Editing a value cancels the pending confirmation.
    await act(async () => {
      typeInto(el.querySelector<HTMLInputElement>('input[aria-label="Value date"]')!, '30 Dec');
    });
    expect(el.querySelector('[data-testid="report-confirm"]')).toBeNull();
    expect(openSpy).not.toHaveBeenCalled();

    await act(async () => {
      typeInto(el.querySelector<HTMLInputElement>('input[aria-label="WhatsApp number"]')!, '+91 98765 43210');
    });
    await clickButton(el, /WhatsApp par bhejo/);
    await clickButton(el, /Haan, WhatsApp kholo/);
    expect(openSpy).toHaveBeenCalledTimes(1);
    const openedUrl = String(openSpy.mock.calls[0][0]);
    expect(openedUrl.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    expect(decodeURIComponent(openedUrl.split('text=')[1])).toContain('30 Dec');
    expect(el.querySelector('[data-testid="report-confirm"]')).toBeNull();
    expect(el.textContent).toContain('WhatsApp khul gaya');

    // Create and save a new template with a placeholder.
    await clickButton(el, /Naya template/);
    await act(async () => {
      typeInto(el.querySelector<HTMLInputElement>('input[aria-label="Template ka naam"]')!, 'Attendance');
      typeInto(el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Template ka body"]')!, 'Aaj {count} log present the — {sender}');
    });
    expect(el.querySelector('[data-testid="report-preview"]')!.textContent).toContain('{count}');
    await clickButton(el, /Template save karo/);
    await flushSave();
    const saved = persisted();
    const custom = saved.reportTemplates.find((tpl) => tpl.name === 'Attendance');
    expect(custom).toBeTruthy();
    expect(custom!.body).toBe('Aaj {count} log present the — {sender}');
    expect(el.textContent).toContain('Attendance');

    // Invalid template is rejected with a Hinglish error.
    await clickButton(el, /Naya template/);
    await act(async () => {
      typeInto(el.querySelector<HTMLInputElement>('input[aria-label="Template ka naam"]')!, 'Broken');
      typeInto(el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Template ka body"]')!, 'Broken {brace');
    });
    await clickButton(el, /Template save karo/);
    expect(el.textContent).toContain('Curly braces { } theek se match nahi kar rahe');

    // Delete the custom template.
    await clickButton(el, /^Attendance$/);
    await clickButton(el, /Delete/);
    await flushSave();
    expect(persisted().reportTemplates.some((tpl) => tpl.name === 'Attendance')).toBe(false);
  });

  it('lists Group Reports and the new Study Mode route in the drawer and routes', async () => {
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
    expect(host.textContent).toContain('Group Reports');
    expect(host.textContent).toContain('Study Mode');
    await cleanup();

    const el = await boot('settings/study', readyData());
    expect(el.textContent).toContain('Asli Study Mode timer');
    expect(el.textContent).not.toContain('Session length');
  });
});

describe('Study Mode timer UI', () => {
  const T0 = 1_700_000_000_000;

  it('counts down, pauses/resumes, completes with a summary and saves note + RAG index', async () => {
    vi.setSystemTime(T0);
    const el = await boot('settings/study', readyData());
    expect(el.querySelector('[data-testid="study-clock"]')).toBeNull();

    await clickButton(el, /^15 min$/);
    await clickButton(el, /Session shuru karo \(15 min\)/);
    expect(el.querySelector('[data-testid="study-clock"]')!.textContent).toBe('15:00');
    expect(el.textContent).toContain('Running');
    await flushSave();
    const active = parseStudySessionValue(persisted().values[STUDY_SESSION_KEY]);
    expect(active).not.toBeNull();
    expect(active!.status).toBe('running');
    expect(persisted().flags['safety.studyMode']).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(el.querySelector('[data-testid="study-clock"]')!.textContent).toBe('14:00');

    // Pause freezes the countdown even while time passes.
    await clickButton(el, /Pause/);
    expect(el.textContent).toContain('Paused');
    await flushSave();
    expect(parseStudySessionValue(persisted().values[STUDY_SESSION_KEY])!.status).toBe('paused');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(el.querySelector('[data-testid="study-clock"]')!.textContent).toBe('14:00');

    // Resume continues from the same remaining time.
    await clickButton(el, /Resume/);
    expect(el.textContent).toContain('Running');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(el.querySelector('[data-testid="study-clock"]')!.textContent).toBe('13:30');

    // Jump to just before the end, then let it complete naturally.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(13 * 60_000 + 29_000);
    });
    expect(el.querySelector('[data-testid="study-clock"]')!.textContent).toBe('00:01');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_500);
    });
    await flushSave();

    const summary = el.querySelector<HTMLElement>('[data-testid="study-summary"]')!;
    expect(summary).not.toBeNull();
    expect(summary.textContent).toContain('Session complete');
    expect(summary.textContent).toContain('15 min');
    const done = persisted();
    expect(done.values[STUDY_SESSION_KEY]).toBe('');
    expect(done.flags['safety.studyMode']).toBe(false);
    expect(done.studyLog).toHaveLength(1);
    expect(done.studyLog[0].completed).toBe(true);
    expect(done.studyLog[0].focusedMs).toBe(15 * 60_000);
    expect(done.studyLog[0].pauses).toBe(1);
    expect(el.querySelector('[data-testid="study-clock"]')).toBeNull();

    // Optional note → local file + RAG.
    await act(async () => {
      typeInto(el.querySelector<HTMLTextAreaElement>('textarea[aria-label="Session note"]')!, 'Algebra revise kiya, quadratic doubt hai');
    });
    await clickButton(el, /Note save karo/);
    await clickButton(el, /RAG me index karo/);
    await flushSave();
    const saved = persisted();
    const note = saved.localFiles.find((file) => file.name === 'study-note-1.md');
    expect(note).toBeTruthy();
    expect(note!.content).toContain('Algebra revise kiya, quadratic doubt hai');
    expect(note!.content).toContain('15 min focused');
    expect(localStorage.getItem(RAG_STORAGE_KEY) || '').toContain('Study Mode session');
    expect(localStorage.getItem(RAG_STORAGE_KEY) || '').toContain('Algebra revise kiya');
    expect(el.textContent).toContain('Recent sessions');
  });

  it('supports early finish with an explicit confirmation and keeps the partial session', async () => {
    vi.setSystemTime(T0);
    const el = await boot('settings/study', readyData());
    await clickButton(el, /^25 min$/);
    await clickButton(el, /Session shuru karo/);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(el.querySelector('[data-testid="study-clock"]')!.textContent).toBe('15:00');

    await clickButton(el, /Early khatam karo/);
    expect(el.textContent).toContain('Pakka? Abhi tak ka focus history me save ho jayega');
    await clickButton(el, /Haan, khatam karo/);
    await flushSave();

    const summary = el.querySelector<HTMLElement>('[data-testid="study-summary"]')!;
    expect(summary.textContent).toContain('Session early khatam');
    expect(summary.textContent).toContain('10 min');
    const saved = persisted();
    expect(saved.studyLog[0].completed).toBe(false);
    expect(saved.studyLog[0].focusedMs).toBe(10 * 60_000);
    expect(saved.values[STUDY_SESSION_KEY]).toBe('');
    expect(saved.flags['safety.studyMode']).toBe(false);

    // A persisted running session in local state is picked up after reopening the page.
    localStorage.clear();
    sessionStorage.clear();
    const stored = readyData();
    const running = {
      id: 'study-1',
      startedAt: Date.now() - 5 * 60_000,
      endsAt: Date.now() + 10 * 60_000,
      plannedSec: 15 * 60,
      pausedAt: null,
      pausedTotalMs: 0,
      pauses: 0,
      status: 'running',
    };
    await cleanup();
    const el2 = await boot('settings/study', { ...stored, values: { ...stored.values, [STUDY_SESSION_KEY]: JSON.stringify(running) } });
    // Boot takes 1.4 s of fake time, so the restored clock is 09:59 (ceil of 10 min − 1.4 s).
    expect(el2.querySelector('[data-testid="study-clock"]')!.textContent).toBe('09:59');
    expect(el2.textContent).toContain('Running');
  });

  it('StudyTool links to the Study Mode timer', async () => {
    const el = await boot('tools/study', readyData());
    expect(el.textContent).toContain('Study Mode timer kholo');
    await clickButton(el, /Study Mode timer kholo/);
    expect(el.textContent).toContain('Asli Study Mode timer');
  });
});

describe('Hydration safety for the new UI state', () => {
  it('clears a corrupt study session on boot and drops plaintext pattern fields', async () => {
    const base = readyData();
    const el = await boot('home', {
      ...base,
      values: { ...base.values, [STUDY_SESSION_KEY]: '{broken', 'applock.pattern': '0-1-2-4' },
    });
    await flushSave();
    const saved = persisted();
    expect(saved.values[STUDY_SESSION_KEY]).toBe('');
    expect('applock.pattern' in saved.values).toBe(false);
    expect(el.querySelector('.applock-overlay')).toBeNull();
  });
});

describe('Look & Voice Style presets (Settings → Persona)', () => {
  it('applies a clean-room companion preset to voice, theme, orb, mood and avatar in one tap', async () => {
    const el = await boot('settings/persona', readyData());
    expect(el.querySelector('[data-testid="style-presets"]')).not.toBeNull();
    expect(el.textContent).toContain('Warm Companion');
    expect(el.textContent).toContain('Vani Classic');
    expect(el.querySelector('[data-preset="classic"]')!.getAttribute('data-active')).toBe('true');

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Warm Companion preset lagao"]')!.click();
    });
    await flushSave();
    expect(el.querySelector('[data-preset="warm"]')!.getAttribute('data-active')).toBe('true');
    expect(el.querySelector('[data-testid="style-preset-notice"]')!.textContent).toContain('Warm Companion');
    const warm = persisted();
    expect(warm.settings.theme).toBe('rosewood');
    expect(warm.settings.orbStyle).toBe('nebula');
    expect(warm.settings.orbTint).toBe('#ff8fb8');
    expect(warm.settings.mood).toBe('loving');
    expect(warm.settings.ttsRate).toBe(0.98);
    expect(warm.settings.pitch).toBe(1.12);
    expect(warm.values['voice.lang']).toBe('hi-IN');
    expect(warm.values['style.preset']).toBe('warm');
    expect(warm.flags['ui.avatar3d']).toBe(true);
    // Nothing brand-related is stored, and no third-party asset is involved.
    expect(localStorage.getItem(STORAGE_KEY) || '').not.toMatch(/maya/i);

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Sharp Pro preset lagao"]')!.click();
    });
    await flushSave();
    const pro = persisted();
    expect(pro.settings.theme).toBe('obsidian');
    expect(pro.settings.font).toBe('mono');
    expect(pro.settings.ttsRate).toBe(1.08);
    expect(pro.values['voice.lang']).toBe('en-IN');
    expect(pro.values['style.preset']).toBe('pro');
    expect(pro.flags['ui.avatar3d']).toBe(false);
    expect(el.querySelector('[data-preset="warm"]')!.getAttribute('data-active')).toBe('false');

    await act(async () => {
      el.querySelector<HTMLButtonElement>('button[aria-label="Vani Classic preset lagao"]')!.click();
    });
    await flushSave();
    const classic = persisted();
    expect(classic.settings.theme).toBe('frost');
    expect(classic.settings.mood).toBe('chill');
    expect(classic.settings.ttsRate).toBe(1);
    expect(classic.settings.pitch).toBe(1);
    expect(classic.values['style.preset']).toBe('classic');
  });
});
