/**
 * Cartesia Sonic Neural TTS Client (BYOK — zero hardcoded API keys).
 *
 * Adapted from MIT-licensed Maya-ai-automation-android (`CartesiaVoiceClient.kt`),
 * upgraded to Cartesia's official `/tts/bytes` REST API (`sonic-multilingual`)
 * for natural expressive Hindi / Hinglish / English girl voices.
 *
 * API key is stored encrypted in Android Keystore via `loadOptionalSecret('cartesia')`.
 * Whenever no key is saved, offline, or the API fails, callers fall back cleanly to
 * Vani's auto-female Android / Piper TTS engine.
 */
import { loadOptionalSecret, saveOptionalSecret } from '../secrets';

export const CARTESIA_BASE_URL = 'https://api.cartesia.ai';
export const CARTESIA_API_VERSION = '2024-06-10';
export const CARTESIA_DEFAULT_MODEL = 'sonic-multilingual';
export const CARTESIA_VOICE_ID_STORAGE_KEY = 'vani.voice.cartesiaVoiceId.v1';
export const CARTESIA_ENABLED_STORAGE_KEY = 'vani.voice.cartesiaEnabled.v1';

export type CartesiaVoice = {
  id: string;
  name: string;
  language: string;
  gender?: string;
  description?: string;
};

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let activeAbort: AbortController | null = null;
let activeSeq = 0;

export function stopCartesiaAudio(): void {
  activeSeq += 1;
  if (activeAbort) {
    try {
      activeAbort.abort();
    } catch {
      /* ignore */
    }
    activeAbort = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      /* ignore */
    }
    activeAudio = null;
  }
  if (activeObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      /* ignore */
    }
    activeObjectUrl = null;
  }
}

export function loadCartesiaConfig(storage: Storage | undefined = globalThis.localStorage): {
  enabled: boolean;
  voiceId: string;
} {
  if (!storage) return { enabled: false, voiceId: '' };
  try {
    return {
      enabled: storage.getItem(CARTESIA_ENABLED_STORAGE_KEY) === '1',
      voiceId: (storage.getItem(CARTESIA_VOICE_ID_STORAGE_KEY) ?? '').trim(),
    };
  } catch {
    return { enabled: false, voiceId: '' };
  }
}

export function saveCartesiaConfig(
  cfg: { enabled?: boolean; voiceId?: string },
  storage: Storage | undefined = globalThis.localStorage,
): void {
  if (!storage) return;
  try {
    if (typeof cfg.enabled === 'boolean') {
      storage.setItem(CARTESIA_ENABLED_STORAGE_KEY, cfg.enabled ? '1' : '0');
    }
    if (typeof cfg.voiceId === 'string') {
      storage.setItem(CARTESIA_VOICE_ID_STORAGE_KEY, cfg.voiceId.trim().slice(0, 128));
    }
  } catch {
    /* ignore */
  }
}

export async function loadCartesiaApiKey(): Promise<string> {
  return (await loadOptionalSecret('cartesia').catch(() => '')).trim();
}

export async function saveCartesiaApiKey(key: string): Promise<void> {
  await saveOptionalSecret('cartesia', key);
}

