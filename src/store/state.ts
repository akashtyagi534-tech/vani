import { DEFAULT_THEME, type FontChoice, type ThemeId, isThemeId } from '../lib/themes';
import { ORB_STYLE_IDS, type OrbStyleId, isOrbStyleId } from '../lib/orbs';
import { MOODS, type MoodId } from '../lib/moods';
import { PROVIDER_IDS, cleanModelId, isProviderId, type ProviderId } from '../lib/ai/catalog';
import { DEFAULT_VOICE_LANG, cleanVoiceLangPref } from '../lib/voice/language';
import type { DecisionEntry, DecisionKind, StudyCard } from '../lib/tools/types';
import { defaultInstalledSkills } from '../lib/skills/engine';
import type { InstalledSkillState } from '../lib/skills/types';
import { defaultInstalledPlugins } from '../lib/plugins';
import type { InstalledPluginState } from '../lib/plugins/types';
import { isVibeId } from '../lib/vibes';
import { DEFAULT_STYLE_PRESET, STYLE_PRESET_KEY, cleanStylePreset } from '../lib/stylePresets';
import {
  DEFAULT_PERSONALITY_MODE,
  PERSONALITY_MODE_KEY,
  PERSONALITY_NICKNAME_KEY,
  cleanNickname,
  cleanPersonalityMode,
} from '../lib/personality/engine';
import {
  MAX_REPORT_TEMPLATES,
  defaultReportTemplates,
  sanitiseReportTemplates,
  type ReportTemplate,
} from '../lib/reports';
import {
  SESSION_KEY as STUDY_SESSION_KEY,
  parseStudySessionValue,
  sanitiseStudyLog,
  type StudyLogEntry,
} from '../lib/study';

export type UpgradeProposal = {
  id: string;
  title: string;
  summary: string;
  category: 'skill' | 'plugin' | 'rag' | 'ui' | 'security';
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
};

export type LocalFileNote = {
  id: string;
  name: string;
  content: string;
  updatedAt: number;
};

export type { ProviderId };

export type ChatMessage = {
  id: string;
  role: 'user' | 'vani';
  text: string;
  ts: number;
  /** Assistant messages: which provider/model produced this reply (for the meta line). */
  provider?: ProviderId;
  model?: string;
  /** True while tokens are still streaming in. Always reset to false when rehydrating. */
  pending?: boolean;
  /** True when the user pressed Stop mid-reply and partial text was kept. */
  stopped?: boolean;
  /** User-facing failure text when the reply could not be completed. */
  error?: string;
  errorCode?: string;
  /** Tools Vani used while producing this reply (shown as small chips under the bubble). */
  tools?: ChatToolChip[];
};

export type ChatToolChip = { name: string; label: string; ok: boolean; pending?: boolean };

export type ReplyPatch = Partial<Pick<ChatMessage, 'pending' | 'stopped' | 'error' | 'errorCode' | 'tools'>>;

export type Conversation = {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
};

export type MemoryNote = {
  id: string;
  text: string;
  tag: string;
  createdAt: number;
};

export type Settings = {
  theme: ThemeId;
  orbStyle: OrbStyleId;
  font: FontChoice;
  scale: number;
  radius: number;
  reduceMotion: boolean;
  orbTint: string | null;
  userName: string;
  mood: MoodId;
  wakeEnabled: boolean;
  wakeWord: string;
  continuous: boolean;
  bargeIn: boolean;
  ttsRate: number;
  pitch: number;
  provider: ProviderId;
  /** Per-provider model override. Empty string means "use the provider's default model". */
  models: Record<ProviderId, string>;
  temperature: number;
  autoSpeak: boolean;
  haptics: boolean;
};

export type Secrets = {
  gemini: string;
  groq: string;
  openrouter: string;
};

export type AppData = {
  version: number;
  onboardingDone: boolean;
  settings: Settings;
  secrets: Secrets;
  flags: Record<string, boolean>;
  values: Record<string, string | number>;
  agents: Record<string, boolean>;
  conversations: Conversation[];
  activeConversationId: string | null;
  memories: MemoryNote[];
  permissions: Record<string, boolean>;
  secretUnlocked: boolean;
  /** Real trace of tools Vani ran, blocked or reported (Settings → Decision log). */
  decisionLog: DecisionEntry[];
  /** Study deck; starter cards + cards added by Vani via the add_flashcard tool. */
  studyCards: StudyCard[];
  /** Offline-bundled Skills Marketplace state (keyed by skill name). */
  installedSkills: Record<string, InstalledSkillState>;
  /** Safe Android/TypeScript Plugin Marketplace state (keyed by plugin id). */
  installedPlugins: Record<string, InstalledPluginState>;
  /** Manual approval queue for self-upgrade proposals (never auto-applied). */
  upgradeProposals: UpgradeProposal[];
  /** Local markdown/text files created in Tools → Files & Notes. */
  localFiles: LocalFileNote[];
  /** Saved WhatsApp group report templates (built-in + user-created). */
  reportTemplates: ReportTemplate[];
  /** Completed / early-ended Study Mode sessions, newest first. */
  studyLog: StudyLogEntry[];
};

