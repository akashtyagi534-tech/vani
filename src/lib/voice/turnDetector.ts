/**
 * Clean-room Hinglish / Hindi / English end-of-turn detector.
 * Decides how long to wait after the last speech fragment before sending the turn,
 * so Vani doesn't interrupt mid-sentence pauses and snaps quickly on complete questions.
 */

const INCOMPLETE_END_WORDS = new Set([
  // Hinglish
  'aur', 'lekin', 'par', 'kyunki', 'toh', 'to', 'phir', 'matlab', 'jaise', 'ya', 'ki', 'ke', 'ka', 'mein', 'me', 'se', 'ko', 'pe',
  // English
  'and', 'but', 'or', 'because', 'so', 'then', 'if', 'that', 'with', 'about', 'for', 'to', 'of', 'the', 'a', 'an', 'like', 'well', 'um', 'uh',
  // Hindi
  'और', 'लेकिन', 'पर', 'क्योंकि', 'तो', 'फिर', 'मतलब', 'जैसे', 'या', 'कि', 'के', 'का', 'में', 'से', 'को',
]);

const COMPLETE_END_RE = /[?!।॥.]\s*$/;
const STOP_PHRASE_RE = /\b(stop listening|band karo|chup ho jao|bye vani|bas karo|ruk jao|quit live|exit live)\b|बंद करो|चुप हो जाओ|रुक जाओ/i;

export type TurnAssessment = {
  state: 'empty' | 'incomplete' | 'complete';
  recommendedWaitMs: number;
  isStopCommand: boolean;
};

export function assessTurnEnd(transcript: string, baseIdleMs = 1100): TurnAssessment {
  const clean = transcript.trim();
  if (!clean) return { state: 'empty', recommendedWaitMs: baseIdleMs, isStopCommand: false };
  if (STOP_PHRASE_RE.test(clean)) {
    return { state: 'complete', recommendedWaitMs: 250, isStopCommand: true };
  }
  if (/[,…–—-]\s*$/.test(clean) || /\.\.\.\s*$/.test(clean)) {
    return { state: 'incomplete', recommendedWaitMs: Math.max(baseIdleMs, 1750), isStopCommand: false };
  }
  const words = clean.toLowerCase().replace(/[.,!?।]+$/g, '').split(/\s+/).filter(Boolean);
  const lastWord = words[words.length - 1] ?? '';
  if (INCOMPLETE_END_WORDS.has(lastWord) || words.length === 1) {
    return { state: 'incomplete', recommendedWaitMs: Math.max(baseIdleMs, 1650), isStopCommand: false };
  }
  if (COMPLETE_END_RE.test(clean)) {
    return { state: 'complete', recommendedWaitMs: Math.max(450, Math.min(900, baseIdleMs)), isStopCommand: false };
  }
  return { state: 'complete', recommendedWaitMs: Math.max(700, Math.min(1300, baseIdleMs)), isStopCommand: false };
}

export function isVoiceStopCommand(transcript: string): boolean {
  return STOP_PHRASE_RE.test(transcript.trim());
}
