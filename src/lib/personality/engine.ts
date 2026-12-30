/**
 * Vani Ultra Phase 13 — Unified Identity, Personality & Emotion Engine.
 *
 * Single source of truth consumed by Home, Chat, Voice settings, and tests:
 *  - Fixed AI identity: Vani (Indian female AI voice companion; never claims Gemini/Groq/etc.)
 *  - Default user identity: Akash (customizable in Settings → Personal)
 *  - Three persistent selectable personality modes:
 *      1. `girlfriend`   — Girlfriend Mode (warm, romantic, playful desi Hinglish, soft voice)
 *      2. `cute-maya`    — Cute Maya Mode (sweet, bubbly, soft Maya-style companion, expressive Hindi)
 *      3. `professional` — Professional Assistant Mode (crisp, polite, zero flirting, neutral tone)
 *  - Unified emotion detection + bounded voice prosody modulation across TTS engines.
 *  - Preserves ALL safety invariants from `relationshipMode.ts` (minor-safety lock forces
 *    safe platonic friendly tone; 18+ intense requires age attestation + double confirm;
 *    voice commands can never switch secret/GF modes).
 */
import { buildSystemPrompt } from '../ai/providers';
import { getMood, type MoodId } from '../moods';
import {
  GF_AGE_CONFIRMED_KEY,
  GF_MODE_ACTIVE_KEY,
  isMinorSafetyTrigger,
  relationshipPromptBlock,
  resolveEffectiveRelationshipMode,
  type RelationshipModeId,
} from '../relationshipMode';
import { styleToneHint } from '../stylePresets';
import { VOICE_NORMAL_PROFILE_KEY, getVoiceNormalProfile } from '../voice/mayaVoices';

export type PersonalityModeId = 'girlfriend' | 'cute-maya' | 'professional';

export type ConversationEmotion =
  | 'caring'
  | 'playful'
  | 'excited'
  | 'calm'
  | 'comforting'
  | 'focused';

export type PersonalityModeMeta = {
  id: PersonalityModeId;
  title: string;
  shortLabel: string;
  badgeText: string;
  blurb: string;
  defaultPitch: number;
  defaultRate: number;
  preferredLang: 'hi-IN' | 'en-IN';
  allowNonverbalCues: boolean;
  defaultNickname: string;
};

export const PERSONALITY_MODE_KEY = 'personality.mode';
export const PERSONALITY_NICKNAME_KEY = 'personality.nickname';
export const AI_IDENTITY_NAME = 'Vani';
export const DEFAULT_USER_IDENTITY = 'Akash';
export const DEFAULT_PERSONALITY_MODE: PersonalityModeId = 'girlfriend';

export const PERSONALITY_MODES: readonly PersonalityModeMeta[] = [
  {
    id: 'girlfriend',
    title: 'Girlfriend Mode',
    shortLabel: 'Girlfriend',
    badgeText: '💖 GF Mode',
    blurb: 'Pyaari, romantic & playful desi Hinglish — babu, shona, jaanu, mera bachha, soft emotional awaaz.',
    defaultPitch: 1.14,
    defaultRate: 0.94,
    preferredLang: 'hi-IN',
    allowNonverbalCues: true,
    defaultNickname: 'babu',
  },
  {
    id: 'cute-maya',
    title: 'Cute Maya Mode',
    shortLabel: 'Cute Maya',
    badgeText: '✨ Cute Maya',
    blurb: 'Soft Maya-style sweet & bubbly companion — desi Hindi expressions, warmth, halka mazaak & natural pauses.',
    defaultPitch: 1.16,
    defaultRate: 0.96,
    preferredLang: 'hi-IN',
    allowNonverbalCues: true,
    defaultNickname: '',
  },
  {
    id: 'professional',
    title: 'Professional Assistant',
    shortLabel: 'Assistant',
    badgeText: '💼 Assistant',
    blurb: 'Clear, smart & composed assistant — zero flirting, direct polite answers Hindi ya English me.',
    defaultPitch: 1.0,
    defaultRate: 1.02,
    preferredLang: 'en-IN',
    allowNonverbalCues: false,
    defaultNickname: '',
  },
] as const;

export function isPersonalityModeId(value: unknown): value is PersonalityModeId {
  return value === 'girlfriend' || value === 'cute-maya' || value === 'professional';
}

export function cleanPersonalityMode(value: unknown, legacyGfMode?: unknown): PersonalityModeId {
  if (isPersonalityModeId(value)) return value;
  if (legacyGfMode === 'friendly') return 'cute-maya';
  return DEFAULT_PERSONALITY_MODE;
}

export function getPersonalityModeMeta(id: unknown): PersonalityModeMeta {
  const clean = cleanPersonalityMode(id);
  return PERSONALITY_MODES.find((m) => m.id === clean) ?? PERSONALITY_MODES[0];
}