export type AppAction =
  | { type: 'SET_SETTING'; key: keyof Settings; value: Settings[keyof Settings] }
  | { type: 'SET_SECRET'; provider: ProviderId; value: string }
  | { type: 'SET_FLAG'; id: string; value: boolean }
  | { type: 'SET_VALUE'; id: string; value: string | number }
  | { type: 'SET_PERMISSION'; id: string; value: boolean }
  | { type: 'SET_AGENT'; id: string; value: boolean }
  | { type: 'HYDRATE_SECRETS'; secrets: Secrets }
  | { type: 'COMPLETE_ONBOARDING'; userName?: string }
  | { type: 'NEW_CONVERSATION'; id: string; now: number }
  | { type: 'SELECT_CONVERSATION'; id: string }
  | { type: 'ADD_MESSAGE'; conversationId: string; message: ChatMessage; title?: string }
  | { type: 'BEGIN_REPLY'; conversationId: string; message: ChatMessage }
  | { type: 'APPEND_REPLY'; conversationId: string; messageId: string; delta: string }
  | { type: 'SET_REPLY_TOOLS'; conversationId: string; messageId: string; tools: ChatToolChip[] }
  | { type: 'END_REPLY'; conversationId: string; messageId: string; patch?: ReplyPatch }
  | { type: 'TRUNCATE_AFTER_LAST_USER'; conversationId: string }
  | { type: 'CLEAR_CONVERSATION'; id: string }
  | { type: 'DELETE_CONVERSATION'; id: string }
  | { type: 'CLEAR_ALL_CHATS' }
  | { type: 'ADD_MEMORY'; note: MemoryNote }
  | { type: 'UPDATE_MEMORY'; id: string; text: string; tag: string }
  | { type: 'DELETE_MEMORY'; id: string }
  | { type: 'CLEAR_MEMORY' }
  | { type: 'LOG_DECISION'; entry: DecisionEntry }
  | { type: 'CLEAR_DECISIONS' }
  | { type: 'ADD_STUDY_CARD'; card: StudyCard }
  | { type: 'DELETE_STUDY_CARD'; id: string }
  | { type: 'SET_STUDY_KNOWN'; id: string; known: boolean }
  | { type: 'UNLOCK_SECRET' }
  | { type: 'LOCK_SECRET' }
  | { type: 'INSTALL_SKILL'; name: string; state: InstalledSkillState }
  | { type: 'TOGGLE_SKILL'; name: string; enabled: boolean }
  | { type: 'REMOVE_SKILL'; name: string }
  | { type: 'INSTALL_PLUGIN'; id: string; state: InstalledPluginState }
  | { type: 'TOGGLE_PLUGIN'; id: string; enabled: boolean }
  | { type: 'REMOVE_PLUGIN'; id: string }
  | { type: 'ADD_PROPOSAL'; proposal: UpgradeProposal }
  | { type: 'SET_PROPOSAL_STATUS'; id: string; status: UpgradeProposal['status'] }
  | { type: 'DELETE_PROPOSAL'; id: string }
  | { type: 'SAVE_LOCAL_FILE'; file: LocalFileNote }
  | { type: 'DELETE_LOCAL_FILE'; id: string }
  | { type: 'SAVE_REPORT_TEMPLATE'; template: ReportTemplate }
  | { type: 'DELETE_REPORT_TEMPLATE'; id: string }
  | { type: 'RESET_REPORT_TEMPLATES' }
  | { type: 'ADD_STUDY_LOG'; entry: StudyLogEntry }
  | { type: 'CLEAR_STUDY_LOG' }
  | { type: 'RESET_ALL' }
  | { type: 'HYDRATE'; data: AppData };

export const STORAGE_KEY = 'vani.app.v1';
export const STATE_VERSION = 3;

export const DEFAULT_SETTINGS: Settings = {
  theme: DEFAULT_THEME,
  orbStyle: 'nebula',
  font: 'grotesk',
  scale: 1,
  radius: 20,
  reduceMotion: false,
  orbTint: null,
  userName: '',
  mood: 'loving',
  // Phase 3: wake-word listening runs a foreground SpeechRecognizer loop, so it is opt-in.
  wakeEnabled: false,
  wakeWord: 'Hey Vani',
  continuous: false,
  bargeIn: true,
  ttsRate: 0.96,
  pitch: 1.14,
  provider: 'gemini',
  models: { gemini: '', groq: '', openrouter: '' },
  temperature: 0.7,
  autoSpeak: true,
  haptics: true,
};

export const DEFAULT_FLAGS: Record<string, boolean> = {
  'voice.preferOfflineStt': false,
  'voice.echoCancel': true,
  'voice.btMic': false,
  'voice.earpiece': false,
  'voice.wakeBeep': true,
  'voice.lowLatency': true,
  'voice.showTranscript': true,
  'beh.autoFollow': true,
  'beh.greeting': true,
  'beh.shareContext': false,
  'aware.notifications': true,
  'aware.batteryAlerts': true,
  'battery.unrestricted': false,
  'battery.lowPowerMode': false,
  'battery.sleepWhenIdle': true,
  'appearance.edgeGlow': true,
  'appearance.floatingOrb': false,
  'appearance.hudGrid': true,
  'appearance.lightStatusBar': false,
  'trg.newNotification': false,
  'trg.charging': false,
  'trg.screenUnlock': false,
  'trg.lowBattery': true,
  'trg.locationExit': false,
  'safety.appLock': false,
  'applock.lockOnBackground': true,
  'applock.biometric': true,
  'safety.faceLock': false,
  'safety.touchGuard': true,
  'safety.sos': false,
  'safety.studyMode': false,
  'safety.scamShield': true,
  'safety.paymentGuard': true,
  'perm.accessibility': false,
  'perm.notificationAccess': false,
  'perm.overlay': false,
  'perm.batteryUnrestricted': false,
  'perm.sms': false,
  'perm.contacts': false,
  'perm.phone': false,
  'perm.camera': false,
  'perm.location': false,
  'perm.files': false,
  'tools.enabled': true,
};

