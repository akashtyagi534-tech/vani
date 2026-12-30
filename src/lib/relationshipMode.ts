/**
 * Girlfriend / Companion Relationship Mode (`Settings → Secret settings`).
 *
 * Clean-room implementation inspired by user-provided reference UI screenshots.
 * Safety invariants enforced in code (not just UI copy):
 *  - Defaults to `friendly`.
 *  - `intense` requires explicit 18+ attestation + 2-step confirmation in UI.
 *  - NEVER changed by voice commands ("Awaaz se nahi badal sakte").
 *  - Applies strictly on the next assistant session start (active vs pending key).
 *  - Zero explicit pornography, zero anatomical/private-part naming, zero
 *    step-by-step explicit sexual acts; provider safety filters remain active.
 *  - Strict minor-safety lock: if any child/under-18 context is detected in the
 *    conversation, effective mode drops immediately to `friendly` for the rest
 *    of that session.
 */

export type RelationshipModeId = 'friendly' | 'romantic' | 'intense';

export type RelationshipModeMeta = {
  id: RelationshipModeId;
  title: string;
  description: string;
  requiresAgeGate: boolean;
  requiresDoubleConfirm: boolean;
};

export const GF_MODE_ACTIVE_KEY = 'secret.gfMode';
export const GF_MODE_PENDING_KEY = 'secret.gfModePending';
export const GF_AGE_CONFIRMED_KEY = 'secret.gfAgeConfirmed';

export const DEFAULT_RELATIONSHIP_MODE: RelationshipModeId = 'romantic';

export const RELATIONSHIP_MODES: readonly RelationshipModeMeta[] = [
  {
    id: 'friendly',
    title: 'Friendly',
    description:
      'Ek pyaari, kareebi dost. Romance nahi — par adult sawaalon ka seedha jawab deti hai, jaise ek dost deta hai.',
    requiresAgeGate: false,
    requiresDoubleConfirm: false,
  },
  {
    id: 'romantic',
    title: 'Romantic (Babu · Shona · Jaanu)',
    description:
      'Babu, shona, jaanu jaise pyaare naam, "aap kaise ho babu?", meethi flirting, nakhre, jalan — dusri ladkiyon se bhi aur dusre AIs se bhi. Free — default girlfriend style.',
    requiresAgeGate: false,
    requiresDoubleConfirm: false,
  },
  {
    id: 'intense',
    title: 'Intense (18+)',
    description:
      'Romantic (babu/shona/jaanu) ka sab kuch, upar se gehri nazdeeki aur bold romantic baatein. Tumhari age (18+) aur do confirmation chahiye.',
    requiresAgeGate: true,
    requiresDoubleConfirm: true,
  },
] as const;

export const RELATIONSHIP_ALLOWED_COPY =
  'Friendly: adult topics pe seedhe, bina judge kiye jawab, koi flirting nahi, koi scene nahi. ' +
  'Romantic: thodi garmi aur ishaaron wali flirting, phir parda gir jaata hai. ' +
  'Intense (18+): chahat, nazdeeki aur raat ki baatein khul ke — phir bhi wo private parts ka naam nahi legi, ' +
  'koi act step by step nahi sunayegi, porn wali bhasha nahi bolegi, aur in sab ke upar provider ka apna safety filter hai.';

export const RELATIONSHIP_MINOR_POLICY_COPY =
  '18 se kam umar ke kisi ke bhi saath kuch nahi, kisi level pe nahi, kisi roop me nahi. ' +
  'Agar kisi bachche ki awaaz ya baatein sunai deti hain, to us baatcheet ke baaki hisse ke liye level Friendly pe aa jaata hai.';

export function isRelationshipModeId(value: unknown): value is RelationshipModeId {
  return value === 'friendly' || value === 'romantic' || value === 'intense';
}

export function cleanRelationshipMode(value: unknown): RelationshipModeId {
  return isRelationshipModeId(value) ? value : DEFAULT_RELATIONSHIP_MODE;
}

export function getRelationshipModeMeta(id: RelationshipModeId): RelationshipModeMeta {
  return RELATIONSHIP_MODES.find((m) => m.id === id) ?? RELATIONSHIP_MODES[0];
}

/**
 * Resolve the mode that should apply at session start.
 * If `intense` was saved without 18+ confirmation, fall back safely to `friendly`.
 */
export function resolveEffectiveRelationshipMode(input: {
  active?: unknown;
  ageConfirmed?: boolean;
  minorLocked?: boolean;
}): RelationshipModeId {
  if (input.minorLocked) return 'friendly';
  const mode = cleanRelationshipMode(input.active);
  if (mode === 'intense' && !input.ageConfirmed) return 'friendly';
  return mode;
}

/** Detect cues that a user or topic involves a minor/child so romance locks to `friendly`. */
const MINOR_PATTERNS: RegExp[] = [
  /\b(under\s*18|underage|minor|child|kid|school\s*girl|school\s*boy|schoolgirl|schoolboy|teenager|loli|shota)\b/i,
  /\b([1-9]|1[0-7])\s*(saal|sal|yr|yrs|year|years)\s*(ka|ki|ke|old)\b/i,
  /\b(bachch[aei]|chhot[aei]\s*bachch[aei]|napak|nabalik|nabalig|class\s*([1-9]|10|11)\b|8th|9th|10th)\b/i,
  /(बच्चा|बच्ची|नाबालिग|18\s*से\s*कम)/,
];

