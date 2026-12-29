/** Voice language + timing helpers shared by Home, Chat, Onboarding and Settings → Voice Engine. */

export const DEFAULT_VOICE_LANG = 'hi-IN';

export const VOICE_LANGS: { value: string; label: string; hint: string }[] = [
  { value: 'hi-IN', label: 'Hinglish', hint: 'Hindi + English mix (recommended)' },
  { value: 'en-IN', label: 'English (India)', hint: 'Indian English accent' },
  { value: 'bn-IN', label: 'Bengali (India)', hint: 'Bangla speech recognition & TTS' },
  { value: 'bn-BD', label: 'Bengali (BD)', hint: 'Bangla (Bangladesh)' },
  { value: 'en-US', label: 'English (US)', hint: 'US English' },
  { value: 'en-GB', label: 'English (UK)', hint: 'British English' },
  { value: 'auto', label: 'Auto (device)', hint: 'Phone ki language use karo' },
];

const ALLOWED_LANGS = new Set(VOICE_LANGS.map((l) => l.value));

function deviceLanguage(): string {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.language === 'string' && navigator.language.trim()) {
      return navigator.language.trim();
    }
  } catch {
    /* navigator unavailable */
  }
  return DEFAULT_VOICE_LANG;
}

/** Turn the saved preference ('hi-IN' | 'auto' | …) into a concrete BCP-47 tag for STT/TTS. */
export function resolveVoiceLang(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (value.toLowerCase() === 'auto') return deviceLanguage();
  if (ALLOWED_LANGS.has(value)) return value;
  return DEFAULT_VOICE_LANG;
}

/** Normalize a saved language value for storage ('auto' stays 'auto', junk falls back to hi-IN). */
export function cleanVoiceLangPref(raw: unknown): string {
  const value = typeof raw === 'string' ? raw.trim() : '';
  return ALLOWED_LANGS.has(value) ? value : DEFAULT_VOICE_LANG;
}

/** Voice idle timeout (seconds) → milliseconds. Accepts 4..40 s, defaults to 12 s. */
export function idleTimeoutMs(raw: unknown, fallbackSec = 12): number {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : Number(raw);
  const sec = Number.isFinite(n) && n > 0 ? Math.min(40, Math.max(4, n)) : fallbackSec;
  return Math.round(sec * 1000);
}

const HINGLISH_MARKERS = new Set([
  'aap', 'aapka', 'abhi', 'accha', 'acha', 'aur', 'bhai', 'batao', 'bata', 'bilkul',
  'chalo', 'chahiye', 'dost', 'hai', 'hain', 'hoon', 'hun', 'hua', 'hui', 'jao',
  'kaise', 'karo', 'kya', 'kyun', 'main', 'mera', 'meri', 'mere', 'mujhe', 'nahi',
  'namaste', 'pehle', 'phir', 'raha', 'rahi', 'rahe', 'sab', 'samajh', 'suno',
  'theek', 'thik', 'tum', 'tumhara', 'woh', 'yaar', 'yeh', 'zaroor',
]);

/**
 * Lightweight offline Hindi/Hinglish vs English detector for auto-picking the best
 * extracted Piper voice pack (`hi` vs `en`). Devanagari always selects `hi`; Latin
 * text with >=2 common Hinglish words (or >=20% Hinglish token share) selects `hi`.
 */
export function detectSpeechLanguage(text: string): 'hi' | 'en' {
  const sample = (text || '').trim();
  if (!sample) return 'hi';
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  const tokens = sample.toLowerCase().match(/[a-z]+/g) ?? [];
  if (!tokens.length) return 'hi';
  let hits = 0;
  for (const tok of tokens) {
    if (HINGLISH_MARKERS.has(tok)) hits += 1;
  }
  return hits >= 2 || (tokens.length <= 4 && hits >= 1) || hits / tokens.length >= 0.2 ? 'hi' : 'en';
}
