/**
 * Vani Voice Lab — Inference orchestrator with PC bridge + Piper/System TTS fallback.
 *
 * Calls a user-hosted Hunter TTS Lab server (`POST /api/generate` -> poll
 * `GET /api/jobs` -> `GET /media/clip/<id>.wav`, `POST /api/jobs/cancel` on abort)
 * when configured, and transparently falls back to Vani's existing `activeTtsEngine()`
 * (Sherpa-ONNX Piper offline / Android System TTS) whenever no PC server is available.
 *
 * Strictly separate from Wake-Word Detection. Zero hardcoded URLs or API keys.
 */

import { activeTtsEngine } from '../voice/tts';
import type { TtsEngine } from '../voice/types';
import {
  MAX_SCRIPT_CHARS,
  VOICE_LAB_MODELS,
  type VoiceLabModelId,
} from './catalog';
import {
  fallbackLocaleFor,
  languageName,
  modelEngineCode,
  speaksLanguage,
} from './languages';
import { joinWavBuffers, pieceCharsFor, safeDownloadName, splitScript } from './scriptSplitter';

export type VoiceLabErrorCode =
  | 'empty_script'
  | 'script_too_long'
  | 'unsupported_language'
  | 'license_blocked'
  | 'reference_voice_required'
  | 'cancelled'
  | 'bridge_error';

export class VoiceLabError extends Error {
  readonly code: VoiceLabErrorCode;

  constructor(code: VoiceLabErrorCode, message: string) {
    super(message);
    this.name = 'VoiceLabError';
    this.code = code;
  }
}

export type VoiceLabGenerateOptions = {
  text: string;
  modelId: VoiceLabModelId;
  language: string;
  voiceId?: string;
  /** Must be explicitly true before using OmniVoice (CC-BY-NC + Boson Higgs Audio 2). */
  allowNonCommercialOmniVoice?: boolean;
  /** Optional user-hosted Hunter TTS Lab base URL (https:// required on Android release LAN). */
  pcBridgeUrl?: string;
  /** Optional pairing/API token stored in Keystore by caller; never hardcoded. */
  apiToken?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  /** Falls back to Vani's active Piper / System TTS engine when PC bridge is absent or unreachable. */
  autoFallbackToVaniTts?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: { completed: number; total: number; status: string }) => void;
  /** Test/DI seams */
  fetchImpl?: typeof fetch;
  fallbackEngine?: TtsEngine;
};

export type VoiceLabGenerateResult =
  | {
      backendUsed: 'hunter-pc-bridge';
      modelId: VoiceLabModelId;
      language: string;
      engineLanguageCode: string;
      chunks: number;
      wav: Uint8Array;
      durationSeconds: number;
      sampleRate: number;
      channels: number;
      downloadFilename: string;
      cleartextWarning?: string;
    }
  | {
      backendUsed: 'vani-piper-or-system';
      engineKind: TtsEngine['kind'];
      modelId: VoiceLabModelId;
      language: string;
      locale: string;
      chunks: number;
      fallbackReason: string;
    };