export const DEFAULT_VALUES: Record<string, string | number> = {
  'voice.lang': DEFAULT_VOICE_LANG,
  'voice.ttsVoice': '',
  'beh.sensitivity': 60,
  'beh.idleTimeout': 45,
  'beh.voiceIdle': 12,
  'aware.wakeSensitivity': 70,
  'battery.idleSleepMin': 5,
  'safety.autoLockDelay': 30,
  'applock.pinSalt': '',
  'applock.pinHash': '',
  'applock.pinLength': 0,
  'applock.patternSalt': '',
  'applock.patternHash': '',
  'applock.failedAttempts': 0,
  'applock.lockUntil': 0,
  [STYLE_PRESET_KEY]: DEFAULT_STYLE_PRESET,
  'study.session': '',
  'study.sessionMin': 25,
  'study.breakMin': 5,
  'trg.cooldownMin': 15,
  'appearance.glowIntensity': 65,
  'vibes.current': 'chill',
  'secret.gfMode': 'romantic',
  'secret.gfModePending': 'romantic',
  [PERSONALITY_MODE_KEY]: DEFAULT_PERSONALITY_MODE,
  [PERSONALITY_NICKNAME_KEY]: '',
};

export const DEFAULT_SECRETS: Secrets = { gemini: '', groq: '', openrouter: '' };

function blankSecrets(): Secrets {
  return { gemini: '', groq: '', openrouter: '' };
}

/**
 * Phase 1 kept API keys inside the main localStorage blob. loadData() captures them here
 * once so the store can migrate them into secure storage, and persisted state never
 * contains keys again. The stash only lives in memory for the current launch.
 */
let pendingLegacySecrets: Secrets | null = null;

export function takeLegacySecrets(): Secrets | null {
  const value = pendingLegacySecrets;
  pendingLegacySecrets = null;
  return value;
}

function stashLegacySecrets(secrets: Secrets): void {
  if (!pendingLegacySecrets) pendingLegacySecrets = blankSecrets();
  for (const p of PROVIDER_IDS) {
    const value = typeof secrets[p] === 'string' ? secrets[p].trim() : '';
    if (value) pendingLegacySecrets[p] = value;
  }
}

export const DEFAULT_AGENTS: Record<string, boolean> = {
  search: true,
  research: true,
  coding: true,
  writing: true,
  analysis: true,
  docs: false,
  study: true,
  memory: true,
  reminder: true,
  travel: true,
  weather: true,
  music: true,
  images: true,
  phone: true,
  messages: true,
  guard: true,
  camera: false,
  money: true,
};

export const DEFAULT_PERMISSIONS: Record<string, boolean> = {
  mic: false,
  notifications: false,
  calls: false,
  sms: false,
  contacts: false,
  location: false,
  camera: false,
  media: false,
  bluetooth: false,
};

const SEED_CONV_ID = 'conv-seed-1';
const SEED_NOW = 1798400000000;

/** Starter Study deck — upgraded to real persisted cards in Phase 4. */
export function defaultStudyCards(now = SEED_NOW): StudyCard[] {
  return [
    { id: 'card-1', question: 'What does “BYOK” stand for?', answer: 'Bring Your Own Key — you plug in your own AI provider key instead of the app shipping one.', known: false, createdAt: now },
    { id: 'card-2', question: 'React me state update kaise karte hain?', answer: 'useState hook se; functional components me useState [value, setValue] deta hai.', known: false, createdAt: now },
    { id: 'card-3', question: 'Duniya ka sabse bada mahadeep kaunsa hai?', answer: 'Asia — area aur population dono me sabse bada.', known: false, createdAt: now },
    { id: 'card-4', question: 'What is the time complexity of binary search?', answer: 'O(log n) — har step me search space aadha ho jaata hai.', known: false, createdAt: now },
    { id: 'card-5', question: 'Capacitor kya karta hai?', answer: 'Web app ko native Android/iOS shell me chalata hai aur JS se native APIs bridge karta hai.', known: false, createdAt: now },
    { id: 'card-6', question: 'Photosynthesis me kaunsi gas use hoti hai?', answer: 'Carbon dioxide (CO₂) — paani aur sunlight ke saath glucose banta hai.', known: false, createdAt: now },
  ];
}

export function createInitialData(now = Date.now()): AppData {
  return {
    version: STATE_VERSION,
    onboardingDone: false,
    settings: { ...DEFAULT_SETTINGS },
    secrets: { ...DEFAULT_SECRETS },
    flags: { ...DEFAULT_FLAGS },
    values: { ...DEFAULT_VALUES },
    agents: { ...DEFAULT_AGENTS },
    conversations: [
      {
        id: SEED_CONV_ID,
        title: 'Kal ki meeting ka summary',
        createdAt: SEED_NOW - 7200_000,
        updatedAt: SEED_NOW - 7000_000,
        messages: [
          { id: 'm-seed-1', role: 'user', text: 'Kal ki team meeting ka summary yaad rakhna.', ts: SEED_NOW - 7100_000 },
          { id: 'm-seed-2', role: 'vani', text: 'Yaad hai. Teen decisions hue: launch 14 ko, pricing review Friday, aur design sign-off kal shaam tak. Kuch aur note karna hai?', ts: SEED_NOW - 7000_000 },
        ],
      },
    ],
    activeConversationId: SEED_CONV_ID,
    memories: [
      { id: 'mem-1', text: 'Chai me kam cheeni, adrak zyada.', tag: 'preference', createdAt: SEED_NOW - 86400_000 * 4 },
      { id: 'mem-2', text: 'Behen ka birthday 12 March ko hai.', tag: 'date', createdAt: SEED_NOW - 86400_000 * 3 },
      { id: 'mem-3', text: 'Hinglish me baat karna zyada comfortable hai.', tag: 'preference', createdAt: SEED_NOW - 86400_000 * 2 },
    ],
    permissions: { ...DEFAULT_PERMISSIONS },
    secretUnlocked: false,
    decisionLog: [],
    studyCards: defaultStudyCards(),
    installedSkills: defaultInstalledSkills(SEED_NOW),
    installedPlugins: defaultInstalledPlugins(SEED_NOW),
    upgradeProposals: [
      {
        id: 'prop-seed-1',
        title: 'Add native AccessibilityService macro runner',
        summary: 'Convert declarative JSON screen-label flows into opt-in Android Accessibility actions after manual review.',
        category: 'skill',
        status: 'pending',
        createdAt: SEED_NOW,
      },
    ],
    localFiles: [
      {
        id: 'file-seed-1',
        name: 'vani-notes.md',
        content: '# Vani Local Notes\n\nYe note poori tarah offline saved hai. Ise seedha RAG Knowledge Base me index kar sakte ho.',
        updatedAt: SEED_NOW,
      },
    ],
    reportTemplates: defaultReportTemplates(now),
    studyLog: [],
  };
}

