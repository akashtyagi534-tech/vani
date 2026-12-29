/**
 * Maya v5.2.83 Extracted Voice Preview & Guidance Pack (user-supplied package).
 *
 * Contains 43 voice preview samples (Maya 13, Friday 13, Venom 17) and 39
 * HI/EN/BN voice guidance clips extracted into `public/maya-voices/` (~2.3 MB).
 *
 * HONEST NOTE: These `.ogg` files are short ~5s voice preview / enrollment
 * guidance clips (NOT full free-form offline neural TTS weights). Selecting a
 * preset plays its real `.ogg` preview and configures Vani's matching TTS
 * pitch/rate profile and Gemini voice name preference.
 */

export type MayaPersonaGroup = 'maya' | 'friday' | 'venom';
export type VoiceCharacterTab = MayaPersonaGroup | 'jarvis' | 'asur' | 'kaal';

export type VoiceEngineTabId = 'normal' | 'agentic';
export type VoiceNormalProfileId = 'swift' | 'soul' | 'mind';

export const VOICE_ENGINE_TAB_KEY = 'voice.engineTab';
export const VOICE_NORMAL_PROFILE_KEY = 'voice.normalProfile';

export type VoiceNormalProfileMeta = {
  id: VoiceNormalProfileId;
  title: string;
  subtitle: string;
  badge?: string;
  geminiModel: string;
  pitchBoost: number;
  rateScale: number;
  toneHint: string;
};

export const VOICE_NORMAL_PROFILES: readonly VoiceNormalProfileMeta[] = [
  {
    id: 'swift',
    title: 'Vani Swift',
    subtitle: 'Sabse tez',
    geminiModel: 'gemini-2.5-flash',
    pitchBoost: 0,
    rateScale: 1.0,
    toneHint: 'Crisp, fast, natural spoken replies.',
  },
  {
    id: 'soul',
    title: 'Vani Soul',
    subtitle: 'Asli emotions',
    badge: 'Thoda dheema',
    geminiModel: 'gemini-2.5-flash',
    pitchBoost: 0.04,
    rateScale: 0.94,
    toneHint: 'Expressive, warm, emotionally present companion tone with gentle natural pauses.',
  },
  {
    id: 'mind',
    title: 'Vani Mind',
    subtitle: 'Tez dimaag',
    geminiModel: 'gemini-2.5-pro',
    pitchBoost: -0.02,
    rateScale: 0.98,
    toneHint: 'Thoughtful, structured, sharp reasoning while staying concise for speech.',
  },
] as const;

export function getVoiceNormalProfile(raw: unknown): VoiceNormalProfileMeta {
  return VOICE_NORMAL_PROFILES.find((p) => p.id === raw) ?? VOICE_NORMAL_PROFILES[0];
}

export type ExtraVoiceProfile = {
  id: string;
  group: 'jarvis' | 'asur' | 'kaal';
  voiceName: string;
  styleLabel: string;
  pitch: number;
  rate: number;
};

/** Clean-room TTS prosody presets for non-Maya characters (zero bundled OGG files claimed). */
export const EXTRA_PERSONA_PROFILES: readonly ExtraVoiceProfile[] = [
  { id: 'jarvis_classic', group: 'jarvis', voiceName: 'Classic', styleLabel: 'Santulit & Tez', pitch: 0.94, rate: 1.04 },
  { id: 'jarvis_calm', group: 'jarvis', voiceName: 'Calm', styleLabel: 'Shaant & Saaf', pitch: 0.9, rate: 0.97 },
  { id: 'asur_deep', group: 'asur', voiceName: 'Deep', styleLabel: 'Gehri & Bhaari', pitch: 0.72, rate: 0.9 },
  { id: 'asur_fierce', group: 'asur', voiceName: 'Fierce', styleLabel: 'Tez & Damdaar', pitch: 0.78, rate: 1.02 },
  { id: 'kaal_shadow', group: 'kaal', voiceName: 'Shadow', styleLabel: 'Gambheer', pitch: 0.68, rate: 0.88 },
  { id: 'kaal_echo', group: 'kaal', voiceName: 'Echo', styleLabel: 'Thahri hui', pitch: 0.74, rate: 0.92 },
] as const;

export const VOICE_CHARACTER_TABS: readonly { id: VoiceCharacterTab; label: string; hasSamples: boolean }[] = [
  { id: 'maya', label: 'Maya', hasSamples: true },
  { id: 'friday', label: 'Friday', hasSamples: true },
  { id: 'venom', label: 'Venom', hasSamples: true },
  { id: 'jarvis', label: 'Jarvis', hasSamples: false },
  { id: 'asur', label: 'Asur', hasSamples: false },
  { id: 'kaal', label: 'Kaal', hasSamples: false },
] as const;

export type MayaVoicePreset = {
  id: string;
  group: MayaPersonaGroup;
  voiceName: string;
  /** Friendly Hinglish display name (matches Voice Engine picker). */
  styleLabel: string;
  label: string;
  file: string;
  url: string;
  /** Matching TTS prosody tuning applied when speaking via Android/Piper TTS. */
  pitch: number;
  rate: number;
};

export type VoiceGuideLang = 'hi' | 'en' | 'bn';

export const VOICE_GUIDE_CLIPS = [
  'commands',
  'fail_loud',
  'fail_mic',
  'fail_mismatch',
  'fail_short',
  'fast',
  'loud',
  'near',
  'near_again',
  'paused',
  'saved',
  'slow',
  'soft',
] as const;

export type VoiceGuideClipId = (typeof VOICE_GUIDE_CLIPS)[number];

