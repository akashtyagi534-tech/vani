// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  VoiceError,
  setSpeechEngineForTests,
  useDictation,
  useWakeWord,
  type Dictation,
  type SpeechEngine,
  type SpeechEvent,
  type SpeechPermission,
  type SpeechStartOptions,
  type WakeController,
} from '../src/lib/voice';

class FakeSpeechEngine implements SpeechEngine {
  readonly kind = 'native' as const;
  listeners = new Set<(ev: SpeechEvent) => void>();
  availableResult = true;
  permissionState: SpeechPermission = 'prompt';
  requestResult: SpeechPermission = 'granted';
  startError: Error | null = null;
  startCalls: SpeechStartOptions[] = [];
  availableCalls = 0;
  permissionCalls = 0;
  requestCalls = 0;
  stopCalls = 0;
  cancelCalls = 0;

  async available() {
    this.availableCalls += 1;
    return this.availableResult;
  }
  async permission() {
    this.permissionCalls += 1;
    return this.permissionState;
  }
  async requestPermission() {
    this.requestCalls += 1;
    this.permissionState = this.requestResult;
    return this.permissionState;
  }
  async start(opts: SpeechStartOptions = {}) {
    this.startCalls.push(opts);
    if (this.startError) throw this.startError;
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

let engine: FakeSpeechEngine;
let host: HTMLDivElement | null = null;
let root: Root | null = null;
let dict: Dictation | null = null;
let wake: WakeController | null = null;

async function mount(node: React.ReactNode) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
  await settle();
}

async function rerender(node: React.ReactNode) {
  await act(async () => {
    root!.render(node);
  });
  await settle();
}

/** Flush pending microtasks (engine promises resolve immediately in these fakes). */
async function settle(times = 4) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function unmount() {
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

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  engine = new FakeSpeechEngine();
  setSpeechEngineForTests(engine);
  dict = null;
  wake = null;
});

afterEach(async () => {
  await unmount();
  setSpeechEngineForTests(null);
  vi.useRealTimers();
});

/* ─────────────────────────── useDictation ─────────────────────────── */

type DictProps = {
  lang?: string;
  preferOffline?: boolean;
  idleTimeoutMs?: number;
  onFinal?: (text: string) => void;
  onError?: (code: string, message: string) => void;
  onEnd?: (reason: string) => void;
};

function DictHarness({ lang = 'hi-IN', preferOffline = true, idleTimeoutMs = 0, onFinal, onError, onEnd }: DictProps) {
  dict = useDictation({
    lang,
    preferOffline,
    idleTimeoutMs,
    onFinal: (t) => onFinal?.(t),
    onError: (c, m) => onError?.(c, m),
    onEnd: (r) => onEnd?.(r),
  });
  return null;
}