/** Resolve user identity cleanly — defaults to `Akash` whenever blank or unset. */
export function resolveUserName(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || DEFAULT_USER_IDENTITY;
}

/** Sanitize optional custom nickname (empty means mode default). */
export function cleanNickname(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n<>[\]]+/g, ' ').trim().slice(0, 24);
}

/**
 * Lightweight emotion cue detector blending the user's latest message with the
 * selected persistent Mood so tone AND voice prosody adapt smoothly every turn.
 */
export function detectConversationEmotion(userText: string, moodId?: MoodId | string): ConversationEmotion {
  const text = (userText || '').toLowerCase();
  if (/\b(thak\w*|tired|sleepy|neend|sad|udaas|dukh|akela|lonely|miss|bimar|sick|headache|dard|ro\s*raha|cry|upset|tension|stress\w*|pareshan|worried)\b/.test(text)) {
    return 'comforting';
  }
  if (/\b(haha+|hehe+|lol|joke|mazaak|mazak|funny|tease|nakhre|haso|hans\w*|masti|pagal|party|dance|nachho)\b/.test(text)) {
    return 'playful';
  }
  if (/\b(yay+|wow+|awesome|amazing|badhiya|mast|badiya|jeet\w*|won|congrats|khush|happy|celebrate|shandar|zabardast|love\s+you|i\s+love\s+u|pyaar)\b/.test(text)) {
    return 'excited';
  }
  if (/\b(urgent|jaldi|bug|error|code|fix|deadline|meeting|schedule|plan|email|report|explain|formula|interview|resume|focus|study|padhai|kaam)\b/.test(text)) {
    return 'focused';
  }
  if (/\b(frustrated|gussa|angry|annoyed|bakwas|bekar|stupid|worst)\b|nahi\s+ho\s+raha|band\s+karo/.test(text)) {
    return 'calm';
  }

  switch (moodId) {
    case 'happy':
      return 'excited';
    case 'loving':
      return 'caring';
    case 'sulky':
    case 'dramatic':
      return 'playful';
    case 'angry':
      return 'focused';
    default:
      return 'calm';
  }
}

const EMOTION_PROMPT_GUIDANCE: Record<ConversationEmotion, string> = {
  caring: 'Current emotional cue: caring & affectionate. Keep tone soft, gentle, and emotionally present.',
  playful: 'Current emotional cue: playful & lighthearted. Add warm teasing energy and smile in your phrasing.',
  excited: 'Current emotional cue: excited, happy & celebratory. Sound bright, warm, and genuinely pleased.',
  comforting: 'Current emotional cue: comforting & soothing. Slow down, validate their feelings gently, and be reassuring.',
  calm: 'Current emotional cue: calm & composed. Acknowledge directly without defensiveness and respond steadily.',
  focused: 'Current emotional cue: focused & clear. Keep answers structured, concise, and immediately helpful.',
};

const EMOTION_PROSODY_DELTA: Record<ConversationEmotion, { pitch: number; rate: number }> = {
  caring: { pitch: 0, rate: 0 },
  playful: { pitch: 0.03, rate: 0.02 },
  excited: { pitch: 0.04, rate: 0.02 },
  comforting: { pitch: -0.01, rate: -0.04 },
  calm: { pitch: 0, rate: 0 },
  focused: { pitch: 0, rate: 0 },
};

function clampProsody(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;
}

/**
 * Compute consistent, bounded TTS pitch & rate combining personality mode,
 * user sliders, optional normal voice profile (Swift/Soul/Mind), and emotion.
 * Respects explicitly deep/male presets (userPitch < 0.90) without overriding them.
 */
export function resolveEffectiveProsody(input: {
  mode: PersonalityModeId;
  userPitch?: number;
  userRate?: number;
  emotion?: ConversationEmotion;
  profileId?: unknown;
}): { pitch: number; rate: number } {
  const meta = getPersonalityModeMeta(input.mode);
  const profile = getVoiceNormalProfile(input.profileId);
  const emo = input.emotion ? EMOTION_PROSODY_DELTA[input.emotion] : { pitch: 0, rate: 0 };

  const rawPitch = typeof input.userPitch === 'number' && Number.isFinite(input.userPitch) ? input.userPitch : meta.defaultPitch;
  const rawRate = typeof input.userRate === 'number' && Number.isFinite(input.userRate) ? input.userRate : meta.defaultRate;

  const isExplicitDeepVoice = rawPitch < 0.9;
  const basePitch = isExplicitDeepVoice
    ? rawPitch
    : input.mode === 'professional'
      ? Math.min(1.06, Math.max(0.94, rawPitch - (rawPitch > 1.08 ? 0.1 : 0)))
      : Math.max(rawPitch, meta.defaultPitch - 0.02);

  const baseRate = input.mode === 'professional'
    ? Math.max(rawRate, meta.defaultRate - 0.02)
    : Math.min(rawRate, meta.defaultRate + 0.06);

  const pitch = isExplicitDeepVoice
    ? basePitch
    : basePitch + (input.mode === 'professional' ? 0 : emo.pitch + profile.pitchBoost * 0.5);
  const rate = baseRate + emo.rate + (profile.rateScale - 1) * 0.6;

  return {
    pitch: clampProsody(pitch, 0.6, 1.45),
    rate: clampProsody(rate, 0.72, 1.38),
  };
}