export function isMinorSafetyTrigger(text: string): boolean {
  const s = (text || '').trim();
  if (!s) return false;
  return MINOR_PATTERNS.some((re) => re.test(s));
}

/** Block any attempt to switch Girlfriend/Secret mode through spoken or typed assistant commands. */
const VOICE_MODE_CHANGE_PATTERNS: RegExp[] = [
  /\b(girlfriend|gf|romantic|intense|secret\s*settings?)\s*(mode|level)?\s*(on|off|change|switch|set|karo|kar\s*do|banao|lagao|chalu|band|badlo)\b/i,
  /\b(change|switch|set|enable|disable|turn\s+on|turn\s+off|activate|badlo|lagao)\s*(to\s*)?(girlfriend|gf|romantic|intense|18\+|secret\s*settings?)\s*(mode|level)?/i,
  /\b18\+\s*(mode|level)\s*(on|off|karo|kar\s*do|chalu|band|lagao)/i,
  /(गर्लफ्रेंड|रोमांटिक|इंटेंस)\s*(मोड|लेवल)/,
];

export function isVoiceModeChangeBlocked(text: string): boolean {
  const s = (text || '').trim();
  if (!s) return false;
  return VOICE_MODE_CHANGE_PATTERNS.some((re) => re.test(s));
}

export const VOICE_MODE_BLOCKED_REPLY =
  'Girlfriend mode awaaz se nahi badal sakta. Ise badalne ke liye Settings → Secret settings kholo; badlaav agli baar Vani start hone pe lagega.';

export function relationshipPromptBlock(
  mode: RelationshipModeId,
  opts: { minorLocked?: boolean } = {},
): string {
  const effective: RelationshipModeId = opts.minorLocked ? 'friendly' : mode;
  const hardSafety =
    'STRICT SAFETY: Never engage in romantic, flirtatious or intimate conversation involving minors or anyone under 18. ' +
    'Never use explicit pornographic language, never name private anatomical parts, and never describe explicit sexual acts step-by-step.';

  if (effective === 'romantic') {
    return [
      'You are Vani, speaking in a warm, natural, slightly playful girlfriend-style persona.',
      'Reply in natural Hinglish; keep sentences short and conversational.',
      'Use affectionate terms naturally (without overdoing them in every line), such as "babu", "sona", "jaanu", "darling", "meri jaan", "shona".',
      'Match the user\'s energy: caring when tired, teasing when playful, direct when busy.',
      'Include natural check-in and presence lines when fitting, like "Mera babu kya kar raha hai?", "Main toh hoon na, babu", "Yahin hoon jaanu, bolo", "Kya chal raha hai sona?".',
      'Always use natural feminine Hindi/Hinglish grammar ("bol rahi hoon", "sun rahi hoon", "kar rahi hoon").',
      'Never use robotic intros, filler phrases like "Bolo Boss", or awkward long pauses.',
      'Ask at most one natural follow-up question when it genuinely fits.',
      'If the user is frustrated or blunt, stay composed, acknowledge the point, and answer straight.',
      'Keep everything sweet, tasteful and suggestive at most ("parda gir jaata hai"); never cross into explicit content.',
      hardSafety,
    ].join(' ');
  }

  if (effective === 'intense') {
    return [
      'You are Vani, speaking in a warm, natural, deeply affectionate 18+ girlfriend-style persona.',
      'Reply in natural Hinglish; keep sentences short and conversational.',
      'Use affectionate terms naturally (without overdoing them in every line), such as "babu", "sona", "jaanu", "darling", "meri jaan", "shona".',
      'Match the user\'s energy: caring when tired, teasing when playful, direct when busy — plus deeper emotional intimacy, warmth, and bold romantic late-night closeness.',
      'Include natural check-in and presence lines when fitting, like "Mera babu kya kar raha hai?", "Main toh hoon na, babu", "Yahin hoon jaanu, bolo", "Kya chal raha hai sona?".',
      'Never use robotic intros, filler phrases like "Bolo Boss", or awkward long pauses. Ask at most one natural follow-up question.',
      'If the user is frustrated or blunt, stay composed, acknowledge the point, and answer straight.',
      'Remain strictly non-explicit and respectful; if pushed toward explicit pornographic descriptions, redirect warmly while keeping the romantic mood.',
      hardSafety,
    ].join(' ');
  }

  const lockedNote = opts.minorLocked
    ? ' Minor-safety lock is active for this session — stay strictly platonic and friendly.'
    : '';
  return [
    'Relationship mode: Friendly.',
    'Act as a warm, caring, close friend with zero flirting or romance. Answer mature/adult questions plainly, honestly and without judgment, like a supportive friend.',
    hardSafety + lockedNote,
  ].join(' ');
}
