/**
 * Vani Voice Lab — Script splitter, Devanagari-safe filename builder, and PCM16 WAV joiner.
 *
 * Adapted from `akashtyagi534-tech/hunter-tts-lab` (`app/speech.py`, MIT).
 */

import { GAP_SECONDS, PIECE_CHARS, DENSE_PIECE_CHARS } from './catalog';
import { DENSE_SCRIPT_LANGS } from './languages';

// Sentence enders across scripts: Latin, Devanagari danda/double danda, CJK, Arabic/Urdu,
// Burmese, Khmer, Ethiopic, Armenian.
const ENDERS = new Set<string>([
  '.', '!', '?',
  '\u0964', '\u0965',
  '\u3002', '\uFF01', '\uFF1F',
  '\u061F', '\u06D4',
  '\u104B', '\u17D4', '\u1362', '\u0589',
]);

const SOFT_BREAKS = [
  ',', ';', ':',
  '\u2014', '\u060C', '\u061B', '\u3001', '\uFF0C', '\uFF1B', '\uFF1A',
];

const HAS_WORD_CHAR = /[\p{L}\p{N}_]/u;
const SLUG_TOKENS = /[\p{L}\p{M}\p{N}]+/gu;

export function pieceCharsFor(language: string): number {
  return DENSE_SCRIPT_LANGS.has((language || '').trim().toLowerCase())
    ? DENSE_PIECE_CHARS
    : PIECE_CHARS;
}

function cutLongSentence(sentence: string, limit: number): string[] {
  const out: string[] = [];
  let s = sentence;
  const minCut = Math.floor(limit / 3);
  while (s.length > limit) {
    const win = s.slice(0, limit);
    let at = -1;
    for (const ch of SOFT_BREAKS) {
      const idx = win.lastIndexOf(ch);
      if (idx > at) at = idx;
    }
    if (at < minCut) at = win.lastIndexOf(' ');
    if (at < minCut) at = limit - 1;
    const head = s.slice(0, at + 1).trim();
    if (head) out.push(head);
    s = s.slice(at + 1).trim();
  }
  if (s) out.push(s);
  return out;
}

/**
 * Splits a script into chunks of at most `limit` characters, breaking on sentence
 * endings first, then soft punctuation, then spaces. Lines always end sentences.
 */
export function splitScript(text: string, limit: number = PIECE_CHARS): string[] {
  const safeLimit = Math.max(10, Math.floor(limit));
  const sentences: string[] = [];

  for (const rawLine of (text || '').replace(/\r/g, '\n').split('\n')) {
    const line = rawLine.trim().replace(/\s+/g, ' ');
    if (!line) continue;
    let current = '';
    for (const ch of line) {
      current += ch;
      if (ENDERS.has(ch)) {
        const s = current.trim();
        if (s) sentences.push(s);
        current = '';
      }
    }
    const tail = current.trim();
    if (tail) sentences.push(tail);
  }

  const pieces: string[] = [];
  let buf = '';
  for (const sentence of sentences) {
    for (const part of cutLongSentence(sentence, safeLimit)) {
      if (!HAS_WORD_CHAR.test(part)) continue;
      if (buf && buf.length + 1 + part.length > safeLimit) {
        pieces.push(buf);
        buf = part;
      } else {
        buf = buf ? `${buf} ${part}` : part;
      }
    }
  }
  if (buf) pieces.push(buf);
  return pieces;
}

/**
 * Keeps Unicode letters (`L`), combining marks (`M` — essential for Devanagari matras),
 * and numbers (`N`) so Hindi download filenames stay readable instead of losing vowel signs.
 */
export function safeDownloadName(text: string, clipId: string): string {
  const tokens = (text || '').match(SLUG_TOKENS) || [];
  const slug = tokens.slice(0, 6).join('-').slice(0, 48) || 'voice';
  const suffix = (clipId || 'clip').slice(-6);
  return `${slug}-${suffix}.wav`;
}

export type ParsedWav = {
  audioFormat: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
  dataOffset: number;
  dataLength: number;
  durationSeconds: number;
};

