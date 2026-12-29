/**
 * Vani Voice Lab — Language compatibility matrix.
 *
 * Adapted from `akashtyagi534-tech/hunter-tts-lab` (`app/languages.py`, MIT).
 * Chatterbox: 19 verified languages (4 of Resemble's 23 excluded because audio.cpp
 * fails on them). VoxCPM2: 30 languages. OmniVoice: 646 upstream languages
 * (Vani surfaces the 55 core + Indian priority codes without bundling the full
 * 13 KB upstream table inside the mobile JS bundle).
 */

import type { VoiceLabModelId } from './catalog';

export const CHATTERBOX_LANGS = [
  'ar', 'da', 'de', 'el', 'en', 'es', 'fi', 'fr', 'hi', 'it',
  'ko', 'ms', 'nl', 'no', 'pl', 'pt', 'sv', 'sw', 'tr',
] as const;

export const VOXCPM2_LANGS = [
  'ar', 'my', 'zh', 'da', 'nl', 'en', 'fi', 'fr', 'de', 'el',
  'he', 'hi', 'id', 'it', 'ja', 'km', 'ko', 'lo', 'ms', 'no',
  'pl', 'pt', 'ru', 'es', 'sw', 'sv', 'tl', 'th', 'tr', 'vi',
] as const;

export const INDIA_PRIORITY_LANGS = [
  'bn', 'ta', 'te', 'mr', 'gu', 'pa', 'ur', 'kn', 'ml', 'ory', 'as',
  'npi', 'bho', 'mai', 'sa', 'sd', 'gom', 'ks', 'mni', 'sat', 'brx', 'tcy',
] as const;

/** Scripts written without word spaces or in dense glyph blocks (~4–6 chars/sec). */
export const DENSE_SCRIPT_LANGS = new Set<string>([
  'zh', 'ja', 'ko', 'th', 'lo', 'km', 'my', 'yue', 'nan', 'bo',
]);

/** App code -> engine code mapping where upstream models differ. */
export const MODEL_CODE_MAP: Partial<Record<VoiceLabModelId, Record<string, string>>> = {
  omnivoice: { ar: 'arb', tl: 'fil' },
};

const LANGUAGE_NAMES: Record<string, string> = {
  hi: 'Hindi',
  en: 'English',
  bn: 'Bengali',
  ta: 'Tamil',
  te: 'Telugu',
  mr: 'Marathi',
  gu: 'Gujarati',
  pa: 'Punjabi',
  ur: 'Urdu',
  kn: 'Kannada',
  ml: 'Malayalam',
  ory: 'Odia',
  as: 'Assamese',
  npi: 'Nepali',
  bho: 'Bhojpuri',
  mai: 'Maithili',
  sa: 'Sanskrit',
  sd: 'Sindhi',
  gom: 'Goan Konkani',
  ks: 'Kashmiri',
  mni: 'Manipuri',
  sat: 'Santali',
  brx: 'Bodo',
  tcy: 'Tulu',
  ar: 'Arabic',
  da: 'Danish',
  de: 'German',
  el: 'Greek',
  es: 'Spanish',
  fi: 'Finnish',
  fr: 'French',
  he: 'Hebrew',
  id: 'Indonesian',
  it: 'Italian',
  ja: 'Japanese',
  km: 'Khmer',
  ko: 'Korean',
  lo: 'Lao',
  ms: 'Malay',
  my: 'Burmese',
  nl: 'Dutch',
  no: 'Norwegian',
  pl: 'Polish',
  pt: 'Portuguese',
  ru: 'Russian',
  sv: 'Swedish',
  sw: 'Swahili',
  th: 'Thai',
  tl: 'Tagalog',
  tr: 'Turkish',
  vi: 'Vietnamese',
  zh: 'Chinese',
  yue: 'Cantonese',
  nan: 'Min Nan Chinese',
  bo: 'Tibetan',
};

const CHATTERBOX_SET = new Set<string>(CHATTERBOX_LANGS);
const VOXCPM2_SET = new Set<string>(VOXCPM2_LANGS);
const OMNIVOICE_CORE_SET = new Set<string>([
  ...Object.keys(LANGUAGE_NAMES),
  ...INDIA_PRIORITY_LANGS,
]);

