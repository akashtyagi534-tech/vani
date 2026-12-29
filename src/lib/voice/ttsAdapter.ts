/**
 * Modular TTS Adapter for Vani Ultra v2.2.0.
 *
 * Keeps Android OS TextToSpeech (`VaniTtsPlugin` / Web speechSynthesis) as the
 * reliable offline default while letting users optionally connect their own
 * self-hosted PC/LAN/HTTPS OpenAI-compatible `/v1/audio/speech` server (for
 * example a proxy in front of MIT `hunter-tts-lab` / VoxCPM2 / Chatterbox,
 * Kokoro-FastAPI, or Piper HTTP).
 *
 * Zero hardcoded URLs, zero hardcoded API keys. Optional bearer keys live only
 * inside `activeSecretDriver()` (Android Keystore AES-256-GCM on native builds).
 */
import { activeSecretDriver, type SecretDriver } from '../secrets';
import {
  VoiceError,
  type SpeakOptions,
  type TtsEngine,
  type TtsEvent,
  type TtsVoice,
} from './types';

export type TtsAdapterMode = 'android-system' | 'openai-compat-server';

export type TtsAdapterConfig = {
  mode: TtsAdapterMode;
  /** User-supplied endpoint base URL or full `/v1/audio/speech` URL. */
  serverUrl: string;
  /** Model identifier passed to `/v1/audio/speech` (e.g. `voxcpm2`, `chatterbox`, `tts-1`). */
  model: string;
  /** Optional voice name passed to `/v1/audio/speech`. */
  voice: string;
  /** When true, low-RAM / offline / HTTP errors transparently fall back to Android TTS. */
  autoFallback: boolean;
  /** Per-chunk synthesis timeout in milliseconds. */
  timeoutMs: number;
};

export const TTS_ADAPTER_CONFIG_KEY = 'vani.tts.adapter.v1';
export const TTS_CUSTOM_SECRET_KEY = 'tts.customApiKey';

export const DEFAULT_TTS_ADAPTER_CONFIG: TtsAdapterConfig = {
  mode: 'android-system',
  serverUrl: '',
  model: 'voxcpm2',
  voice: 'alloy',
  autoFallback: true,
  timeoutMs: 12_000,
};

export type TtsAdapterStatusLabel =
  | 'PASS'
  | 'PARTIAL'
  | 'NOT IMPLEMENTED'
  | 'DEVICE TEST PENDING'
  | 'LICENSE BLOCKED';

export type TtsEngineCatalogEntry = {
  id: string;
  name: string;
  runtime: 'android-offline' | 'remote-http' | 'windows-pc-only' | 'android-pending';
  license: string;
  languages: string;
  status: TtsAdapterStatusLabel;
  note: string;
};

export const TTS_ADAPTER_CATALOG: TtsEngineCatalogEntry[] = [
  {
    id: 'android-system',
    name: 'Android System TextToSpeech',
    runtime: 'android-offline',
    license: 'OS / Google TTS terms',
    languages: 'Hindi, Hinglish (hi-IN), English (en-IN), Bengali (bn-IN/bn-BD)',
    status: 'DEVICE TEST PENDING',
    note: 'Default engine using VaniTtsPlugin QUEUE_ADD streaming and offline voice packs.',
  },
  {
    id: 'openai-compat-server',
    name: 'Custom OpenAI-Compatible TTS Server',
    runtime: 'remote-http',
    license: 'User-hosted endpoint',
    languages: 'Depends on user server (e.g. VoxCPM2 / Chatterbox / Kokoro / Piper)',
    status: 'PASS',
    note: 'Chunked HTTP POST /v1/audio/speech client with AbortController barge-in, Keystore bearer auth & auto-fallback.',
  },
  {
    id: 'hunter-tts-lab-desktop',
    name: 'Hunter TTS Lab (VoxCPM2 / Chatterbox)',
    runtime: 'windows-pc-only',
    license: 'MIT app · VoxCPM2 Apache-2.0 · Chatterbox MIT',
    languages: 'Hindi, Hinglish (VoxCPM2 best), English',
    status: 'PARTIAL',
    note: 'Mirrored at akashtyagi534-tech/hunter-tts-lab (Windows PC Python, 3.2–9.1 GB VRAM/RAM; async /api/generate — use via HTTP bridge above).',
  },
  {
    id: 'pocket-tts',
    name: 'Pocket TTS (Indus / Saryps Hindi)',
    runtime: 'android-pending',
    license: 'Code MIT · Weights CC-BY-4.0 (no unauthorized cloning)',
    languages: 'Hindi, Hinglish, English',
    status: 'NOT IMPLEMENTED',
    note: 'Reference engine identified in Maya APK (libpockettts_jni.so NOT copied). Clean arm64 JNI build pending.',
  },
  {
    id: 'piper',
    name: 'Piper Voices (On-Device Neural)',
    runtime: 'android-pending',
    license: 'MIT (rhasspy/piper-voices)',
    languages: 'Hindi, English (community packs)',
    status: 'NOT IMPLEMENTED',
    note: 'Lightweight MIT candidate pending Android sherpa-onnx / piper native runtime integration.',
  },
  {
    id: 'omnivoice',
    name: 'OmniVoice (HunterisLive-1/omni-voice)',
    runtime: 'windows-pc-only',
    license: 'No repo LICENSE · Weights CC-BY-NC (non-commercial)',
    languages: '600+ languages (desktop PyTorch)',
    status: 'LICENSE BLOCKED',
    note: 'Repo omits LICENSE file and misstates CC-BY-NC weights as Apache-2.0. Excluded from Vani.',
  },
];

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