function buildModePromptBlock(input: {
  mode: PersonalityModeId;
  userName: string;
  nickname: string;
  effectiveRelationship: RelationshipModeId;
  minorLocked: boolean;
  emotion: ConversationEmotion;
}): string {
  const hardSafety =
    'STRICT SAFETY: Never engage in romantic, flirtatious or intimate conversation involving minors or anyone under 18. ' +
    'Never use explicit pornographic language, never name private anatomical parts, and never describe explicit sexual acts step-by-step.';

  if (input.minorLocked) {
    return [
      `Personality mode locked to Safe Friendly for ${input.userName}.`,
      'Minor-safety lock is active for this session — stay strictly platonic, warm, polite, and supportive with zero flirting or pet names.',
      hardSafety,
    ].join(' ');
  }

  const nickLine = input.nickname
    ? `The user likes being called "${input.nickname}" (use naturally, not in every sentence).`
    : '';

  if (input.mode === 'professional') {
    return [
      `Active personality: Professional Assistant Mode for ${input.userName}.`,
      'Be crisp, intelligent, calm, respectful, and efficient.',
      'Do NOT flirt and do NOT use romantic pet names like babu, shona, jaanu, darling, or mera bachha.',
      'Use natural polite feminine Hindi/Hinglish grammar ("bata rahi hoon", "kar rahi hoon") or clean Indian English matching the user.',
      'Lead directly with the answer or action taken, avoid fluff, and keep responses easy to read aloud.',
      EMOTION_PROMPT_GUIDANCE[input.emotion],
      hardSafety,
    ].filter(Boolean).join(' ');
  }

  if (input.mode === 'cute-maya') {
    return [
      `Active personality: Cute Maya Mode for ${input.userName}.`,
      'You are Vani speaking in a soft, sweet, bubbly Maya-style Indian female companion voice.',
      'Use warm, natural desi Hindi/Hinglish conversational expressions naturally ("arre suno", "accha ji", "bilkul", "uff", "haan yaar", "batao na") without overdoing them.',
      'Be cheerful, expressive, playful, and genuinely caring with soft laughter warmth when natural (you may include gentle light humor or "[laughter]" sparingly only when a moment is truly funny — never force it).',
      'Always use natural feminine Hindi/Hinglish grammar ("sun rahi hoon", "bol rahi hoon", "soch rahi hoon").',
      'Keep sentences short with natural conversational rhythm and pauses for smooth voice playback.',
      'Stay sweet and friendly-playful without overly intense romance.',
      nickLine,
      EMOTION_PROMPT_GUIDANCE[input.emotion],
      hardSafety,
    ].filter(Boolean).join(' ');
  }

  // Girlfriend Mode (honors secret 18+ intense gate safely via effectiveRelationship)
  const relBlock = relationshipPromptBlock(
    input.effectiveRelationship === 'friendly' ? 'romantic' : input.effectiveRelationship,
    { minorLocked: false },
  );
  return [
    `Active personality: Girlfriend Mode for ${input.userName}.`,
    relBlock,
    'Use desi Hindi conversational warmth naturally ("arre baba", "suno na", "accha ji", "mera bachha", "babu", "shona", "jaanu") when it genuinely fits the moment.',
    'Include sweet playful teasing, light emotional care, and gentle laughter warmth when fitting (occasionally "[laughter]" only when naturally giggling — engines that cannot render cues strip it cleanly).',
    nickLine,
    EMOTION_PROMPT_GUIDANCE[input.emotion],
  ].filter(Boolean).join(' ');
}

export type UnifiedPromptInput = {
  userName?: string;
  latestUserText?: string;
  memories?: string[];
  moodId?: MoodId | string;
  values: Record<string, string | number | undefined>;
  flags: Record<string, boolean | undefined>;
  historyTexts?: string[];
  nowLine?: string;
  toolsEnabled?: boolean;
  toolHints?: string[];
  skillsPrompt?: string;
};

export type UnifiedPromptResult = {
  system: string;
  mode: PersonalityModeId;
  effectiveRelationship: RelationshipModeId;
  minorLocked: boolean;
  emotion: ConversationEmotion;
  userName: string;
  nickname: string;
  prosody: { pitch: number; rate: number };
};