export type HinglishMode = 'hi-devanagari' | 'hinglish-latin' | 'en' | 'other';

export function languageName(code: string): string {
  return LANGUAGE_NAMES[code] || code;
}

export function speaksLanguage(modelId: VoiceLabModelId, code: string): boolean {
  const normalized = (code || '').trim().toLowerCase();
  if (!normalized) return false;
  if (modelId === 'chatterbox') return CHATTERBOX_SET.has(normalized);
  if (modelId === 'voxcpm2') return VOXCPM2_SET.has(normalized);
  if (modelId === 'omnivoice') {
    return OMNIVOICE_CORE_SET.has(normalized);
  }
  return false;
}

export function supportedLanguages(modelId: VoiceLabModelId): Array<{ code: string; name: string }> {
  const codes =
    modelId === 'chatterbox'
      ? Array.from(CHATTERBOX_SET)
      : modelId === 'voxcpm2'
        ? Array.from(VOXCPM2_SET)
        : Array.from(OMNIVOICE_CORE_SET);
  return codes
    .map((code) => ({ code, name: languageName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function modelEngineCode(modelId: VoiceLabModelId, code: string): string {
  const normalized = (code || '').trim().toLowerCase();
  return MODEL_CODE_MAP[modelId]?.[normalized] || normalized;
}

/** Suggests the best-fit model for Hindi, Hinglish, English, or regional Indian languages. */
export function detectScriptPreference(text: string, language: string): {
  mode: HinglishMode;
  suggestedModel: VoiceLabModelId;
  reason: string;
} {
  const lang = (language || '').trim().toLowerCase();
  const hasDevanagari = /[\u0900-\u097F]/.test(text);

  if (lang === 'en') {
    return {
      mode: 'en',
      suggestedModel: 'voxcpm2',
      reason: 'English works on both VoxCPM2 (48 kHz) and Chatterbox (lighter memory).',
    };
  }
  if (lang === 'hi') {
    if (hasDevanagari) {
      return {
        mode: 'hi-devanagari',
        suggestedModel: 'chatterbox',
        reason: 'Devanagari Hindi is clearest and lightest on Chatterbox (MIT).',
      };
    }
    return {
      mode: 'hinglish-latin',
      suggestedModel: 'voxcpm2',
      reason: 'Romanized Hinglish reads significantly better on VoxCPM2 (Apache-2.0) than Chatterbox.',
    };
  }
  if ((INDIA_PRIORITY_LANGS as readonly string[]).includes(lang)) {
    return {
      mode: 'other',
      suggestedModel: 'omnivoice',
      reason: `${languageName(lang)} requires optional OmniVoice (CC-BY-NC) on PC, or Vani Android/Piper fallback.`,
    };
  }
  return {
    mode: 'other',
    suggestedModel: VOXCPM2_SET.has(lang) ? 'voxcpm2' : CHATTERBOX_SET.has(lang) ? 'chatterbox' : 'omnivoice',
    reason: VOXCPM2_SET.has(lang)
      ? `${languageName(lang)} is supported by VoxCPM2.`
      : `${languageName(lang)} requires checking model compatibility.`,
  };
}

/** Maps a Voice Lab language code to a BCP-47 locale tag for Vani Piper / Android System TTS fallback. */
export function fallbackLocaleFor(code: string): string {
  const normalized = (code || 'hi').trim().toLowerCase();
  if (normalized === 'en') return 'en-IN';
  if (normalized === 'hi') return 'hi-IN';
  if (normalized === 'bn') return 'bn-IN';
  if (normalized === 'ta') return 'ta-IN';
  if (normalized === 'te') return 'te-IN';
  if (normalized === 'mr') return 'mr-IN';
  if (normalized === 'gu') return 'gu-IN';
  if (normalized === 'pa') return 'pa-IN';
  if (normalized === 'ur') return 'ur-IN';
  if (normalized === 'kn') return 'kn-IN';
  if (normalized === 'ml') return 'ml-IN';
  return normalized;
}