function normalizeOrigin(raw?: string): string | null {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLoopback(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new VoiceLabError('cancelled', 'Generation cancelled.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new VoiceLabError('cancelled', 'Generation cancelled.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function runFallbackTts(opts: {
  text: string;
  modelId: VoiceLabModelId;
  language: string;
  chunks: number;
  reason: string;
  engine?: TtsEngine;
}): Promise<VoiceLabGenerateResult> {
  const engine = opts.engine ?? activeTtsEngine();
  const locale = fallbackLocaleFor(opts.language);
  await engine.speak({
    text: opts.text,
    id: `voicelab-${Date.now()}`,
    lang: locale,
    queue: 'flush',
  });
  return {
    backendUsed: 'vani-piper-or-system',
    engineKind: engine.kind,
    modelId: opts.modelId,
    language: opts.language,
    locale,
    chunks: opts.chunks,
    fallbackReason: opts.reason,
  };
}

async function synthesizeChunkOnBridge(params: {
  origin: string;
  text: string;
  modelId: VoiceLabModelId;
  engineLanguage: string;
  voiceId: string;
  headers: Record<string, string>;
  timeoutMs: number;
  pollIntervalMs: number;
  signal?: AbortSignal;
  doFetch: typeof fetch;
}): Promise<{ wav: Uint8Array; clipId: string }> {
  const deadline = Date.now() + params.timeoutMs;
  let jobId = '';

  const cancelJob = async () => {
    if (!jobId) return;
    try {
      await params.doFetch(`${params.origin}/api/jobs/cancel`, {
        method: 'POST',
        headers: params.headers,
        body: JSON.stringify({ id: jobId }),
      });
    } catch {
      /* best-effort cancel */
    }
  };

  const startRes = await params.doFetch(`${params.origin}/api/generate`, {
    method: 'POST',
    headers: params.headers,
    signal: params.signal,
    body: JSON.stringify({
      text: params.text,
      model: params.modelId,
      voice: params.voiceId,
      language: params.engineLanguage,
    }),
  });
  if (!startRes.ok) {
    throw new VoiceLabError('bridge_error', `PC bridge HTTP ${startRes.status} on /api/generate.`);
  }
  const startJson = (await startRes.json()) as { job?: string; error?: string };
  if (!startJson.job) {
    throw new VoiceLabError('bridge_error', startJson.error || 'PC bridge did not return a job ID.');
  }
  jobId = startJson.job;

  while (Date.now() < deadline) {
    if (params.signal?.aborted) {
      await cancelJob();
      throw new VoiceLabError('cancelled', 'Generation cancelled.');
    }
    const jobsRes = await params.doFetch(`${params.origin}/api/jobs`, {
      headers: params.headers,
      signal: params.signal,
    });
    if (!jobsRes.ok) {
      throw new VoiceLabError('bridge_error', `PC bridge HTTP ${jobsRes.status} on /api/jobs.`);
    }
    const jobsJson = (await jobsRes.json()) as {
      jobs?: Array<{
        id: string;
        status: string;
        error?: string | null;
        result?: { clip?: { id?: string } } | null;
      }>;
    };
    const match = (jobsJson.jobs || []).find((j) => j.id === jobId);
    if (match?.status === 'done') {
      const clipId = match.result?.clip?.id || '';
      if (!/^[0-9a-z-]+$/i.test(clipId)) {
        throw new VoiceLabError('bridge_error', 'PC bridge finished without a valid clip ID.');
      }
      const wavRes = await params.doFetch(`${params.origin}/media/clip/${clipId}.wav`, {
        headers: params.headers,
        signal: params.signal,
      });
      if (!wavRes.ok) {
        throw new VoiceLabError('bridge_error', `PC bridge HTTP ${wavRes.status} fetching clip WAV.`);
      }
      const buf = await wavRes.arrayBuffer();
      return { wav: new Uint8Array(buf), clipId };
    }
    if (match?.status === 'error' || match?.status === 'cancelled') {
      throw new VoiceLabError('bridge_error', match.error || `PC bridge job ${match.status}.`);
    }
    await sleep(params.pollIntervalMs, params.signal);
  }

  await cancelJob();
  throw new VoiceLabError('bridge_error', 'PC bridge synthesis timed out.');
}

/**
 * Generates speech via Voice Lab:
 * 1) Enforces OmniVoice non-commercial license gate & language compatibility.
 * 2) Splits text into safe script chunks (250 chars; 70 for dense CJK/Indic/SEA scripts).
 * 3) Sends chunks to the user's PC Hunter TTS Lab bridge and joins returned PCM16 WAVs.
 * 4) If the PC bridge is unset or unreachable, transparently falls back to Vani's
 *    existing Piper offline / Android System TTS engine when `autoFallbackToVaniTts !== false`.
 */
export async function generateWithVoiceLab(
  opts: VoiceLabGenerateOptions,
): Promise<VoiceLabGenerateResult> {
  const text = (opts.text || '').trim();
  if (!text) {
    throw new VoiceLabError('empty_script', 'Write a script first.');
  }
  if (text.length > MAX_SCRIPT_CHARS) {
    throw new VoiceLabError(
      'script_too_long',
      `Script is ${text.length} chars (max ${MAX_SCRIPT_CHARS}). Split it into shorter parts.`,
    );
  }

  const spec = VOICE_LAB_MODELS[opts.modelId];
  if (spec.nonCommercial && opts.allowNonCommercialOmniVoice !== true) {
    throw new VoiceLabError(
      'license_blocked',
      'OmniVoice weights are CC-BY-NC (non-commercial) + Boson Higgs Audio 2 Community License. Explicit non-commercial opt-in is required.',
    );
  }

  const lang = (opts.language || 'hi').trim().toLowerCase();
  if (!speaksLanguage(opts.modelId, lang)) {
    throw new VoiceLabError(
      'unsupported_language',
      `${spec.name} does not support ${languageName(lang)}. Pick a compatible model or language.`,
    );
  }

  const chunks = splitScript(text, pieceCharsFor(lang));
  if (chunks.length === 0) {
    throw new VoiceLabError('empty_script', 'Script contains no speakable words.');
  }

  const autoFallback = opts.autoFallbackToVaniTts !== false;
  const origin = normalizeOrigin(opts.pcBridgeUrl);

  if (!origin) {
    if (!autoFallback) {
      throw new VoiceLabError('bridge_error', 'PC Hunter TTS Lab bridge URL is not configured.');
    }
    opts.onProgress?.({ completed: 1, total: 1, status: 'Fallback: Vani Piper / System TTS' });
    return runFallbackTts({
      text,
      modelId: opts.modelId,
      language: lang,
      chunks: chunks.length,
      reason: 'No PC bridge URL configured — used Vani on-device Piper / System TTS.',
      engine: opts.fallbackEngine,
    });
  }

  if (spec.needsReferenceVoice && !(opts.voiceId || '').trim()) {
    throw new VoiceLabError(
      'reference_voice_required',
      `${spec.name} needs a consented reference voice before generating on the PC bridge.`,
    );
  }

  const doFetch = opts.fetchImpl ?? globalThis.fetch;
  if (typeof doFetch !== 'function') {
    if (!autoFallback) throw new VoiceLabError('bridge_error', 'HTTP fetch unavailable.');
    return runFallbackTts({
      text,
      modelId: opts.modelId,
      language: lang,
      chunks: chunks.length,
      reason: 'HTTP fetch unavailable — used Vani on-device Piper / System TTS.',
      engine: opts.fallbackEngine,
    });
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = (opts.apiToken || '').trim();
  if (token) headers.Authorization = `Bearer ${token}`;

  const engineLang = modelEngineCode(opts.modelId, lang);
  const timeoutMs = Math.max(1_000, opts.timeoutMs ?? 60_000);
  const pollIntervalMs = Math.max(10, opts.pollIntervalMs ?? 400);
  const cleartextWarning =
    origin.startsWith('http://') && !isLoopback(origin)
      ? 'Warning: non-HTTPS LAN URL is blocked on Android release builds (cleartextTrafficPermitted=false). Use HTTPS via scripts/hunter-tts-bridge.py.'
      : undefined;

  const wavParts: Uint8Array[] = [];
  let lastClipId = 'clip';

  try {
    for (let i = 0; i < chunks.length; i += 1) {
      if (opts.signal?.aborted) {
        throw new VoiceLabError('cancelled', 'Generation cancelled.');
      }
      opts.onProgress?.({
        completed: i,
        total: chunks.length,
        status: chunks.length > 1 ? `Part ${i + 1} of ${chunks.length} (PC bridge)` : 'Generating on PC bridge',
      });
      const res = await synthesizeChunkOnBridge({
        origin,
        text: chunks[i],
        modelId: opts.modelId,
        engineLanguage: engineLang,
        voiceId: (opts.voiceId || '').trim(),
        headers,
        timeoutMs,
        pollIntervalMs,
        signal: opts.signal,
        doFetch,
      });
      wavParts.push(res.wav);
      lastClipId = res.clipId;
    }

    const joined = joinWavBuffers(wavParts);
    opts.onProgress?.({ completed: chunks.length, total: chunks.length, status: 'Done' });
    return {
      backendUsed: 'hunter-pc-bridge',
      modelId: opts.modelId,
      language: lang,
      engineLanguageCode: engineLang,
      chunks: chunks.length,
      wav: joined.wav,
      durationSeconds: Math.round(joined.durationSeconds * 10) / 10,
      sampleRate: joined.sampleRate,
      channels: joined.channels,
      downloadFilename: safeDownloadName(text, lastClipId),
      cleartextWarning,
    };
  } catch (err) {
    if (err instanceof VoiceLabError && err.code === 'cancelled') throw err;
    if (opts.signal?.aborted) throw new VoiceLabError('cancelled', 'Generation cancelled.');
    if (!autoFallback) {
      if (err instanceof VoiceLabError) throw err;
      throw new VoiceLabError('bridge_error', err instanceof Error ? err.message : 'PC bridge failed.');
    }
    const reason = err instanceof Error ? err.message : 'PC bridge unreachable.';
    return runFallbackTts({
      text,
      modelId: opts.modelId,
      language: lang,
      chunks: chunks.length,
      reason: `PC bridge failed (${reason}) — fell back to Vani Piper / System TTS.`,
      engine: opts.fallbackEngine,
    });
  }
}