export function loadData(): AppData {
  if (typeof localStorage === 'undefined') return createInitialData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialData();
    const parsed = JSON.parse(raw) as Partial<AppData>;
    const data = sanitizeHydrated(parsed);
    if (data.secrets.gemini || data.secrets.groq || data.secrets.openrouter) {
      // Legacy Phase 1 blob: hand keys to the secure store and keep the in-memory state clean.
      stashLegacySecrets(data.secrets);
      return { ...data, secrets: blankSecrets() };
    }
    return data;
  } catch {
    return createInitialData();
  }
}

/**
 * Persist app state WITHOUT API keys. Keys live only in the platform secure store
 * (Android Keystore via VaniSecurePlugin, or the browser fallback for dev/tests).
 */
export function saveData(data: AppData) {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, secrets: blankSecrets() }));
  } catch {
    /* storage full or unavailable — app keeps running in memory */
  }
}

export function sanitizeHydrated(parsed: Partial<AppData>): AppData {
  const base = createInitialData();
  if (!parsed || typeof parsed !== 'object') return base;
  const s: Partial<Settings> & { model?: unknown } = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
  const provider: ProviderId = isProviderId(s.provider) ? s.provider : 'gemini';
  const rawModels: Record<string, unknown> =
    s.models && typeof s.models === 'object' && !Array.isArray(s.models) ? (s.models as Record<string, unknown>) : {};
  const models: Record<ProviderId, string> = {
    gemini: cleanModelId(rawModels.gemini),
    groq: cleanModelId(rawModels.groq),
    openrouter: cleanModelId(rawModels.openrouter),
  };
  // Phase 1 had a single global `settings.model` override — move it to the active provider.
  const legacyModel = cleanModelId(s.model);
  if (legacyModel && !models[provider]) models[provider] = legacyModel;
  const parsedVersion = typeof parsed.version === 'number' && Number.isFinite(parsed.version) ? parsed.version : 1;
  const settings: Settings = {
    ...base.settings,
    ...s,
    theme: isThemeId(s.theme) ? s.theme : DEFAULT_THEME,
    orbStyle: isOrbStyleId(s.orbStyle) ? s.orbStyle : 'nebula',
    mood: MOODS.some((m) => m.id === s.mood) ? (s.mood as MoodId) : 'chill',
    font: s.font === 'mono' || s.font === 'system' || s.font === 'grotesk' ? s.font : 'grotesk',
    scale: clampNum(s.scale, 0.86, 1.25, 1),
    radius: clampNum(s.radius, 8, 28, 20),
    ttsRate: clampNum(s.ttsRate, 0.6, 1.6, 1),
    pitch: clampNum(s.pitch, 0.6, 1.5, 1),
    temperature: clampNum(s.temperature, 0, 1.5, 0.7),
    provider,
    models,
  };
  delete (settings as unknown as Record<string, unknown>).model;
  // Phase 3 made the wake word opt-in (foreground mic loop). Existing installs that never
  // chose it explicitly start with wake listening off; the user can switch it on in Voice Engine.
  if (parsedVersion < 3) settings.wakeEnabled = false;
  const rawSecrets: Record<string, unknown> =
    parsed.secrets && typeof parsed.secrets === 'object' ? (parsed.secrets as Record<string, unknown>) : {};
  const secrets: Secrets = {
    gemini: typeof rawSecrets.gemini === 'string' ? rawSecrets.gemini.trim() : '',
    groq: typeof rawSecrets.groq === 'string' ? rawSecrets.groq.trim() : '',
    openrouter: typeof rawSecrets.openrouter === 'string' ? rawSecrets.openrouter.trim() : '',
  };
  const flags = { ...base.flags, ...(parsed.flags && typeof parsed.flags === 'object' ? parsed.flags : {}) };
  const rawValues: Record<string, unknown> =
    parsed.values && typeof parsed.values === 'object' ? (parsed.values as Record<string, unknown>) : {};
  const values: Record<string, string | number> = { ...base.values };
  for (const [key, value] of Object.entries(rawValues)) {
    if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) values[key] = value;
  }
  values['voice.lang'] = cleanVoiceLangPref(values['voice.lang']);
  values['voice.ttsVoice'] = typeof values['voice.ttsVoice'] === 'string' ? values['voice.ttsVoice'].trim() : '';
  values['beh.voiceIdle'] = clampNum(toNumber(values['beh.voiceIdle']), 4, 40, 12);
  values['vibes.current'] = isVibeId(values['vibes.current']) ? values['vibes.current'] : 'chill';
  values[STYLE_PRESET_KEY] = cleanStylePreset(values[STYLE_PRESET_KEY]);
  // One-time upgrade migration: older v3.4.0 installs persisted `friendly` before Girlfriend Mode
  // became the default. Migrate once to `romantic` (user can still switch back to Friendly anytime).
  if (!flags['secret.gfMigratedV36']) {
    flags['secret.gfMigratedV36'] = true;
    if (values['secret.gfMode'] !== 'intense') {
      values['secret.gfMode'] = 'romantic';
      values['secret.gfModePending'] = 'romantic';
    }
    if (settings.pitch === 1) settings.pitch = 1.14;
    if (settings.ttsRate === 1) settings.ttsRate = 0.96;
  }
  values[PERSONALITY_MODE_KEY] = cleanPersonalityMode(rawValues[PERSONALITY_MODE_KEY], values['secret.gfMode']);
  values[PERSONALITY_NICKNAME_KEY] = cleanNickname(rawValues[PERSONALITY_NICKNAME_KEY]);
  // App Lock: only a well-formed salt + 64-hex digest count as a real credential. The legacy
  // plaintext `applock.pin` value from the demo build is dropped, and arm state without any valid
  // PIN or 3×3 pattern is disarmed. PIN and pattern hashes live under separate keys.
  const rawSalt = values['applock.pinSalt'];
  values['applock.pinSalt'] = typeof rawSalt === 'string' && /^[0-9a-f]{8,64}$/i.test(rawSalt) ? rawSalt.toLowerCase() : '';
  const rawHash = values['applock.pinHash'];
  values['applock.pinHash'] = typeof rawHash === 'string' && /^[0-9a-f]{64}$/i.test(rawHash) ? rawHash.toLowerCase() : '';
  const rawPinLength = toNumber(values['applock.pinLength']);
  values['applock.pinLength'] = Number.isInteger(rawPinLength) && rawPinLength >= 4 && rawPinLength <= 6 ? rawPinLength : 0;
  const rawPatternSalt = values['applock.patternSalt'];
  values['applock.patternSalt'] = typeof rawPatternSalt === 'string' && /^[0-9a-f]{8,64}$/i.test(rawPatternSalt) ? rawPatternSalt.toLowerCase() : '';
  const rawPatternHash = values['applock.patternHash'];
  values['applock.patternHash'] = typeof rawPatternHash === 'string' && /^[0-9a-f]{64}$/i.test(rawPatternHash) ? rawPatternHash.toLowerCase() : '';
  const rawFailedAttempts = toNumber(values['applock.failedAttempts']);
  values['applock.failedAttempts'] = Number.isFinite(rawFailedAttempts) && rawFailedAttempts > 0 ? Math.min(5, Math.floor(rawFailedAttempts)) : 0;
  const rawLockUntil = toNumber(values['applock.lockUntil']);
  values['applock.lockUntil'] = Number.isFinite(rawLockUntil) && rawLockUntil > 0 ? rawLockUntil : 0;
  delete values['applock.pin'];
  delete values['applock.pattern'];
  const hasValidPin = Boolean(values['applock.pinSalt'] && values['applock.pinHash']);
  if (!hasValidPin) {
    values['applock.pinSalt'] = '';
    values['applock.pinHash'] = '';
    values['applock.pinLength'] = 0;
  }
  const hasValidPattern = Boolean(values['applock.patternSalt'] && values['applock.patternHash']);
  if (!hasValidPattern) {
    values['applock.patternSalt'] = '';
    values['applock.patternHash'] = '';
  }
  if (!hasValidPin && !hasValidPattern) {
    values['applock.failedAttempts'] = 0;
    values['applock.lockUntil'] = 0;
    flags['safety.appLock'] = false;
  }
  // Study Mode: active countdown session (JSON) and numeric preferences.
  values[STUDY_SESSION_KEY] = parseStudySessionValue(values[STUDY_SESSION_KEY])
    ? String(values[STUDY_SESSION_KEY])
    : '';
  values['study.sessionMin'] = Math.round(clampNum(toNumber(values['study.sessionMin']), 1, 180, 25));
  values['study.breakMin'] = Math.round(clampNum(toNumber(values['study.breakMin']), 1, 60, 5));
  const agents = { ...base.agents, ...(parsed.agents && typeof parsed.agents === 'object' ? parsed.agents : {}) };
  const permissions = { ...base.permissions, ...(parsed.permissions && typeof parsed.permissions === 'object' ? parsed.permissions : {}) };
  // An explicit empty array is a real state (the user cleared every chat), so only
  // fall back to the seed conversation when the field is missing or malformed.
  const rawConversations = Array.isArray(parsed.conversations)
    ? parsed.conversations.filter(
        (c) => c && typeof c.id === 'string' && typeof c.title === 'string' && Array.isArray(c.messages),
      )
    : base.conversations;
  // A reply that was still streaming when the app closed can never resume; settle it on load.
  const conversations: Conversation[] = rawConversations.map((c) => ({
    ...c,
    messages: c.messages
      .filter((m) => m && typeof m.id === 'string' && (m.role === 'user' || m.role === 'vani') && typeof m.text === 'string')
      .map((m) => {
        if (!m.pending) return m;
        if (m.text) return { ...m, pending: false, stopped: true };
        return {
          ...m,
          pending: false,
          errorCode: 'interrupted',
          error: 'App band hone se pehle reply adhura reh gaya tha. Dobara koshish karo.',
        };
      }),
  }));
  const activeConversationId = conversations.some((c) => c.id === parsed.activeConversationId)
    ? (parsed.activeConversationId as string)
    : conversations[0]?.id ?? null;
  const memories = Array.isArray(parsed.memories) ? parsed.memories : base.memories;
  const rawLog = Array.isArray(parsed.decisionLog) ? parsed.decisionLog : [];
  const decisionLog: DecisionEntry[] = rawLog
    .filter((e): e is DecisionEntry => Boolean(e) && typeof e === 'object')
    .map((e) => ({
      id: typeof e.id === 'string' && e.id ? e.id : makeId('log'),
      ts: typeof e.ts === 'number' && Number.isFinite(e.ts) ? e.ts : Date.now(),
      kind: (e.kind === 'action' || e.kind === 'blocked' || e.kind === 'info' ? e.kind : 'info') as DecisionKind,
      title: typeof e.title === 'string' ? e.title.slice(0, 120) : 'Decision',
      why: typeof e.why === 'string' ? e.why.slice(0, 400) : '',
      ...(typeof e.tool === 'string' && e.tool ? { tool: e.tool.slice(0, 40) } : {}),
    }))
    .slice(0, 100);
  const rawCards = Array.isArray(parsed.studyCards) ? parsed.studyCards : null;
  const studyCards: StudyCard[] = rawCards
    ? rawCards
        .filter((c): c is StudyCard => Boolean(c) && typeof c === 'object' && typeof c.id === 'string')
        .filter((c) => typeof c.question === 'string' && typeof c.answer === 'string' && c.question.trim() !== '' && c.answer.trim() !== '')
        .map((c) => ({
          id: c.id,
          question: c.question.slice(0, 200),
          answer: c.answer.slice(0, 400),
          known: Boolean(c.known),
          createdAt: typeof c.createdAt === 'number' && Number.isFinite(c.createdAt) ? c.createdAt : Date.now(),
        }))
        .slice(0, 100)
    : base.studyCards;
  const installedSkills: Record<string, InstalledSkillState> =
    parsed.installedSkills && typeof parsed.installedSkills === 'object' && !Array.isArray(parsed.installedSkills)
      ? Object.fromEntries(
          Object.entries(parsed.installedSkills).filter(
            ([k, v]) =>
              Boolean(k) &&
              v &&
              typeof v === 'object' &&
              typeof v.version === 'string' &&
              typeof v.sha256 === 'string',
          ),
        )
      : base.installedSkills;
  const installedPlugins: Record<string, InstalledPluginState> =
    parsed.installedPlugins && typeof parsed.installedPlugins === 'object' && !Array.isArray(parsed.installedPlugins)
      ? Object.fromEntries(
          Object.entries(parsed.installedPlugins).filter(
            ([k, v]) => Boolean(k) && v && typeof v === 'object' && typeof v.version === 'string',
          ),
        )
      : base.installedPlugins;
  const rawProposals = Array.isArray(parsed.upgradeProposals) ? parsed.upgradeProposals : null;
  const upgradeProposals: UpgradeProposal[] = rawProposals
    ? rawProposals
        .filter((p): p is UpgradeProposal => Boolean(p) && typeof p === 'object' && typeof p.id === 'string' && typeof p.title === 'string')
        .map((p) => ({
          id: p.id,
          title: p.title.slice(0, 120),
          summary: typeof p.summary === 'string' ? p.summary.slice(0, 400) : '',
          category: (['skill', 'plugin', 'rag', 'ui', 'security'].includes(p.category) ? p.category : 'skill') as UpgradeProposal['category'],
          status: (['pending', 'approved', 'rejected'].includes(p.status) ? p.status : 'pending') as UpgradeProposal['status'],
          createdAt: typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
        }))
        .slice(0, 60)
    : base.upgradeProposals;
  const rawFiles = Array.isArray(parsed.localFiles) ? parsed.localFiles : null;
  const localFiles: LocalFileNote[] = rawFiles
    ? rawFiles
        .filter((f): f is LocalFileNote => Boolean(f) && typeof f === 'object' && typeof f.id === 'string' && typeof f.name === 'string')
        .map((f) => ({
          id: f.id,
          name: f.name.slice(0, 100),
          content: typeof f.content === 'string' ? f.content.slice(0, 40_000) : '',
          updatedAt: typeof f.updatedAt === 'number' && Number.isFinite(f.updatedAt) ? f.updatedAt : Date.now(),
        }))
        .slice(0, 100)
    : base.localFiles;
  const reportTemplates = sanitiseReportTemplates(parsed.reportTemplates, base.reportTemplates);
  const studyLog = sanitiseStudyLog(parsed.studyLog) ?? base.studyLog;
  return {
    ...base,
    ...parsed,
    version: STATE_VERSION,
    settings,
    secrets,
    flags,
    values,
    agents,
    permissions,
    conversations,
    activeConversationId,
    memories,
    decisionLog,
    studyCards,
    installedSkills,
    installedPlugins,
    upgradeProposals,
    localFiles,
    reportTemplates,
    studyLog,
    onboardingDone: Boolean(parsed.onboardingDone),
    secretUnlocked: Boolean(parsed.secretUnlocked),
  };
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || Number.isNaN(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function toNumber(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v);
  return NaN;
}

