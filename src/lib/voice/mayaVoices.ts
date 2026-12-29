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

export type MayaVoicePreset = {
  id: string;
  group: MayaPersonaGroup;
  voiceName: string;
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

const MAYA_NAMES = [
  'Aoede', 'Autonoe', 'Callirrhoe', 'Despina', 'Erinome', 'Gacrux', 'Kore',
  'Laomedeia', 'Leda', 'Pulcherrima', 'Sulafat', 'Vindemiatrix', 'Zephyr',
] as const;

const VENOM_NAMES = [
  'Achernar', 'Achird', 'Algenib', 'Algieba', 'Alnilam', 'Charon', 'Enceladus',
  'Fenrir', 'Iapetus', 'Orus', 'Puck', 'Rasalgethi', 'Sadachbia', 'Sadaltager',
  'Schedar', 'Umbriel', 'Zubenelgenubi',
] as const;

const GROUP_PROSODY: Record<MayaPersonaGroup, { pitch: number; rate: number }> = {
  maya: { pitch: 1.08, rate: 1.02 },
  friday: { pitch: 1.0, rate: 1.05 },
  venom: { pitch: 0.82, rate: 0.96 },
};

function buildGroup(group: MayaPersonaGroup, names: readonly string[]): MayaVoicePreset[] {
  const base = GROUP_PROSODY[group];
  return names.map((voiceName, idx) => {
    const file = `${group}_${voiceName}.ogg`;
    const tilt = ((idx % 5) - 2) * 0.025;
    return {
      id: `${group}_${voiceName}`,
      group,
      voiceName,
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

export const DEFAULT_MAYA_VOICE_ID = 'maya_Aoede';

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