function ascii(bytes: Uint8Array, offset: number, len: number): string {
  let s = '';
  for (let i = 0; i < len; i += 1) s += String.fromCharCode(bytes[offset + i]);
  return s;
}

/** Parses RIFF/WAVE header without copying PCM payload. Throws on malformed input. */
export function parseWavHeader(bytes: Uint8Array): ParsedWav {
  if (bytes.length < 44 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WAVE') {
    throw new Error('Not a valid RIFF/WAVE file.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataLength = 0;

  while (offset + 8 <= bytes.length) {
    const chunkId = ascii(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;
    if (bodyStart + chunkSize > bytes.length) {
      throw new Error('Truncated WAV chunk.');
    }
    if (chunkId === 'fmt ') {
      if (chunkSize < 16) throw new Error('Invalid WAV fmt chunk.');
      audioFormat = view.getUint16(bodyStart, true);
      channels = view.getUint16(bodyStart + 2, true);
      sampleRate = view.getUint32(bodyStart + 4, true);
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataLength = chunkSize;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (channels <= 0 || sampleRate <= 0 || bitsPerSample <= 0 || dataOffset < 0) {
    throw new Error('WAV header is missing fmt or data chunk.');
  }
  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8);
  const durationSeconds = bytesPerSecond > 0 ? dataLength / bytesPerSecond : 0;

  return { audioFormat, channels, sampleRate, bitsPerSample, dataOffset, dataLength, durationSeconds };
}

/** Joins PCM WAV chunks with identical format, inserting `gapSeconds` of silence between them. */
export function joinWavBuffers(
  parts: Uint8Array[],
  gapSeconds: number = GAP_SECONDS,
): { wav: Uint8Array; durationSeconds: number; sampleRate: number; channels: number } {
  if (parts.length === 0) throw new Error('No WAV chunks to join.');
  const parsed = parts.map((p) => parseWavHeader(p));
  const ref = parsed[0];
  if (ref.audioFormat !== 1) {
    throw new Error('Only uncompressed PCM WAV chunks can be joined.');
  }
  for (let i = 1; i < parsed.length; i += 1) {
    const p = parsed[i];
    if (
      p.audioFormat !== ref.audioFormat ||
      p.channels !== ref.channels ||
      p.sampleRate !== ref.sampleRate ||
      p.bitsPerSample !== ref.bitsPerSample
    ) {
      throw new Error('Engine changed audio format between chunks; cannot join.');
    }
  }

  const blockAlign = ref.channels * (ref.bitsPerSample / 8);
  const silenceFrames = Math.max(0, Math.round(ref.sampleRate * Math.max(0, gapSeconds)));
  const silenceBytes = silenceFrames * blockAlign;

  let totalDataBytes = 0;
  for (let i = 0; i < parsed.length; i += 1) {
    if (i > 0) totalDataBytes += silenceBytes;
    totalDataBytes += parsed[i].dataLength;
  }

  const out = new Uint8Array(44 + totalDataBytes);
  const view = new DataView(out.buffer);
  out.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  view.setUint32(4, 36 + totalDataBytes, true);
  out.set([0x57, 0x41, 0x56, 0x45], 8); // WAVE
  out.set([0x66, 0x6d, 0x74, 0x20], 12); // fmt 
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, ref.channels, true);
  view.setUint32(24, ref.sampleRate, true);
  view.setUint32(28, ref.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, ref.bitsPerSample, true);
  out.set([0x64, 0x61, 0x74, 0x61], 36); // data
  view.setUint32(40, totalDataBytes, true);

  let cursor = 44;
  for (let i = 0; i < parts.length; i += 1) {
    if (i > 0) cursor += silenceBytes; // Uint8Array is zero-initialized
    const p = parsed[i];
    out.set(parts[i].subarray(p.dataOffset, p.dataOffset + p.dataLength), cursor);
    cursor += p.dataLength;
  }

  const durationSeconds = totalDataBytes / (ref.sampleRate * blockAlign);
  return { wav: out, durationSeconds, sampleRate: ref.sampleRate, channels: ref.channels };
}