describe('useDictation', () => {
  it('prompts for permission, streams partials + RMS, and finishes on the final transcript', async () => {
    const finals: string[] = [];
    await mount(<DictHarness onFinal={(t) => finals.push(t)} />);
    expect(dict!.state).toBe('idle');
    expect(dict!.listening).toBe(false);

    let started = false;
    await act(async () => {
      started = await dict!.start();
    });
    expect(started).toBe(true);
    expect(engine.permissionCalls).toBe(1);
    expect(engine.requestCalls).toBe(1);
    expect(engine.startCalls[0]).toEqual({ lang: 'hi-IN', preferOffline: true, partialResults: true, maxResults: 1 });
    expect(dict!.state).toBe('listening');
    expect(dict!.listening).toBe(true);

    await act(async () => {
      engine.emit({ type: 'ready' });
      engine.emit({ type: 'rms', value: 0.45 });
      engine.emit({ type: 'partial', text: 'namaste' });
    });
    expect(dict!.rms).toBe(0.45);
    expect(dict!.partial).toBe('namaste');
    expect(dict!.state).toBe('listening');

    await act(async () => {
      engine.emit({ type: 'final', text: '  Namaste Vani  ' });
    });
    expect(finals).toEqual(['Namaste Vani']);
    expect(dict!.state).toBe('idle');
    expect(dict!.listening).toBe(false);
    expect(dict!.partial).toBe('');
    expect(dict!.rms).toBeNull();
    expect(dict!.error).toBeNull();
  });

  it('skips the permission prompt when access is already granted', async () => {
    engine.permissionState = 'granted';
    await mount(<DictHarness />);
    await act(async () => {
      await dict!.start();
    });
    expect(engine.requestCalls).toBe(0);
    expect(dict!.state).toBe('listening');
    expect(engine.startCalls).toHaveLength(1);
  });

  it('surfaces a clear error when microphone permission is denied or the request is rejected', async () => {
    const errors: string[] = [];
    const ends: string[] = [];
    engine.permissionState = 'denied';
    await mount(<DictHarness onError={(c) => errors.push(c)} onEnd={(r) => ends.push(r)} />);
    let started = true;
    await act(async () => {
      started = await dict!.start();
    });
    expect(started).toBe(false);
    expect(dict!.state).toBe('error');
    expect(dict!.errorCode).toBe('permission');
    expect(dict!.error).toContain('Microphone');
    expect(errors).toEqual(['permission']);
    expect(ends).toEqual(['error']);
    expect(engine.startCalls).toHaveLength(0);

    await act(async () => {
      dict!.clearError();
    });
    expect(dict!.state).toBe('idle');
    expect(dict!.error).toBeNull();

    // Asking for permission can still be denied by the user.
    engine.permissionState = 'prompt';
    engine.requestResult = 'denied';
    errors.length = 0;
    starts: {
      let startedAgain = true;
      await act(async () => {
        startedAgain = await dict!.start();
      });
      expect(startedAgain).toBe(false);
    }
    expect(engine.requestCalls).toBe(1);
    expect(dict!.state).toBe('error');
    expect(errors).toEqual(['permission']);
  });

  it('reports unsupported engines, unavailable services and busy errors distinctly', async () => {
    await mount(<DictHarness />);

    engine.availableResult = false;
    let started = true;
    await act(async () => {
      started = await dict!.start();
    });
    expect(started).toBe(false);
    expect(dict!.errorCode).toBe('unsupported');
    expect(dict!.error).toContain('Android app');

    // start() can try again after clearError; an async failure still ends in error state.
    await act(async () => {
      dict!.clearError();
    });
    engine.availableResult = true;
    engine.permissionState = 'granted';
    engine.startError = new VoiceError('busy');
    await act(async () => {
      started = await dict!.start();
    });
    expect(started).toBe(false);
    expect(dict!.state).toBe('error');
    expect(dict!.errorCode).toBe('busy');
    expect(dict!.error).toContain('Mic abhi busy');
  });

  it('finalizes the engine final after stop and cancels the fallback timer', async () => {
    const finals: string[] = [];
    await mount(<DictHarness onFinal={(t) => finals.push(t)} />);
    await act(async () => {
      await dict!.start();
    });
    await act(async () => {
      engine.emit({ type: 'partial', text: 'aadha kaam' });
      dict!.stop();
    });
    expect(dict!.state).toBe('stopping');
    expect(engine.stopCalls).toBe(1);

    await act(async () => {
      engine.emit({ type: 'final', text: 'aadha kaam ho gaya' });
    });
    expect(finals).toEqual(['aadha kaam ho gaya']);
    expect(dict!.state).toBe('idle');

    // The fallback timer must have been cleared — no duplicate onFinal.
    await advance(1200);
    expect(finals).toEqual(['aadha kaam ho gaya']);
  });

  it('falls back to the partial transcript when stop is pressed and the engine never sends a final', async () => {
    const finals: string[] = [];
    await mount(<DictHarness onFinal={(t) => finals.push(t)} />);
    await act(async () => {
      await dict!.start();
    });
    await act(async () => {
      engine.emit({ type: 'partial', text: 'sirf partial' });
      dict!.stop();
    });
    await advance(899);
    expect(finals).toEqual([]);
    await advance(1);
    expect(finals).toEqual(['sirf partial']);
    expect(dict!.state).toBe('idle');
    expect(dict!.partial).toBe('');
  });

  it('treats manual stop with no speech as an empty finish (not an error)', async () => {
    const finals: string[] = [];
    const ends: string[] = [];
    await mount(<DictHarness onFinal={(t) => finals.push(t)} onEnd={(r) => ends.push(r)} />);
    await act(async () => {
      await dict!.start();
    });
    await act(async () => {
      dict!.stop();
    });
    await advance(900);
    expect(finals).toEqual([]);
    expect(ends).toEqual(['empty']);
    expect(dict!.state).toBe('idle');
    expect(dict!.error).toBeNull();
  });

  it('keeps the partial when the engine errors right after a manual stop', async () => {
    const finals: string[] = [];
    await mount(<DictHarness onFinal={(t) => finals.push(t)} />);
    await act(async () => {
      await dict!.start();
    });
    await act(async () => {
      engine.emit({ type: 'partial', text: 'adhoora' });
      dict!.stop();
      engine.emit({ type: 'error', code: 'speech_timeout' });
    });
    expect(finals).toEqual(['adhoora']);
    expect(dict!.state).toBe('idle');
  });

  it('reports engine errors without manual stop as error state', async () => {
    const errors: string[] = [];
    await mount(<DictHarness onError={(c) => errors.push(c)} />);
    await act(async () => {
      await dict!.start();
    });
    await act(async () => {
      engine.emit({ type: 'partial', text: 'hey' });
      engine.emit({ type: 'error', code: 'network' });
    });
    expect(dict!.state).toBe('error');
    expect(dict!.errorCode).toBe('network');
    expect(dict!.error).toContain('network');
    expect(errors).toEqual(['network']);
    expect(dict!.partial).toBe('');
  });

  it('cancel() aborts immediately without emitting a transcript; cancelled events are ignored', async () => {
    const finals: string[] = [];
    const ends: string[] = [];
    await mount(<DictHarness onFinal={(t) => finals.push(t)} onEnd={(r) => ends.push(r)} />);
    await act(async () => {
      await dict!.start();
    });
    await act(async () => {
      engine.emit({ type: 'partial', text: 'rehne do' });
      dict!.cancel();
    });
    expect(engine.cancelCalls).toBe(1);
    expect(dict!.state).toBe('idle');
    expect(dict!.partial).toBe('');
    await act(async () => {
      engine.emit({ type: 'cancelled' });
      engine.emit({ type: 'final', text: 'ghost' });
    });
    await advance(1200);
    expect(finals).toEqual([]);
    expect(ends).toEqual([]);
  });

  it('auto-stops after the configured idle timeout and resets on speech activity', async () => {
    const ends: string[] = [];
    await mount(<DictHarness idleTimeoutMs={5000} onEnd={(r) => ends.push(r)} />);
    await act(async () => {
      await dict!.start();
    });
    await advance(4000);
    await act(async () => {
      engine.emit({ type: 'rms', value: 0.2 });
    });
    await advance(4000);
    expect(engine.stopCalls).toBe(0);
    expect(dict!.state).toBe('listening');
    await advance(1000);
    expect(engine.stopCalls).toBe(1);
    expect(dict!.state).toBe('stopping');
    await advance(900);
    expect(ends).toEqual(['empty']);
    expect(dict!.state).toBe('idle');
  });

  it('cancels an active session on unmount', async () => {
    await mount(<DictHarness />);
    await act(async () => {
      await dict!.start();
    });
    expect(engine.cancelCalls).toBe(0);
    await unmount();
    expect(engine.cancelCalls).toBe(1);
  });
});