export function reducer(state: AppData, action: AppAction): AppData {
  switch (action.type) {
    case 'SET_SETTING':
      return { ...state, settings: { ...state.settings, [action.key]: action.value } };
    case 'SET_SECRET':
      return { ...state, secrets: { ...state.secrets, [action.provider]: action.value } };
    case 'HYDRATE_SECRETS':
      return {
        ...state,
        secrets: {
          gemini: action.secrets.gemini ?? '',
          groq: action.secrets.groq ?? '',
          openrouter: action.secrets.openrouter ?? '',
        },
      };
    case 'SET_FLAG':
      return { ...state, flags: { ...state.flags, [action.id]: action.value } };
    case 'SET_VALUE':
      return { ...state, values: { ...state.values, [action.id]: action.value } };
    case 'SET_PERMISSION':
      return { ...state, permissions: { ...state.permissions, [action.id]: action.value } };
    case 'SET_AGENT':
      return { ...state, agents: { ...state.agents, [action.id]: action.value } };
    case 'COMPLETE_ONBOARDING':
      return {
        ...state,
        onboardingDone: true,
        settings: {
          ...state.settings,
          userName: action.userName?.trim() || state.settings.userName || 'Dost',
          theme: state.settings.theme || DEFAULT_THEME,
        },
      };
    case 'NEW_CONVERSATION': {
      const conv: Conversation = { id: action.id, title: 'Nayi baat', messages: [], createdAt: action.now, updatedAt: action.now };
      return { ...state, conversations: [conv, ...state.conversations], activeConversationId: conv.id };
    }
    case 'SELECT_CONVERSATION':
      return { ...state, activeConversationId: action.id };
    case 'ADD_MESSAGE': {
      const conversations = state.conversations.map((c) => {
        if (c.id !== action.conversationId) return c;
        const title = action.title ?? (c.messages.length === 0 && action.message.role === 'user' ? action.message.text.slice(0, 42) : c.title);
        return { ...c, title, messages: [...c.messages, action.message], updatedAt: action.message.ts };
      });
      return { ...state, conversations };
    }
    case 'BEGIN_REPLY': {
      const reply: ChatMessage = { ...action.message, pending: action.message.pending ?? true };
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.conversationId
            ? { ...c, messages: [...c.messages, reply], updatedAt: reply.ts }
            : c,
        ),
      };
    }
    case 'APPEND_REPLY':
      return {
        ...state,
        conversations: state.conversations.map((c) => {
          if (c.id !== action.conversationId) return c;
          let changed = false;
          const messages = c.messages.map((m) => {
            if (m.id !== action.messageId) return m;
            changed = true;
            return { ...m, text: m.text + action.delta, pending: true };
          });
          return changed ? { ...c, messages } : c;
        }),
      };
    case 'SET_REPLY_TOOLS':
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.conversationId
            ? {
                ...c,
                messages: c.messages.map((m) => (m.id === action.messageId ? { ...m, tools: action.tools } : m)),
              }
            : c,
        ),
      };
    case 'END_REPLY':
      return {
        ...state,
        conversations: state.conversations.map((c) =>
          c.id === action.conversationId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === action.messageId ? { ...m, ...action.patch, pending: false } : m,
                ),
              }
            : c,
        ),
      };
    case 'TRUNCATE_AFTER_LAST_USER':
      return {
        ...state,
        conversations: state.conversations.map((c) => {
          if (c.id !== action.conversationId) return c;
          let lastUser = -1;
          for (let i = c.messages.length - 1; i >= 0; i -= 1) {
            if (c.messages[i].role === 'user') {
              lastUser = i;
              break;
            }
          }
          return { ...c, messages: lastUser >= 0 ? c.messages.slice(0, lastUser + 1) : [] };
        }),
      };
    case 'CLEAR_CONVERSATION':
      return {
        ...state,
        conversations: state.conversations.map((c) => (c.id === action.id ? { ...c, messages: [], title: 'Nayi baat' } : c)),
      };
    case 'DELETE_CONVERSATION': {
      const conversations = state.conversations.filter((c) => c.id !== action.id);
      const active = state.activeConversationId === action.id ? conversations[0]?.id ?? null : state.activeConversationId;
      return { ...state, conversations, activeConversationId: active };
    }
    case 'CLEAR_ALL_CHATS':
      return { ...state, conversations: [], activeConversationId: null };
    case 'ADD_MEMORY':
      return { ...state, memories: [action.note, ...state.memories] };
    case 'UPDATE_MEMORY': {
      const clean = action.text.trim().slice(0, 140);
      if (!clean) return state;
      return {
        ...state,
        memories: state.memories.map((m) => (m.id === action.id ? { ...m, text: clean, tag: action.tag || m.tag } : m)),
      };
    }
    case 'DELETE_MEMORY':
      return { ...state, memories: state.memories.filter((m) => m.id !== action.id) };
    case 'CLEAR_MEMORY':
      return { ...state, memories: [] };
    case 'LOG_DECISION':
      return { ...state, decisionLog: [action.entry, ...state.decisionLog].slice(0, 100) };
    case 'CLEAR_DECISIONS':
      return { ...state, decisionLog: [] };
    case 'ADD_STUDY_CARD':
      return { ...state, studyCards: [action.card, ...state.studyCards].slice(0, 100) };
    case 'DELETE_STUDY_CARD':
      return { ...state, studyCards: state.studyCards.filter((c) => c.id !== action.id) };
    case 'SET_STUDY_KNOWN':
      return {
        ...state,
        studyCards: state.studyCards.map((c) => (c.id === action.id ? { ...c, known: action.known } : c)),
      };
    case 'UNLOCK_SECRET':
      return { ...state, secretUnlocked: true };
    case 'LOCK_SECRET':
      return { ...state, secretUnlocked: false };
    case 'INSTALL_SKILL':
      return { ...state, installedSkills: { ...state.installedSkills, [action.name]: action.state } };
    case 'TOGGLE_SKILL': {
      const existing = state.installedSkills[action.name];
      if (!existing) return state;
      return {
        ...state,
        installedSkills: { ...state.installedSkills, [action.name]: { ...existing, enabled: action.enabled } },
      };
    }
    case 'REMOVE_SKILL': {
      const next = { ...state.installedSkills };
      delete next[action.name];
      return { ...state, installedSkills: next };
    }
    case 'INSTALL_PLUGIN':
      return { ...state, installedPlugins: { ...state.installedPlugins, [action.id]: action.state } };
    case 'TOGGLE_PLUGIN': {
      const existing = state.installedPlugins[action.id];
      if (!existing) return state;
      return {
        ...state,
        installedPlugins: { ...state.installedPlugins, [action.id]: { ...existing, enabled: action.enabled } },
      };
    }
    case 'REMOVE_PLUGIN': {
      const next = { ...state.installedPlugins };
      delete next[action.id];
      return { ...state, installedPlugins: next };
    }
    case 'ADD_PROPOSAL':
      return { ...state, upgradeProposals: [action.proposal, ...state.upgradeProposals].slice(0, 60) };
    case 'SET_PROPOSAL_STATUS':
      return {
        ...state,
        upgradeProposals: state.upgradeProposals.map((p) => (p.id === action.id ? { ...p, status: action.status } : p)),
      };
    case 'DELETE_PROPOSAL':
      return { ...state, upgradeProposals: state.upgradeProposals.filter((p) => p.id !== action.id) };
    case 'SAVE_LOCAL_FILE': {
      const exists = state.localFiles.some((f) => f.id === action.file.id);
      const localFiles = exists
        ? state.localFiles.map((f) => (f.id === action.file.id ? action.file : f))
        : [action.file, ...state.localFiles].slice(0, 100);
      return { ...state, localFiles };
    }
    case 'DELETE_LOCAL_FILE':
      return { ...state, localFiles: state.localFiles.filter((f) => f.id !== action.id) };
    case 'RESET_ALL':
      return createInitialData();
    case 'SAVE_REPORT_TEMPLATE': {
      const clean = sanitiseReportTemplates([action.template], [])[0];
      if (!clean) return state;
      const exists = state.reportTemplates.some((t) => t.id === clean.id);
      const next = exists
        ? state.reportTemplates.map((t) => (t.id === clean.id ? clean : t))
        : [clean, ...state.reportTemplates];
      return { ...state, reportTemplates: next.slice(0, MAX_REPORT_TEMPLATES) };
    }
    case 'DELETE_REPORT_TEMPLATE':
      return { ...state, reportTemplates: state.reportTemplates.filter((t) => t.id !== action.id) };
    case 'RESET_REPORT_TEMPLATES':
      return { ...state, reportTemplates: defaultReportTemplates() };
    case 'ADD_STUDY_LOG':
      return { ...state, studyLog: [action.entry, ...state.studyLog].slice(0, 100) };
    case 'CLEAR_STUDY_LOG':
      return { ...state, studyLog: [] };
    case 'HYDRATE':
      return sanitizeHydrated(action.data);
    default:
      return state;
  }
}