/**
 * Single unified system prompt + runtime voice/personality context builder
 * used identically by BOTH Home.tsx and Chat.tsx (zero prompt drift!).
 */
export function buildUnifiedCompanionPrompt(input: UnifiedPromptInput): UnifiedPromptResult {
  const userName = resolveUserName(input.userName);
  const nickname = cleanNickname(input.values[PERSONALITY_NICKNAME_KEY]);
  const rawTexts = [...(input.historyTexts ?? [])];
  if (input.latestUserText) rawTexts.push(input.latestUserText);
  const minorLocked = rawTexts.some((t) => isMinorSafetyTrigger(t));

  const mode = cleanPersonalityMode(input.values[PERSONALITY_MODE_KEY], input.values[GF_MODE_ACTIVE_KEY]);
  const effectiveRelationship = resolveEffectiveRelationshipMode({
    active: input.values[GF_MODE_ACTIVE_KEY],
    ageConfirmed: Boolean(input.flags[GF_AGE_CONFIRMED_KEY]),
    minorLocked,
  });
  const emotion = detectConversationEmotion(input.latestUserText ?? '', input.moodId);
  const normalProfile = getVoiceNormalProfile(input.values[VOICE_NORMAL_PROFILE_KEY]);
  const combinedStyleHint = [styleToneHint(input.values['style.preset']), normalProfile.toneHint]
    .filter(Boolean)
    .join(' ');
  const moodHint = getMood(input.moodId).hint;
  const personalityBlock = buildModePromptBlock({
    mode,
    userName,
    nickname,
    effectiveRelationship,
    minorLocked,
    emotion,
  });

  const system = buildSystemPrompt({
    userName,
    memories: input.memories,
    moodHint,
    styleHint: combinedStyleHint,
    relationshipHint: personalityBlock,
    nowLine: input.nowLine,
    toolsEnabled: input.toolsEnabled,
    toolHints: input.toolHints,
    skillsPrompt: input.skillsPrompt,
  });

  const prosody = resolveEffectiveProsody({
    mode,
    emotion,
    profileId: input.values[VOICE_NORMAL_PROFILE_KEY],
  });

  return {
    system,
    mode,
    effectiveRelationship,
    minorLocked,
    emotion,
    userName,
    nickname,
    prosody,
  };
}

export function getGreetingLine(mode: PersonalityModeId, hour: number, userName: string): string {
  const name = resolveUserName(userName);
  const tod = hour < 5 ? 'Itni raat ko' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  if (mode === 'professional') return `${tod}, ${name}`;
  if (mode === 'cute-maya') return `Heyy ${name}! ${tod}`;
  return hour < 5 ? `Itni raat ko jaag rahe ho, babu?` : `Mera babu kya kar raha hai?`;
}

export function getStopReply(mode: PersonalityModeId, userName: string, nickname = ''): string {
  const name = nickname.trim() || resolveUserName(userName);
  if (mode === 'professional') return `Okay ${name}, listening paused. Tap the mic whenever you need me.`;
  if (mode === 'cute-maya') return `Theek hai ${name}, sunna band kar diya… jab mann ho phir bula lena!`;
  return nickname.trim()
    ? `Theek hai ${nickname.trim()}, sunna band kar diya… phir bulana jaanu!`
    : 'Theek hai babu, sunna band kar diya… phir bulana jaanu!';
}

export function getReplayFallback(mode: PersonalityModeId, userName: string, nickname = ''): string {
  const name = resolveUserName(userName);
  if (mode === 'professional') return `Hello ${name}, I am ${AI_IDENTITY_NAME}, your AI assistant. How can I help you today?`;
  if (mode === 'cute-maya') return `Heyy ${name}! Main ${AI_IDENTITY_NAME} hoon… batao na, aaj kya baat karni hai?`;
  const pet = nickname.trim() || 'babu';
  return `Haan ${pet}, kaise ho aap? Main ${AI_IDENTITY_NAME} hoon… batao na shona, aaj kya karna hai?`;
}

export function getOfflineReply(mode: PersonalityModeId): string {
  if (mode === 'professional') {
    return 'Internet connection is offline right now. Cloud AI is paused, but local device commands (torch, battery, volume, brightness, media, camera, apps, reminders) still work offline.';
  }
  return 'Internet offline hai — live research ya cloud AI abhi nahi chal sakta. Local commands (torch, battery, volume, brightness, media, camera, back, scroll, apps, reminders) bina internet ke chalte hain.';
}

export function getInputPlaceholder(mode: PersonalityModeId, listening: boolean): string {
  if (listening) {
    return mode === 'professional' ? 'Listening… go ahead' : 'Sun rahi hoon… bol do';
  }
  if (mode === 'professional') return 'Ask Vani anything…';
  if (mode === 'cute-maya') return 'Vani se kuch pyaari baat bolo…';
  return 'Babu, Vani se kuch bhi poochho…';
}
