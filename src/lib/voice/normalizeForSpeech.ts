/**
 * Unified Speech Text Normalization & Expressive Tag Pipeline for Vani TTS.
 *
 * Bridges the previously disconnected `marketing/speechSanitizer.ts` and
 * `marketing/numberNormalize.ts` modules into EVERY live TTS playback path
 * (`SentenceStreamBuffer`, `speakText`, `enqueueSpeechChunk`), so Android
 * System TTS, Sherpa-ONNX Piper, Web Speech, and Cartesia Sonic all sound
 * natural in Hindi, Hinglish, English, and Bengali.
 */
import { expandNumbersInText } from '../marketing/numberNormalize';
import { detectNarrationLanguage, sanitizeSpeechText } from '../marketing/speechSanitizer';
import { detectSpeechLanguage } from './language';

export type NormalizeForSpeechOptions = {
  /** Target BCP-47 preference or 'auto'. Used for number/abbreviation expansion. */
  lang?: string;
  /** Preserve official OmniVoice/neural non-verbal tags like `[laughter]` when engine supports them. */
  allowNonverbalTags?: boolean;
  /** Expand standalone numbers & decimals into spoken words for clearer Devanagari/English pronunciation. */
  expandNumbers?: boolean;
  /** Add gentle punctuation spacing for natural breathing pauses. */
  naturalPauses?: boolean;
};

const EMOJI_RE =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]+/gu;

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bDr\./gi, 'Doctor'],
  [/\bMr\./gi, 'Mister'],
  [/\bMrs\./gi, 'Misses'],
  [/\bMs\./gi, 'Miss'],
  [/\bProf\./gi, 'Professor'],
  [/\bvs\.?\b/gi, 'versus'],
  [/\betc\./gi, 'etcetera'],
  [/\be\.g\./gi, 'for example'],
  [/\bi\.e\./gi, 'that is'],
  [/\bapprox\./gi, 'approximately'],
  [/\bmin\./gi, 'minutes'],
  [/\bsec\./gi, 'seconds'],
  [/\bkm\b/gi, 'kilometers'],
  [/\bRs\.?\s*/gi, 'rupees '],
  [/₹\s*(\d[\d,]*(?:\.\d+)?)/g, '$1 rupees'],
  [/(\d+(?:\.\d+)?)\s*°\s*C\b/gi, '$1 degree Celsius'],
  [/(\d+(?:\.\d+)?)\s*°\s*F\b/gi, '$1 degree Fahrenheit'],
  [/(\d+(?:\.\d+)?)\s*%/g, '$1 percent'],
];

const INLINE_ACTION_LAUGH_RE = /(\*(?:laughs?|giggles?|chuckles?|smiles?|hugs?)\*|\((?:laughs?|giggles?|chuckles?|softly|smiling|sighs?)\))/gi;

/** Determine whether a chunk contains Devanagari script characters. */
export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

/** Determine whether a chunk contains Bengali script characters. */
export function hasBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

/**
 * Strip markdown/citations/URLs/code blocks cleanly (exact safe core shared by
 * `cleanForSpeech` and full TTS normalization).
 */