let memoryConfig: TtsAdapterConfig = { ...DEFAULT_TTS_ADAPTER_CONFIG };

export function normalizeTtsEndpoint(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const path = u.pathname.replace(/\/+$/, '');
    if (path.endsWith('/audio/speech')) return u.toString();
    u.pathname = path.endsWith('/v1') ? `${path}/audio/speech` : `${path}/v1/audio/speech`;
    return u.toString();
  } catch {
    return null;
  }
}

export function loadTtsAdapterConfig(storage: Storage | null = safeStorage()): TtsAdapterConfig {
  if (!storage) return { ...memoryConfig };
  try {
    const raw = storage.getItem(TTS_ADAPTER_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_TTS_ADAPTER_CONFIG };
    const p = JSON.parse(raw) as Partial<TtsAdapterConfig>;
    return {
      mode: p.mode === 'openai-compat-server' ? 'openai-compat-server' : 'android-system',
      serverUrl: typeof p.serverUrl === 'string' ? p.serverUrl.trim().slice(0, 300) : '',
      model: typeof p.model === 'string' && p.model.trim() ? p.model.trim().slice(0, 80) : DEFAULT_TTS_ADAPTER_CONFIG.model,
      voice: typeof p.voice === 'string' && p.voice.trim() ? p.voice.trim().slice(0, 80) : DEFAULT_TTS_ADAPTER_CONFIG.voice,
      autoFallback: p.autoFallback !== false,
      timeoutMs: typeof p.timeoutMs === 'number' && Number.isFinite(p.timeoutMs)
        ? Math.min(30_000, Math.max(2_000, Math.round(p.timeoutMs)))
        : DEFAULT_TTS_ADAPTER_CONFIG.timeoutMs,
    };
  } catch {
    return { ...DEFAULT_TTS_ADAPTER_CONFIG };
  }
}