/**
 * Legacy Phase 1 offline placeholder. The Chat screen no longer calls this — replies come
 * from the user's BYOK provider via src/lib/ai — but the helper stays exported for tests.
 */
export function dummyReply(input: string): string {
  const t = input.toLowerCase();
  if (/chai|coffee|khana|food|recipe/.test(t)) return 'Note kar liya. Chai ka mood hai to adrak-elaichi wali bana lo — 3 minute, aur din set.';
  if (/meeting|kaam|work|deadline|task/.test(t)) return 'Theek hai, main ise kaam ki list me daal deti hoon. Pehla step batao, main todti hoon.';
  if (/gaana|song|music|bajao/.test(t)) return 'Aaj ke mood ke hisaab se ek soft lo-fi track suit karega. Demo phase me music player jald aa raha hai.';
  if (/weather|mausam|baarish/.test(t)) return 'Mausam wala agent abhi demo mode me hai. Real forecast Phase 2 me live aayega.';
  if (/yaad|remind|alarm|dil/.test(t)) return 'Yaad rakh liya. Time batao to reminder bhi laga deti hoon.';
  if (/hello|hi|hey|namaste/.test(t)) return 'Hey! Main yahin hoon. Bolo, kya karna hai?';
  if (/\?$/.test(t.trim())) return 'Achha sawaal. Filhaal main dummy mode me hoon — Settings me apni Gemini, Groq ya OpenRouter key daal do, phir asli jawab milega.';
  return 'Samajh gayi. Abhi UI-first demo chal raha hai; asli AI jawab ke liye Settings → Brain me apni API key jodo.';
}

