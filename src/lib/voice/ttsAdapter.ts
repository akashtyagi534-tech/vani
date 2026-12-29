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
import { detectSpeechLanguage } from './language';
import {
  VoiceError,
  type SpeakOptions,
  type TtsEngine,
  type TtsEvent,
  type TtsVoice,
} from './types';

export type TtsAdapterMode =
  | 'android-system'
  | 'sherpa-piper-offline'
  | 'openai-compat-server'
  | 'hunter-tts-lab';

export type OfflineNeuralVoiceId =
  | 'piper_hi_priyamvada_int8'
  | 'piper_hi_pratham_int8'
  | 'piper_en_lessac_int8';

export type TtsAdapterConfig = {
  mode: TtsAdapterMode;
  /** User-supplied endpoint base URL or full `/v1/audio/speech` URL. */
  serverUrl: string;
  /** Model identifier passed to `/v1/audio/speech` or Hunter TTS Lab (`voxcpm2`, `chatterbox`). */
  model: string;
  /** Optional voice name / Hunter voice ID. */
  voice: string;
  /** Offline Sherpa-ONNX Piper voice pack ID (used when `mode === 'sherpa-piper-offline'`). */
  neuralVoiceId?: OfflineNeuralVoiceId;
  /** Auto-switch between extracted Hindi & English Piper packs based on text script/Hinglish. */
  autoSwitchNeuralLang?: boolean;
  /** Language code sent to Hunter TTS Lab (`hi`, `en`, etc.). */
  language?: string;
  /** When true, low-RAM / offline / missing voice errors transparently fall back to Android TTS. */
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
  neuralVoiceId: 'piper_hi_priyamvada_int8',
  autoSwitchNeuralLang: true,
  language: 'hi',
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
    name: 'Hunter TTS Lab (Native PC Job API)',
    runtime: 'windows-pc-only',
    license: 'MIT app · VoxCPM2 Apache-2.0 · Chatterbox MIT',
    languages: 'Hindi, Hinglish (VoxCPM2 best), English',
    status: 'PARTIAL',
    note: 'Mirrored at akashtyagi534-tech/hunter-tts-lab (Windows PC, 3.2–9.1 GB VRAM/RAM). Native /api/generate + /api/jobs + /media/clip/<id>.wav client ready; live PC server required.',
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
    name: 'Piper Voices via Sherpa-ONNX (Offline Neural)',
    runtime: 'android-offline',
    license: 'Apache-2.0 runtime · MIT voices (rhasspy/piper-voices)',
    languages: 'Hindi (Priyamvada/Pratham int8), English (Lessac int8)',
    status: 'DEVICE TEST PENDING',
    note: 'Wired to sherpa-onnx-static-1.13.8 (VaniNeuralTtsPlugin.java). Download 20 MB int8 packs in Voice Models; hardware playback test pending.',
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

export function normalizeBaseOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const cleanPath = u.pathname.replace(/\/+$/, '').replace(/\/v1\/audio\/speech$/, '').replace(/\/api\/generate$/, '');
    return `${u.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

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
    const mode: TtsAdapterMode =
      p.mode === 'sherpa-piper-offline' || p.mode === 'openai-compat-server' || p.mode === 'hunter-tts-lab'
        ? p.mode
        : 'android-system';
    const neuralVoiceId: OfflineNeuralVoiceId =
      p.neuralVoiceId === 'piper_hi_pratham_int8' || p.neuralVoiceId === 'piper_en_lessac_int8'
        ? p.neuralVoiceId
        : 'piper_hi_priyamvada_int8';
    return {
      mode,
      serverUrl: typeof p.serverUrl === 'string' ? p.serverUrl.trim().slice(0, 300) : '',
      model: typeof p.model === 'string' && p.model.trim() ? p.model.trim().slice(0, 80) : DEFAULT_TTS_ADAPTER_CONFIG.model,
      voice: typeof p.voice === 'string' && p.voice.trim() ? p.voice.trim().slice(0, 80) : DEFAULT_TTS_ADAPTER_CONFIG.voice,
      neuralVoiceId,
      autoSwitchNeuralLang: p.autoSwitchNeuralLang !== false,
      language: typeof p.language === 'string' && p.language.trim() ? p.language.trim().slice(0, 12) : 'hi',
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

/**
 * Synthesize one speech chunk via native `hunter-tts-lab` async job API:
 * `POST /api/generate` -> poll `GET /api/jobs` -> `GET /media/clip/<clipId>.wav`.
 * Sends `POST /api/jobs/cancel` if aborted during barge-in or stop().
 */
export async function synthesizeHunterTtsLab(opts: {
  text: string;
  config: TtsAdapterConfig;
  apiKey?: string;
  signal?: AbortSignal;
  fetchImpl?: FetchLike;
  pollIntervalMs?: number;
}): Promise<RemoteTtsSynthesizeResult> {
  const base = normalizeBaseOrigin(opts.config.serverUrl);
  if (!base) {
    return { ok: false, code: 'invalid_url', error: 'Invalid Hunter TTS Lab URL (use http:// or https://).' };
  }
  const doFetch = opts.fetchImpl ?? globalThis.fetch;
  if (typeof doFetch !== 'function') {
    return { ok: false, code: 'offline', error: 'HTTP fetch unavailable.' };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (opts.apiKey ?? '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const deadline = Date.now() + opts.config.timeoutMs;
  const pollMs = Math.max(10, opts.pollIntervalMs ?? 400);
  let jobId = '';

  const cancelJob = async () => {
    if (!jobId) return;
    try {
      await doFetch(`${base}/api/jobs/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ id: jobId }),
      });
    } catch {
      /* best-effort cancel */
    }
  };

  try {
    const startRes = await doFetch(`${base}/api/generate`, {
      method: 'POST',
      headers,
      signal: opts.signal,
      body: JSON.stringify({
        text: opts.text,
        model: opts.config.model || 'voxcpm2',
        voice: opts.config.voice || '',
        language: opts.config.language || 'hi',
      }),
    });
    if (!startRes.ok) {
      return { ok: false, code: 'http', status: startRes.status, error: `Hunter TTS Lab HTTP ${startRes.status}` };
    }
    const startJson = (await startRes.json()) as { job?: string; error?: string };
    if (!startJson.job) {
      return { ok: false, code: 'http', error: startJson.error || 'Hunter TTS Lab did not return a job ID.' };
    }
    jobId = startJson.job;

    while (Date.now() < deadline) {
      if (opts.signal?.aborted) {
        await cancelJob();
        return { ok: false, code: 'timeout', error: 'Speech cancelled.' };
      }
      const jobsRes = await doFetch(`${base}/api/jobs`, { headers, signal: opts.signal });
      if (!jobsRes.ok) {
        return { ok: false, code: 'http', status: jobsRes.status, error: `Hunter jobs poll HTTP ${jobsRes.status}` };
      }
      const jobsJson = (await jobsRes.json()) as {
        jobs?: { id: string; status: string; error?: string | null; result?: { clip?: { id?: string } } | null }[];
      };
      const match = jobsJson.jobs?.find((j) => j.id === jobId);
      if (match?.status === 'done') {
        const clipId = match.result?.clip?.id;
        if (!clipId || !/^[0-9a-z-]+$/i.test(clipId)) {
          return { ok: false, code: 'not_audio', error: 'Hunter TTS Lab job completed without valid clip ID.' };
        }
        const wavUrl = `${base}/media/clip/${clipId}.wav`;
        const wavRes = await doFetch(wavUrl, { headers, signal: opts.signal });
        if (!wavRes.ok) {
          return { ok: false, code: 'http', status: wavRes.status, error: `Clip fetch HTTP ${wavRes.status}` };
        }
        const bytes = new Uint8Array(await wavRes.arrayBuffer());
        if (bytes.byteLength === 0) {
          return { ok: false, code: 'not_audio', error: 'Hunter TTS Lab returned empty WAV.' };
        }
        return { ok: true, audioBytes: bytes, contentType: 'audio/wav', endpoint: wavUrl };
      }
      if (match?.status === 'failed' || match?.status === 'cancelled') {
        return { ok: false, code: 'http', error: match.error || `Hunter TTS Lab job ${match.status}.` };
      }
      await new Promise((r) => setTimeout(r, pollMs));
    }
    await cancelJob();
    return { ok: false, code: 'timeout', error: 'Hunter TTS Lab job timed out.' };
  } catch (err) {
    if (opts.signal?.aborted) {
      await cancelJob();
      return { ok: false, code: 'timeout', error: 'Speech cancelled.' };
    }
    return {
      ok: false,
      code: 'offline',
      error: err instanceof Error ? err.message : 'Network error reaching Hunter TTS Lab.',
    };
  }
}