export async function fetchCartesiaVoices(
  apiKey: string,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<{ ok: true; voices: CartesiaVoice[] } | { ok: false; error: string }> {
  const key = apiKey.trim();
  if (!key) return { ok: false, error: 'Cartesia API key khali hai.' };
  try {
    const res = await fetchFn(`${CARTESIA_BASE_URL}/voices`, {
      method: 'GET',
      headers: {
        'X-API-Key': key,
        'Cartesia-Version': CARTESIA_API_VERSION,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return { ok: false, error: `Cartesia HTTP ${res.status}` };
    const data = (await res.json()) as unknown;
    const rawList = Array.isArray(data)
      ? data
      : Array.isArray((data as { data?: unknown[] })?.data)
        ? (data as { data: unknown[] }).data
        : Array.isArray((data as { voices?: unknown[] })?.voices)
          ? (data as { voices: unknown[] }).voices
          : [];
    const voices: CartesiaVoice[] = [];
    for (const item of rawList) {
      const v = (item ?? {}) as Record<string, unknown>;
      const id = typeof v.id === 'string' ? v.id.trim() : '';
      const name = typeof v.name === 'string' ? v.name.trim() : id;
      if (!id) continue;
      voices.push({
        id,
        name,
        language: typeof v.language === 'string' ? v.language : 'hi',
        gender: typeof v.gender === 'string' ? v.gender : undefined,
        description: typeof v.description === 'string' ? v.description : undefined,
      });
    }
    return { ok: true, voices };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Cartesia network error.' };
  }
}

export async function synthesizeCartesiaSpeech(input: {
  text: string;
  apiKey: string;
  voiceId: string;
  language?: string;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}): Promise<{ ok: true; blob: Blob } | { ok: false; error: string; aborted?: boolean }> {
  const key = input.apiKey.trim();
  const voiceId = input.voiceId.trim();
  const text = input.text.trim();
  if (!key) return { ok: false, error: 'Cartesia API key set nahi hai.' };
  if (!voiceId) return { ok: false, error: 'Cartesia voice ID chuno.' };
  if (!text) return { ok: false, error: 'Text khali hai.' };

  const langCode = (input.language ?? 'hi').toLowerCase().split('-')[0] || 'hi';
  const fetchFn = input.fetchFn ?? globalThis.fetch;

  try {
    const res = await fetchFn(`${CARTESIA_BASE_URL}/tts/bytes`, {
      method: 'POST',
      headers: {
        'X-API-Key': key,
        'Cartesia-Version': CARTESIA_API_VERSION,
        'Content-Type': 'application/json',
      },
      signal: input.signal,
      body: JSON.stringify({
        model_id: CARTESIA_DEFAULT_MODEL,
        transcript: text,
        voice: { mode: 'id', id: voiceId },
        language: langCode,
        output_format: {
          container: 'mp3',
          encoding: 'mp3',
          sample_rate: 44100,
        },
      }),
    });
    if (!res.ok) return { ok: false, error: `Cartesia TTS HTTP ${res.status}` };
    const blob = await res.blob();
    if (!blob || blob.size === 0) return { ok: false, error: 'Empty audio from Cartesia.' };
    return { ok: true, blob };
  } catch (err) {
    if (input.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return { ok: false, error: 'Cancelled', aborted: true };
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Cartesia synthesis error.' };
  }
}

export async function playCartesiaBlob(blob: Blob): Promise<boolean> {
  stopCartesiaAudio();
  const mySeq = activeSeq;
  if (typeof Audio === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  const url = URL.createObjectURL(blob);
  activeObjectUrl = url;
  const audio = new Audio(url);
  activeAudio = audio;
  return new Promise<boolean>((resolve) => {
    audio.onended = () => {
      if (activeSeq === mySeq) stopCartesiaAudio();
      resolve(true);
    };
    audio.onerror = () => {
      if (activeSeq === mySeq) stopCartesiaAudio();
      resolve(false);
    };
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {
        if (activeSeq === mySeq) stopCartesiaAudio();
        resolve(false);
      });
    }
  });
}

/**
 * Full abortable synthesize + play helper for live speech playback.
 * Returns `{ ok: true }` once audio finishes, `{ ok: false, aborted: true }` if interrupted,
 * or `{ ok: false, error }` when caller should immediately fall back to Piper / Android TTS.
 */
export async function speakCartesiaLive(input: {
  text: string;
  apiKey: string;
  voiceId: string;
  language?: string;
  fetchFn?: typeof fetch;
  onStart?: () => void;
}): Promise<{ ok: true } | { ok: false; error: string; aborted?: boolean }> {
  stopCartesiaAudio();
  const mySeq = activeSeq;
  const ac = new AbortController();
  activeAbort = ac;

  const res = await synthesizeCartesiaSpeech({
    text: input.text,
    apiKey: input.apiKey,
    voiceId: input.voiceId,
    language: input.language,
    signal: ac.signal,
    fetchFn: input.fetchFn,
  });

  if (activeSeq !== mySeq || ac.signal.aborted) {
    return { ok: false, error: 'Cancelled', aborted: true };
  }
  if (!res.ok) {
    if (activeAbort === ac) activeAbort = null;
    return res;
  }
  if (activeAbort === ac) activeAbort = null;
  try {
    input.onStart?.();
  } catch {
    /* ignore */
  }
  const played = await playCartesiaBlob(res.blob);
  if (activeSeq !== mySeq) return { ok: false, error: 'Cancelled', aborted: true };
  return played ? { ok: true } : { ok: false, error: 'Cartesia audio playback failed.' };
}
