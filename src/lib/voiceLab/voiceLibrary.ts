/**
 * Vani Voice Lab — Consented Reference Voice Library.
 *
 * Adapted from `akashtyagi534-tech/hunter-tts-lab` (`app/voices.py`, MIT).
 * Strictly isolated from Wake-Word training storage (`vani.voiceLab.voices.v1`).
 */

import { parseWavHeader } from './scriptSplitter';

export const VOICE_LAB_STORAGE_KEY = 'vani.voiceLab.voices.v1';
export const VOICE_MIN_SECONDS = 3.0;
export const VOICE_MAX_SECONDS = 30.0;
export const VOICE_MAX_BYTES = 12 * 1024 * 1024;
export const VOICE_MAX_NAME_LENGTH = 40;

export type VoiceLabReference = {
  id: string;
  name: string;
  durationSeconds: number;
  sampleRate: number;
  channels: number;
  sizeBytes: number;
  consentConfirmed: true;
  createdAt: string;
  /** Strictly marks this as voice-cloning reference metadata, never a wake-word sample. */
  module: 'voice-lab';
};

export type WavValidationResult =
  | { ok: true; durationSeconds: number; sampleRate: number; channels: number; sizeBytes: number }
  | { ok: false; error: string };

export function cleanVoiceName(raw: string): string {
  const cleaned = (raw || '')
    .replace(/[\x00-\x1f<>]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, VOICE_MAX_NAME_LENGTH);
  return cleaned || 'My voice';
}

/** Validates an uncompressed 16-bit PCM WAV clip between 3 and 30 seconds and ≤12 MB. */
export function validateReferenceWav(bytes: Uint8Array): WavValidationResult {
  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, error: 'Recording is empty.' };
  }
  if (bytes.byteLength > VOICE_MAX_BYTES) {
    return { ok: false, error: 'Recording is too large (max 12 MB). Use 5–10 seconds of speech.' };
  }
  let info;
  try {
    info = parseWavHeader(bytes);
  } catch {
    return { ok: false, error: 'That file could not be read as a valid RIFF/WAVE recording.' };
  }
  if (info.audioFormat !== 1 || info.bitsPerSample !== 16) {
    return { ok: false, error: 'Reference audio must be uncompressed 16-bit PCM WAV.' };
  }
  if (info.durationSeconds < VOICE_MIN_SECONDS) {
    return {
      ok: false,
      error: `Recording is ${info.durationSeconds.toFixed(1)} s long; at least ${VOICE_MIN_SECONDS} s is required.`,
    };
  }
  if (info.durationSeconds > VOICE_MAX_SECONDS) {
    return {
      ok: false,
      error: `Recording is ${info.durationSeconds.toFixed(1)} s long; keep it under ${VOICE_MAX_SECONDS} s.`,
    };
  }
  return {
    ok: true,
    durationSeconds: Math.round(info.durationSeconds * 10) / 10,
    sampleRate: info.sampleRate,
    channels: info.channels,
    sizeBytes: bytes.byteLength,
  };
}

function makeVoiceId(): string {
  const bytes = new Uint8Array(6);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadVoiceLibrary(storage: Storage | undefined = globalThis.localStorage): VoiceLabReference[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(VOICE_LAB_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is VoiceLabReference =>
        Boolean(v) &&
        typeof v.id === 'string' &&
        typeof v.name === 'string' &&
        v.consentConfirmed === true &&
        v.module === 'voice-lab',
    );
  } catch {
    return [];
  }
}

function saveVoiceLibrary(items: VoiceLabReference[], storage: Storage | undefined): void {
  if (!storage) return;
  storage.setItem(VOICE_LAB_STORAGE_KEY, JSON.stringify(items));
}

export function addVoiceReference(
  input: { name: string; wavBytes: Uint8Array; consentConfirmed: boolean },
  storage: Storage | undefined = globalThis.localStorage,
): VoiceLabReference {
  if (!input.consentConfirmed) {
    throw new Error('Explicit speaker consent confirmation is required before storing a voice reference.');
  }
  const check = validateReferenceWav(input.wavBytes);
  if (!check.ok) throw new Error(check.error);

  const entry: VoiceLabReference = {
    id: makeVoiceId(),
    name: cleanVoiceName(input.name),
    durationSeconds: check.durationSeconds,
    sampleRate: check.sampleRate,
    channels: check.channels,
    sizeBytes: check.sizeBytes,
    consentConfirmed: true,
    createdAt: new Date().toISOString(),
    module: 'voice-lab',
  };
  saveVoiceLibrary([entry, ...loadVoiceLibrary(storage)], storage);
  return entry;
}

export function renameVoiceReference(
  id: string,
  name: string,
  storage: Storage | undefined = globalThis.localStorage,
): VoiceLabReference[] {
  const next = loadVoiceLibrary(storage).map((v) =>
    v.id === id ? { ...v, name: cleanVoiceName(name) } : v,
  );
  saveVoiceLibrary(next, storage);
  return next;
}

export function deleteVoiceReference(
  id: string,
  storage: Storage | undefined = globalThis.localStorage,
): VoiceLabReference[] {
  const next = loadVoiceLibrary(storage).filter((v) => v.id !== id);
  saveVoiceLibrary(next, storage);
  return next;
}
