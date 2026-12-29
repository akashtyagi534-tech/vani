/**
 * Narration speech-tag sanitizer and Unicode script detector.
 *
 * Adapted from `akashtyagi534-tech/ghost-creator-vani`
 * (`modules/tts_lang_support.py`, MIT, commit 4bb92f30cea295151e4bbca1a0529b89448c8f01).
 */

export const OMNIVOICE_NONVERBAL_TAGS = new Set<string>([
  '[laughter]',
  '[sigh]',
  '[confirmation-en]',
  '[question-en]',
  '[question-ah]',
  '[question-oh]',
  '[question-ei]',
  '[question-yi]',
  '[surprise-ah]',
  '[surprise-oh]',
  '[surprise-wa]',
  '[surprise-yo]',
  '[dissatisfaction-hnn]',
]);

const BRACKET_RE = /\[[^[\]]{0,40}\]/g;
const ANGLE_RE = /<[^<>]{0,60}>/g;
const EMPHASIS_RE = /[*`]+/g;

function tidySpaces(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.!?,;:।॥])/g, '$1')
    .trim();
}

/**
 * Removes unsupported emotion tags (`[happy]`, `<pause>`) and markdown emphasis
 * so TTS engines never read markup aloud. Optionally preserves official OmniVoice
 * non-verbal sound cues (`[laughter]`, `[sigh]`).
 */
export function sanitizeSpeechText(text: string, keepNonverbal = false): string {
  if (!text) return '';
  const out = text
    .replace(BRACKET_RE, (match) => {
      const lower = match.trim().toLowerCase();
      if (keepNonverbal && OMNIVOICE_NONVERBAL_TAGS.has(lower)) return lower;
      return ' ';
    })
    .replace(ANGLE_RE, ' ')
    .replace(EMPHASIS_RE, '');
  return tidySpaces(out);
}

/** Strips ALL bracket/angle/markdown tags — safe for clean SRT captions and UI display. */
export function stripAllSpeechTags(text: string): string {
  return sanitizeSpeechText(text, false);
}

const SCRIPT_RANGES: Array<{ code: string; lo: number; hi: number }> = [
  { code: 'hi', lo: 0x0900, hi: 0x097f },
  { code: 'bn', lo: 0x0980, hi: 0x09ff },
  { code: 'gu', lo: 0x0a80, hi: 0x0aff },
  { code: 'or', lo: 0x0b00, hi: 0x0b7f },
  { code: 'ta', lo: 0x0b80, hi: 0x0bff },
  { code: 'te', lo: 0x0c00, hi: 0x0c7f },
];

export function detectNarrationLanguage(text: string): string {
  if (!text) return '';
  const counts: Record<string, number> = {};
  let latin = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a)) {
      latin += 1;
      continue;
    }
    for (const r of SCRIPT_RANGES) {
      if (cp >= r.lo && cp <= r.hi) {
        counts[r.code] = (counts[r.code] ?? 0) + 1;
        break;
      }
    }
  }
  let best = '';
  let bestCount = 0;
  for (const [code, count] of Object.entries(counts)) {
    if (count > bestCount) {
      best = code;
      bestCount = count;
    }
  }
  if (best && bestCount >= latin) return best;
  if (latin > 0) return 'en';
  return best;
}