export const MAYA_VOICE_STORAGE_KEY = 'vani.voice.mayaPreset.v1';

const MAYA_STYLE_LABELS: Record<string, string> = {
  Aoede: 'Halki-phulki',
  Kore: 'Damdaar',
  Leda: 'Jawaan',
  Zephyr: 'Chamakdaar',
  Laomedeia: 'Josheeli',
  Despina: 'Mulaayam',
  Erinome: 'Saaf',
  Callirrhoe: 'Befikar',
  Autonoe: 'Roshan',
  Gacrux: 'Mature',
  Pulcherrima: 'Bebaak',
  Sulafat: 'Garmjoshi bhari',
  Vindemiatrix: 'Komal',
};

const VENOM_STYLE_LABELS: Record<string, string> = {
  Achernar: 'Saaf & Gehri',
  Achird: 'Dostana',
  Algenib: 'Rakhwali',
  Algieba: 'Bhaari',
  Alnilam: 'Sakt',
  Charon: 'Gambheer',
  Enceladus: 'Saans bhari',
  Fenrir: 'Jazbaati',
  Iapetus: 'Saaf',
  Orus: 'Sthir',
  Puck: 'Chanchal',
  Rasalgethi: 'Samajhdar',
  Sadachbia: 'Chust',
  Sadaltager: 'Gyani',
  Schedar: 'Santulit',
  Umbriel: 'Shaant',
  Zubenelgenubi: 'Bindaas',
};

const MAYA_NAMES = [
  'Aoede', 'Kore', 'Leda', 'Zephyr', 'Laomedeia', 'Despina', 'Erinome',
  'Callirrhoe', 'Autonoe', 'Gacrux', 'Pulcherrima', 'Sulafat', 'Vindemiatrix',
] as const;

const VENOM_NAMES = [
  'Achernar', 'Achird', 'Algenib', 'Algieba', 'Alnilam', 'Charon', 'Enceladus',
  'Fenrir', 'Iapetus', 'Orus', 'Puck', 'Rasalgethi', 'Sadachbia', 'Sadaltager',
  'Schedar', 'Umbriel', 'Zubenelgenubi',
] as const;

const GROUP_PROSODY: Record<MayaPersonaGroup, { pitch: number; rate: number }> = {
  maya: { pitch: 1.14, rate: 0.96 },
  friday: { pitch: 1.06, rate: 1.0 },
  venom: { pitch: 0.82, rate: 0.96 },
};

function buildGroup(group: MayaPersonaGroup, names: readonly string[]): MayaVoicePreset[] {
  const base = GROUP_PROSODY[group];
  const labels = group === 'venom' ? VENOM_STYLE_LABELS : MAYA_STYLE_LABELS;
  return names.map((voiceName, idx) => {
    const file = `${group}_${voiceName}.ogg`;
    const tilt = ((idx % 5) - 2) * 0.025;
    return {
      id: `${group}_${voiceName}`,
      group,
      voiceName,
      styleLabel: labels[voiceName] ?? voiceName,
      label: `${group[0].toUpperCase()}${group.slice(1)} · ${voiceName}`,
      file,
      url: `./maya-voices/voices/${file}`,
      pitch: Math.round((base.pitch + tilt) * 100) / 100,
      rate: base.rate,
    };
  });
}

export const MAYA_VOICE_PRESETS: MayaVoicePreset[] = [
  ...buildGroup('maya', MAYA_NAMES),
  ...buildGroup('friday', MAYA_NAMES),
  ...buildGroup('venom', VENOM_NAMES),
];

export const DEFAULT_MAYA_VOICE_ID = 'maya_Despina';

export function getMayaVoiceById(id: string | null | undefined): MayaVoicePreset {
  return MAYA_VOICE_PRESETS.find((v) => v.id === id) ?? MAYA_VOICE_PRESETS[0];
}

export function getVoiceGuideUrl(lang: VoiceGuideLang, clip: VoiceGuideClipId): string {
  return `./maya-voices/guide/${lang}/${clip}.ogg`;
}

export function loadSelectedMayaVoiceId(storage: Storage | undefined = globalThis.localStorage): string {
  if (!storage) return DEFAULT_MAYA_VOICE_ID;
  try {
    const raw = storage.getItem(MAYA_VOICE_STORAGE_KEY);
    if (raw && MAYA_VOICE_PRESETS.some((v) => v.id === raw)) return raw;
  } catch {
    /* ignore */
  }
  return DEFAULT_MAYA_VOICE_ID;
}

export function saveSelectedMayaVoiceId(
  id: string,
  storage: Storage | undefined = globalThis.localStorage,
): MayaVoicePreset {
  const preset = getMayaVoiceById(id);
  if (storage) {
    try {
      storage.setItem(MAYA_VOICE_STORAGE_KEY, preset.id);
    } catch {
      /* ignore */
    }
  }
  return preset;
}

let activePreviewAudio: HTMLAudioElement | null = null;

export function stopMayaAudioPreview(): void {
  if (!activePreviewAudio) return;
  try {
    activePreviewAudio.pause();
    activePreviewAudio.currentTime = 0;
  } catch {
    /* ignore */
  }
  activePreviewAudio = null;
}

export async function playMayaAudioUrl(url: string): Promise<boolean> {
  stopMayaAudioPreview();
  if (typeof Audio === 'undefined') return false;
  try {
    const audio = new Audio(url);
    activePreviewAudio = audio;
    audio.onended = () => {
      if (activePreviewAudio === audio) activePreviewAudio = null;
    };
    await audio.play();
    return true;
  } catch {
    activePreviewAudio = null;
    return false;
  }
}