export function stripMarkdownForSpeech(raw: string): string {
  return (raw || '')
    .replace(/\[Source:[^\]]*\]/gi, '')
    .replace(/```[\s\S]*?```/g, ' code snippet ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/https?:\/\/\S+/gi, 'link')
    .replace(/[*_~#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Full TTS normalization pipeline:
 *  1. Strip citations, code fences, URLs, markdown.
 *  2. Convert/strip inline stage directions & emotion tags cleanly (keeping
 *     whitelisted non-verbal cues only when `allowNonverbalTags === true`).
 *  3. Strip decorative emojis so TTS never reads emoji names aloud.
 *  4. Expand currency, %, units, abbreviations, and numbers when `expandNumbers` is enabled.
 *  5. Smooth ellipses/dashes/danda into gentle natural breathing pauses.
 */
export function normalizeForSpeech(raw: string, opts: NormalizeForSpeechOptions = {}): string {
  if (!raw) return '';

  // Step 1: Handle citations, code blocks, URLs first (before generic bracket stripping).
  let text = raw
    .replace(/\[Source:[^\]]*\]/gi, '')
    .replace(/```[\s\S]*?```/g, ' code snippet ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/https?:\/\/\S+/gi, 'link');

  // Step 2: Handle tasteful inline laughter cues cleanly before stripping remaining emphasis.
  if (opts.allowNonverbalTags) {
    text = text.replace(/\*(?:laughs?|giggles?|chuckles?)\*/gi, '[laughter]');
    text = text.replace(/\((?:laughs?|giggles?|chuckles?)\)/gi, '[laughter]');
    text = text.replace(/\*(?:sighs?)\*/gi, '[sigh]');
    text = text.replace(/\((?:sighs?)\)/gi, '[sigh]');
  } else {
    text = text.replace(INLINE_ACTION_LAUGH_RE, ' ');
  }

  // Step 3: Strip unsupported [tag] / <tag> / markdown markers via existing speechSanitizer.
  text = sanitizeSpeechText(text, Boolean(opts.allowNonverbalTags));

  // Step 4: Strip remaining markdown noise & decorative emojis.
  text = text
    .replace(/[_~#>]+/g, ' ')
    .replace(EMOJI_RE, ' ');

  // Step 5: Expand currency, %, temperatures, and common abbreviations.
  if (opts.expandNumbers) {
    const devanagari = hasDevanagari(text);
    if (devanagari) {
      text = text
        .replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, '$1 रुपये')
        .replace(/(\d+(?:\.\d+)?)\s*%/g, '$1 प्रतिशत')
        .replace(/(\d+(?:\.\d+)?)\s*°\s*C\b/gi, '$1 डिग्री सेल्सियस');
    }
    for (const [re, replacement] of ABBREVIATIONS) {
      text = text.replace(re, replacement);
    }
    const numLang = devanagari ? 'hi' : (opts.lang ?? 'en').toLowerCase().startsWith('mr') ? 'mr' : 'en';
    text = expandNumbersInText(text, numLang);
  }

  // Step 6: Gentle natural speech pauses.
  if (opts.naturalPauses !== false) {
    text = text
      .replace(/\.{3,}/g, '… ')
      .replace(/([।॥?!])\s*/g, '$1 ')
      .replace(/\s*[—–]\s*/g, ' — ')
      .replace(/,\s*/g, ', ');
  }

  return text
    .replace(/\s+([.!?,;:।॥])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Pick the most natural BCP-47 voice locale for an individual spoken chunk
 * so Hindi/Hinglish/Bengali/English sentences pronounce accurately even when
 * the user switches languages mid-conversation.
 */
export function resolveSpeakLang(
  text: string,
  preferredLang?: string,
  hasExplicitVoice = false,
): string {
  const pref = (preferredLang || 'hi-IN').trim();
  const lowPref = pref.toLowerCase();
  if (hasBengali(text)) {
    return lowPref === 'bn-bd' ? 'bn-BD' : 'bn-IN';
  }
  if (hasDevanagari(text)) {
    return 'hi-IN';
  }
  // Respect an explicitly picked voice/locale for Latin-script speech (e.g. en-IN voice preview).
  if (hasExplicitVoice && lowPref && lowPref !== 'auto') {
    return pref;
  }
  const narration = detectNarrationLanguage(text);
  if (narration === 'bn') {
    return lowPref === 'bn-bd' ? 'bn-BD' : 'bn-IN';
  }
  if (narration === 'hi') {
    return 'hi-IN';
  }
  const detected = detectSpeechLanguage(text);
  if (detected === 'hi') return 'hi-IN';
  if (lowPref.startsWith('en-')) return pref;
  return 'en-IN';
}