/* ─────────────────────────── useWakeWord ─────────────────────────── */

type WakeProps = {
  enabled: boolean;
  phrase?: string;
  preferOffline?: boolean;
  onWake?: (command: string) => void;
};

function WakeHarness({ enabled, phrase = 'Hey Vani', preferOffline = false, onWake }: WakeProps) {
  wake = useWakeWord({
    enabled,
    phrase,
    lang: 'hi-IN',
    preferOffline,
    onWake: (c) => onWake?.(c),
  });
  return null;
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

async function fireVisibility(state: DocumentVisibilityState) {
  setVisibility(state);
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
}

describe('useWakeWord', () => {
  afterEach(() => {
    setVisibility('visible');
  });

  it('stays fully off when disabled and starts / stops with the enabled flag', async () => {
    await mount(<WakeHarness enabled={false} />);
    expect(wake!.status).toBe('off');
    expect(engine.availableCalls).toBe(0);
    expect(engine.startCalls).toHaveLength(0);

    await rerender(<WakeHarness enabled phrase="Hey Vani" />);
    expect(wake!.status).toBe('listening');
    expect(engine.startCalls).toHaveLength(1);
    expect(engine.startCalls[0]).toEqual({ lang: 'hi-IN', preferOffline: false, partialResults: true, maxResults: 1 });
    // Default permission state is 'prompt', so the hook asks once.
    expect(engine.requestCalls).toBe(1);
    expect(wake!.error).toBeNull();

    await rerender(<WakeHarness enabled={false} />);
    expect(wake!.status).toBe('off');
    expect(engine.cancelCalls).toBeGreaterThanOrEqual(1);
  });

  it('fires onWake for partial and final transcripts, returning the trailing command', async () => {
    const hits: string[] = [];
    engine.permissionState = 'granted';
    await mount(<WakeHarness enabled onWake={(c) => hits.push(c)} />);
    expect(wake!.status).toBe('listening');
    expect(engine.requestCalls).toBe(0);

    await act(async () => {
      engine.emit({ type: 'partial', text: 'kuch aur baat' });
    });
    expect(hits).toEqual([]);

    await act(async () => {
      engine.emit({ type: 'partial', text: 'Hey Vani' });
    });
    expect(hits).toEqual(['']);
    expect(wake!.status).toBe('paused');
    expect(engine.cancelCalls).toBe(1);

    // Resume after handling the bare wake word: a command-bearing phrase is returned normalized.
    await act(async () => {
      wake!.resume();
    });
    await settle();
    expect(wake!.status).toBe('listening');
    expect(engine.startCalls).toHaveLength(2);

    await act(async () => {
      engine.emit({ type: 'partial', text: 'Hai Vaani, Chai banao!' });
    });
    expect(hits).toEqual(['', 'chai banao']);
    expect(wake!.status).toBe('paused');

    // A wake phrase heard only in the final transcript works too (custom phrase, case-insensitive).
    await rerender(<WakeHarness enabled phrase="Oye Jaan" onWake={(c) => hits.push(c)} />);
    await act(async () => {
      wake!.resume();
    });
    await settle();
    expect(wake!.status).toBe('listening');
    await act(async () => {
      engine.emit({ type: 'final', text: 'Oye Jaan time kya hua' });
    });
    expect(hits).toEqual(['', 'chai banao', 'time kya hua']);
    expect(wake!.status).toBe('paused');
  });

  it('restarts after a wake-less final or a transient error with backoff', async () => {
    engine.permissionState = 'granted';
    await mount(<WakeHarness enabled />);
    expect(wake!.status).toBe('listening');
    expect(engine.startCalls).toHaveLength(1);

    await act(async () => {
      engine.emit({ type: 'partial', text: 'kuch aur' });
      engine.emit({ type: 'final', text: 'kuch aur baat' });
    });
    await advance(219);
    expect(engine.startCalls).toHaveLength(1);
    await advance(1);
    await settle();
    expect(engine.startCalls).toHaveLength(2);
    expect(wake!.status).toBe('listening');

    // Network errors wait longer (2.5s) before the next attempt.
    await act(async () => {
      engine.emit({ type: 'error', code: 'network' });
    });
    await advance(1000);
    expect(engine.startCalls).toHaveLength(2);
    await advance(1600);
    await settle();
    expect(engine.startCalls).toHaveLength(3);

    // An 'end' event (silence timeout) also restarts the rolling loop.
    await act(async () => {
      engine.emit({ type: 'end' });
    });
    await advance(300);
    await settle();
    expect(engine.startCalls).toHaveLength(4);
  });

  it('blocks when mic permission is denied and recovers via retry() once granted', async () => {
    engine.permissionState = 'prompt';
    engine.requestResult = 'denied';
    await mount(<WakeHarness enabled />);
    expect(engine.requestCalls).toBe(1);
    expect(wake!.status).toBe('blocked');
    expect(wake!.error).toContain('Microphone');
    expect(engine.startCalls).toHaveLength(0);

    await advance(6000);
    expect(engine.startCalls).toHaveLength(0);

    engine.permissionState = 'granted';
    await act(async () => {
      wake!.retry();
    });
    await settle();
    expect(wake!.status).toBe('listening');
    expect(wake!.error).toBeNull();
    expect(engine.startCalls).toHaveLength(1);
  });

  it('reports unsupported devices without looping', async () => {
    engine.availableResult = false;
    engine.permissionState = 'granted';
    await mount(<WakeHarness enabled />);
    expect(wake!.status).toBe('unsupported');
    expect(wake!.error).toContain('speech recognition');
    expect(engine.startCalls).toHaveLength(0);
    await advance(6000);
    expect(engine.startCalls).toHaveLength(0);
    expect(engine.availableCalls).toBe(1);
  });

  it('blocks on a permission error event mid-session and restarts on retry', async () => {
    engine.permissionState = 'granted';
    await mount(<WakeHarness enabled />);
    expect(engine.startCalls).toHaveLength(1);

    await act(async () => {
      engine.emit({ type: 'error', code: 'permission' });
    });
    expect(wake!.status).toBe('blocked');
    expect(wake!.error).toContain('Microphone');
    await advance(6000);
    expect(engine.startCalls).toHaveLength(1);

    await act(async () => {
      wake!.retry();
    });
    await settle();
    expect(wake!.status).toBe('listening');
    expect(engine.startCalls).toHaveLength(2);
  });

  it('pauses when the app goes to background and resumes when it returns', async () => {
    engine.permissionState = 'granted';
    await mount(<WakeHarness enabled />);
    expect(wake!.status).toBe('listening');

    await fireVisibility('hidden');
    expect(wake!.status).toBe('paused');
    expect(engine.cancelCalls).toBe(1);
    await advance(3000);
    expect(engine.startCalls).toHaveLength(1);

    await fireVisibility('visible');
    expect(wake!.status).toBe('listening');
    expect(engine.startCalls).toHaveLength(2);
  });

  it('stops its session and timers on unmount', async () => {
    engine.permissionState = 'granted';
    await mount(<WakeHarness enabled />);
    expect(engine.startCalls).toHaveLength(1);
    await unmount();
    expect(engine.cancelCalls).toBe(1);
    await advance(5000);
    expect(engine.startCalls).toHaveLength(1);
  });
});