export function saveTtsAdapterConfig(
  patch: Partial<TtsAdapterConfig>,
  storage: Storage | null = safeStorage(),
): TtsAdapterConfig {
  const next: TtsAdapterConfig = {
    ...loadTtsAdapterConfig(storage),
    ...patch,
  };
  memoryConfig = { ...next };
  if (storage) {
    try {
      storage.setItem(TTS_ADAPTER_CONFIG_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }
  return next;
}

export async function loadRemoteTtsApiKey(driver: SecretDriver = activeSecretDriver()): Promise<string> {
  return (await driver.get(TTS_CUSTOM_SECRET_KEY)) ?? '';
}

export async function saveRemoteTtsApiKey(key: string, driver: SecretDriver = activeSecretDriver()): Promise<void> {
  const clean = key.trim();
  if (clean) await driver.set(TTS_CUSTOM_SECRET_KEY, clean);
  else await driver.remove(TTS_CUSTOM_SECRET_KEY);
}

/** Sentence-aware chunker so long replies play quickly and remain interruptible. */
export function splitSpeechChunks(text: string, maxChars = 220): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const limit = Math.max(40, Math.min(500, maxChars));
  if (clean.length <= limit) return [clean];

  const parts = clean.split(/(?<=[.!?।])\s+/u).filter(Boolean);
  const chunks: string[] = [];
  let buf = '';

  const flush = () => {
    if (buf.trim()) chunks.push(buf.trim());
    buf = '';
  };

  for (const part of parts) {
    if (part.length > limit) {
      flush();
      let rest = part;
      while (rest.length > limit) {
        let cut = rest.lastIndexOf(' ', limit);
        if (cut < Math.floor(limit * 0.4)) cut = limit;
        chunks.push(rest.slice(0, cut).trim());
        rest = rest.slice(cut).trim();
      }
      if (rest) buf = rest;
      continue;
    }
    if ((buf ? `${buf} ${part}` : part).length <= limit) {
      buf = buf ? `${buf} ${part}` : part;
    } else {
      flush();
      buf = part;
    }
  }
  flush();
  return chunks;
}

export type RemoteTtsSynthesizeResult =
  | { ok: true; audioBytes: Uint8Array; contentType: string; endpoint: string }
  | { ok: false; error: string; status?: number; code: 'invalid_url' | 'offline' | 'timeout' | 'http' | 'not_audio' };

export type FetchLike = typeof fetch;

/** Synthesize one speech chunk via user-configured OpenAI-compatible `/v1/audio/speech`. */
export async function synthesizeRemoteTts(opts: {
  text: string;
  config: TtsAdapterConfig;
  apiKey?: string;
  rate?: number;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
}): Promise<RemoteTtsSynthesizeResult> {
  const endpoint = normalizeTtsEndpoint(opts.config.serverUrl);
  if (!endpoint) {
    return { ok: false, code: 'invalid_url', error: 'Invalid TTS server URL (use http:// or https://).' };
  }
  const doFetch = opts.fetchImpl ?? globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return { ok: false, code: 'offline', error: 'HTTP fetch unavailable.' };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (opts.apiKey ?? '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (opts.signal) {
    if (opts.signal.aborted) return { ok: false, code: 'timeout', error: 'Speech cancelled.' };
    opts.signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), opts.config.timeoutMs);

  try {
    const res = await doFetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: opts.config.model || 'voxcpm2',
        input: opts.text,
        voice: opts.config.voice || 'alloy',
        response_format: 'mp3',
        speed: typeof opts.rate === 'number' && Number.isFinite(opts.rate)
          ? Math.min(2.0, Math.max(0.5, opts.rate))
          : 1.0,
      }),
    });
    if (!res.ok) {
      return { ok: false, code: 'http', status: res.status, error: `TTS server HTTP ${res.status}` };
    }
    const ct = (res.headers.get('content-type') || 'audio/mpeg').toLowerCase();
    if (!ct.startsWith('audio/') && !ct.includes('octet-stream')) {
      return { ok: false, code: 'not_audio', status: res.status, error: `Unexpected content-type: ${ct}` };
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength === 0) {
      return { ok: false, code: 'not_audio', status: res.status, error: 'TTS server returned empty audio.' };
    }
    return { ok: true, audioBytes: buf, contentType: ct, endpoint };
  } catch (err) {
    const aborted = (err as { name?: string })?.name === 'AbortError' || controller.signal.aborted;
    return {
      ok: false,
      code: aborted ? 'timeout' : 'offline',
      error: aborted
        ? 'TTS server timed out or was interrupted.'
        : (err instanceof Error ? err.message : 'Network error reaching TTS server.'),
    };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

export async function testRemoteTtsEndpoint(opts: {
  config: TtsAdapterConfig;
  apiKey?: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  const res = await synthesizeRemoteTts({
    text: 'Namaste, Vani audio test.',
    config: opts.config,
    apiKey: opts.apiKey,
    fetchImpl: opts.fetchImpl,
  });
  const latencyMs = Date.now() - start;
  if (res.ok) {
    return {
      ok: true,
      latencyMs,
      message: `Connected (${latencyMs} ms, ${(res.audioBytes.byteLength / 1024).toFixed(1)} KB ${res.contentType}).`,
    };
  }
  return { ok: false, latencyMs, message: res.error };
}

export type AudioPlayerLike = {
  playBytes(bytes: Uint8Array, contentType: string, signal: AbortSignal): Promise<void>;
  stop(): void;
};

function createBrowserAudioPlayer(): AudioPlayerLike {
  let current: HTMLAudioElement | null = null;
  let objectUrl: string | null = null;

  const cleanup = () => {
    if (current) {
      try {
        current.pause();
        current.src = '';
      } catch {
        /* ignore */
      }
      current = null;
    }
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        /* ignore */
      }
      objectUrl = null;
    }
  };

  return {
    playBytes(bytes, contentType, signal) {
      cleanup();
      return new Promise<void>((resolve, reject) => {
        if (typeof Audio === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') {
          reject(new Error('HTML5 Audio unavailable.'));
          return;
        }
        const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: contentType || 'audio/mpeg',
        });
        objectUrl = URL.createObjectURL(blob);
        const audio = new Audio(objectUrl);
        current = audio;

        const finish = (err?: unknown) => {
          signal.removeEventListener('abort', onAbort);
          cleanup();
          if (err) reject(err);
          else resolve();
        };
        const onAbort = () => finish();

        signal.addEventListener('abort', onAbort, { once: true });
        audio.onended = () => finish();
        audio.onerror = () => finish(new Error('Audio playback failed.'));
        void audio.play().catch((err) => finish(err));
      });
    },
    stop: cleanup,
  };
}

export type HybridEngineStatus = {
  activeBackend: TtsAdapterMode;
  online: boolean;
  lowMemory: boolean;
  lastFallbackReason: string | null;
};