export function makeId(prefix: string, now = Date.now()): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${now.toString(36)}-${rnd}`;
}

export const PROVIDERS: { id: ProviderId; name: string; blurb: string; keyHint: string; placeholder: string; docs: string }[] = [
  { id: 'gemini', name: 'Google Gemini', blurb: 'Free tier available, strong Hinglish and vision', keyHint: 'AI Studio key (starts with “AIza” or “AQ.”)', placeholder: 'AIza…', docs: 'https://aistudio.google.com/apikey' },
  { id: 'groq', name: 'Groq', blurb: 'Blazing fast open models, free tier available', keyHint: 'Groq Cloud API key (starts with “gsk_”)', placeholder: 'gsk_…', docs: 'https://console.groq.com/keys' },
  { id: 'openrouter', name: 'OpenRouter', blurb: 'One key, hundreds of models, free models included', keyHint: 'OpenRouter key (starts with “sk-or-”)', placeholder: 'sk-or-…', docs: 'https://openrouter.ai/keys' },
];

export function keyLooksValid(provider: ProviderId, key: string): boolean {
  const k = key.trim();
  if (k.length < 12) return false;
  if (provider === 'gemini') return k.startsWith('AIza') || k.startsWith('AQ.');
  if (provider === 'groq') return k.startsWith('gsk_');
  if (provider === 'openrouter') return k.startsWith('sk-or-');
  return false;
}

export function maskKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  if (k.length <= 10) return '•'.repeat(k.length);
  return `${k.slice(0, 4)}${'•'.repeat(Math.min(14, k.length - 8))}${k.slice(-4)}`;
}
