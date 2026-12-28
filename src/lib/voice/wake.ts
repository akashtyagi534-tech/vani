/**
 * Wake-word matching — pure helpers so the behaviour is easy to unit test.
 * Speech engines rarely transcribe "Hey Vani" twice the same way, so a handful of common
 * Hinglish / transliteration variants are folded together before comparing.
 */

const TOKEN_ALIASES: Record<string, string> = {
  hey: 'he',
  hay: 'he',
  hai: 'he',
  he: 'he',
  vani: 'vani',
  vanni: 'vani',
  vaani: 'vani',
  wani: 'vani',
  'वाणी': 'vani',
  'वानी': 'vani',
  'वनि': 'vani',
  'हे': 'he',
  'है': 'he',
  'हाय': 'he',
};

/** Lowercase, strip accents and punctuation, collapse whitespace. Keeps Devanagari letters. */
export function normalizeSpeech(text: string): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalToken(token: string): string {
  return TOKEN_ALIASES[token] ?? token;
}

export type WakeMatch = {
  /** True when the wake phrase appears (as whole words) anywhere in the transcript. */
  matched: boolean;
  /** Whatever the speaker said after the wake phrase, normalized. Empty for a bare wake word. */
  rest: string;
};

/** Look for `phrase` inside `transcript` (whole-word match, alias-tolerant) and return the trailing command. */
export function matchWake(transcript: string, phrase: string): WakeMatch {
  const phraseTokens = normalizeSpeech(phrase).split(' ').filter(Boolean).map(canonicalToken);
  if (phraseTokens.length === 0) return { matched: false, rest: '' };
  const words = normalizeSpeech(transcript).split(' ').filter(Boolean);
  const lastStart = words.length - phraseTokens.length;
  for (let i = 0; i <= lastStart; i += 1) {
    let ok = true;
    for (let j = 0; j < phraseTokens.length; j += 1) {
      if (canonicalToken(words[i + j]) !== phraseTokens[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return { matched: true, rest: words.slice(i + phraseTokens.length).join(' ').trim() };
    }
  }
  return { matched: false, rest: '' };
}