/**
 * Modular hybrid TTS engine wrapping the platform fallback engine (`VaniTtsPlugin`
 * or browser `speechSynthesis`) with optional chunked remote OpenAI-compatible TTS.
 */
export function createHybridTtsEngine(opts: {
  fallback: TtsEngine;
  getConfig: () => TtsAdapterConfig;
  getApiKey?: () => Promise<string>;
  fetchImpl?: FetchLike;
  player?: AudioPlayerLike;
  isLowMemory?: () => boolean;
  onStatus?: (status: HybridEngineStatus) => void;
}): TtsEngine {
  const listeners = new Set<(event: TtsEvent) => void>();
  const player = opts.player ?? createBrowserAudioPlayer();
  let runSeq = 0;
  let activeAbort: AbortController | null = null;
  let fallbackUnsub: (() => void) | null = null;

  const emit = (ev: TtsEvent) => {
    for (const fn of Array.from(listeners)) {
      try {
        fn(ev);
      } catch {
        /* isolate subscriber errors */
      }
    }
  };

  const ensureFallbackSub = () => {
    if (fallbackUnsub) return;
    fallbackUnsub = opts.fallback.subscribe((ev) => emit(ev));
  };

  const report = (status: HybridEngineStatus) => {
    try {
      opts.onStatus?.(status);
    } catch {
      /* ignore */
    }
  };

  return {
    get kind() {
      return opts.fallback.kind;
    },
    init() {
      ensureFallbackSub();
      return opts.fallback.init();
    },
    listVoices(): Promise<TtsVoice[]> {
      return opts.fallback.listVoices();
    },
    async speak(speakOpts: SpeakOptions) {
      ensureFallbackSub();
      const cfg = opts.getConfig();
      const lowMem = opts.isLowMemory?.() ?? false;
      const useRemote =
        cfg.mode === 'openai-compat-server' &&
        Boolean(normalizeTtsEndpoint(cfg.serverUrl)) &&
        !lowMem;

      if (!useRemote) {
        const reason = cfg.mode === 'openai-compat-server' && lowMem
          ? 'Low-memory device fallback to Android System TTS.'
          : null;
        report({ activeBackend: 'android-system', online: false, lowMemory: lowMem, lastFallbackReason: reason });
        return opts.fallback.speak(speakOpts);
      }

      if (speakOpts.queue !== 'add') {
        activeAbort?.abort();
        player.stop();
      }
      const seq = (runSeq += 1);
      const ac = new AbortController();
      activeAbort = ac;
      const id = speakOpts.id ?? `remote-${seq}`;
      const apiKey = opts.getApiKey ? await opts.getApiKey().catch(() => '') : '';
      const chunks = splitSpeechChunks(speakOpts.text);
      if (!chunks.length) return;

      let started = false;
      for (const chunk of chunks) {
        if (ac.signal.aborted || seq !== runSeq) return;
        const res = await synthesizeRemoteTts({
          text: chunk,
          config: cfg,
          apiKey,
          rate: speakOpts.rate,
          signal: ac.signal,
          fetchImpl: opts.fetchImpl,
        });
        if (ac.signal.aborted || seq !== runSeq) return;
        if (!res.ok) {
          if (cfg.autoFallback) {
            report({
              activeBackend: 'android-system',
              online: false,
              lowMemory: lowMem,
              lastFallbackReason: res.error,
            });
            return opts.fallback.speak(speakOpts);
          }
          emit({ type: 'error', id, code: 'tts_failed', message: res.error });
          throw new VoiceError('tts_failed', res.error);
        }

        if (!started) {
          started = true;
          report({ activeBackend: 'openai-compat-server', online: true, lowMemory: lowMem, lastFallbackReason: null });
          emit({ type: 'start', id });
        }
        try {
          await player.playBytes(res.audioBytes, res.contentType, ac.signal);
        } catch (err) {
          if (ac.signal.aborted || seq !== runSeq) return;
          if (cfg.autoFallback) {
            report({
              activeBackend: 'android-system',
              online: true,
              lowMemory: lowMem,
              lastFallbackReason: err instanceof Error ? err.message : 'Remote playback failed.',
            });
            return opts.fallback.speak(speakOpts);
          }
          emit({ type: 'error', id, code: 'tts_failed', message: 'Remote audio playback failed.' });
          throw new VoiceError('tts_failed', 'Remote audio playback failed.');
        }
      }

      if (!ac.signal.aborted && seq === runSeq) {
        emit({ type: 'done', id });
      }
    },
    async stop() {
      runSeq += 1;
      activeAbort?.abort();
      activeAbort = null;
      player.stop();
      await opts.fallback.stop();
    },
    subscribe(listener) {
      ensureFallbackSub();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