export async function testRemoteTtsEndpoint(opts: {
  config: TtsAdapterConfig;
  apiKey?: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const start = Date.now();
  if (opts.config.mode === 'hunter-tts-lab') {
    const base = normalizeBaseOrigin(opts.config.serverUrl);
    if (!base) return { ok: false, latencyMs: 0, message: 'Invalid Hunter TTS Lab URL.' };
    const doFetch = opts.fetchImpl ?? globalThis.fetch;
    try {
      const headers: Record<string, string> = {};
      const token = (opts.apiKey ?? '').trim();
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await doFetch(`${base}/api/ping`, { headers });
      const latencyMs = Date.now() - start;
      if (!res.ok) return { ok: false, latencyMs, message: `Hunter TTS Lab /api/ping HTTP ${res.status}` };
      return { ok: true, latencyMs, message: `Hunter TTS Lab reachable (${latencyMs} ms via /api/ping).` };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        message: err instanceof Error ? err.message : 'Network error reaching Hunter TTS Lab.',
      };
    }
  }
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
export type NeuralTtsDriverLike = {
  isAvailable(): boolean;
  getStatus(): Promise<{ voices: Record<string, { ready: boolean }> }>;
  speak(opts: { text: string; voiceId: string; id: string; speed?: number; queue?: 'flush' | 'add' }): Promise<{ started: boolean }>;
  pause?(): Promise<unknown>;
  resume?(): Promise<unknown>;
  stop(): Promise<unknown>;
  subscribe(listener: (ev: TtsEvent) => void): () => void;
};

function pickNeuralVoiceId(
  text: string,
  preferred: OfflineNeuralVoiceId,
  autoSwitch: boolean,
  voices: Record<string, { ready: boolean }>,
): OfflineNeuralVoiceId | null {
  if (autoSwitch) {
    const lang = detectSpeechLanguage(text);
    if (lang === 'en' && voices.piper_en_lessac_int8?.ready) return 'piper_en_lessac_int8';
    if (lang === 'hi') {
      if (preferred.startsWith('piper_hi_') && voices[preferred]?.ready) return preferred;
      if (voices.piper_hi_priyamvada_int8?.ready) return 'piper_hi_priyamvada_int8';
      if (voices.piper_hi_pratham_int8?.ready) return 'piper_hi_pratham_int8';
    }
  }
  if (voices[preferred]?.ready) return preferred;
  const fallbackOrder: OfflineNeuralVoiceId[] = ['piper_hi_priyamvada_int8', 'piper_hi_pratham_int8', 'piper_en_lessac_int8'];
  for (const cand of fallbackOrder) {
    if (voices[cand]?.ready) return cand;
  }
  return null;
}

export function createHybridTtsEngine(opts: {
  fallback: TtsEngine;
  getConfig: () => TtsAdapterConfig;
  getApiKey?: () => Promise<string>;
  fetchImpl?: FetchLike;
  player?: AudioPlayerLike;
  neuralTts?: NeuralTtsDriverLike;
  isLowMemory?: () => boolean;
  onStatus?: (status: HybridEngineStatus) => void;
}): TtsEngine {
  const listeners = new Set<(event: TtsEvent) => void>();
  const player = opts.player ?? createBrowserAudioPlayer();
  let runSeq = 0;
  let activeAbort: AbortController | null = null;
  let fallbackUnsub: (() => void) | null = null;
  let neuralUnsub: (() => void) | null = null;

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
    if (!fallbackUnsub) fallbackUnsub = opts.fallback.subscribe((ev) => emit(ev));
    if (!neuralUnsub && opts.neuralTts) neuralUnsub = opts.neuralTts.subscribe((ev) => emit(ev));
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

      if (cfg.mode === 'sherpa-piper-offline') {
        const preferredVoice = cfg.neuralVoiceId ?? 'piper_hi_priyamvada_int8';
        let fallbackReason = lowMem
          ? 'Low-memory fallback to Android System TTS.'
          : `Offline voice pack (${preferredVoice}) not downloaded/extracted — using Android System TTS.`;
        if (opts.neuralTts?.isAvailable() && !lowMem) {
          try {
            const st = await opts.neuralTts.getStatus();
            const chosen = pickNeuralVoiceId(
              speakOpts.text,
              preferredVoice,
              cfg.autoSwitchNeuralLang !== false,
              st.voices ?? {},
            );
            if (chosen) {
              const id = speakOpts.id ?? `ntts-${++runSeq}`;
              report({ activeBackend: 'sherpa-piper-offline', online: false, lowMemory: false, lastFallbackReason: null });
              await opts.neuralTts.speak({
                text: speakOpts.text,
                voiceId: chosen,
                id,
                speed: speakOpts.rate,
                queue: speakOpts.queue,
              });
              return;
            }
          } catch (err) {
            fallbackReason = err instanceof Error ? err.message : 'Offline neural TTS failed.';
          }
        } else if (!opts.neuralTts?.isAvailable() && !lowMem) {
          fallbackReason = 'Offline neural TTS requires Android runtime.';
        }
        if (!cfg.autoFallback) {
          emit({ type: 'error', id: speakOpts.id, code: 'tts_failed', message: fallbackReason });
          throw new VoiceError('tts_failed', fallbackReason);
        }
        report({
          activeBackend: 'android-system',
          online: false,
          lowMemory: lowMem,
          lastFallbackReason: fallbackReason,
        });
        return opts.fallback.speak(speakOpts);
      }

      const isRemoteMode = cfg.mode === 'openai-compat-server' || cfg.mode === 'hunter-tts-lab';
      const hasValidUrl = cfg.mode === 'hunter-tts-lab'
        ? Boolean(normalizeBaseOrigin(cfg.serverUrl))
        : Boolean(normalizeTtsEndpoint(cfg.serverUrl));
      const useRemote = isRemoteMode && hasValidUrl && !lowMem;

      if (!useRemote) {
        const reason = isRemoteMode && lowMem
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
        const res = cfg.mode === 'hunter-tts-lab'
          ? await synthesizeHunterTtsLab({
              text: chunk,
              config: cfg,
              apiKey,
              signal: ac.signal,
              fetchImpl: opts.fetchImpl,
            })
          : await synthesizeRemoteTts({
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
            if (opts.neuralTts?.isAvailable() && !lowMem) {
              try {
                const st = await opts.neuralTts.getStatus();
                const chosen = pickNeuralVoiceId(
                  speakOpts.text,
                  cfg.neuralVoiceId ?? 'piper_hi_priyamvada_int8',
                  cfg.autoSwitchNeuralLang !== false,
                  st.voices ?? {},
                );
                if (chosen) {
                  report({
                    activeBackend: 'sherpa-piper-offline',
                    online: false,
                    lowMemory: false,
                    lastFallbackReason: `${res.error} — fell back to local Piper (${chosen}).`,
                  });
                  await opts.neuralTts.speak({
                    text: speakOpts.text,
                    voiceId: chosen,
                    id,
                    speed: speakOpts.rate,
                    queue: speakOpts.queue,
                  });
                  return;
                }
              } catch {
                /* fall through to Android System TTS */
              }
            }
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
          report({ activeBackend: cfg.mode, online: true, lowMemory: lowMem, lastFallbackReason: null });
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
      if (opts.neuralTts?.isAvailable()) {
        try { await opts.neuralTts.stop(); } catch { /* ignore */ }
      }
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
