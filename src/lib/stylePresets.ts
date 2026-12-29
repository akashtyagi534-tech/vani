import type { ThemeId } from './themes';
import type { OrbStyleId } from './orbs';
import type { MoodId } from './moods';
import type { FontChoice } from './themes';
import { cleanVoiceLangPref } from './voice/language';

/**
 * Clean-room companion presets: one tap sets Vani's voice character (system TTS rate, pitch and
 * language preference), visual look (theme, orb style/tint, font, mood), avatar mode and reply
 * tone. Everything here uses Vani's own procedural orb/avatar and the device's installed TTS
 * voices — no third-party voice files, avatar assets or brand assets are bundled or copied.
 */

export type StylePresetId = 'classic' | 'warm' | 'mentor' | 'pro' | 'drama';

export type StylePreset = {
  id: StylePresetId;
  name: string;
  blurb: string;
  /** Short reply-tone instruction appended to the chat system prompt (empty = default voice). */
  toneHint: string;
  theme: ThemeId;
  orbStyle: OrbStyleId;
  orbTint: string | null;
  font: FontChoice;
  mood: MoodId;
  ttsRate: number;
  pitch: number;
  voiceLang: string;
  autoSpeak: boolean;
  avatar3d: boolean;
};

export const STYLE_PRESET_KEY = 'style.preset';
export const DEFAULT_STYLE_PRESET: StylePresetId = 'classic';

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'classic',
    name: 'Vani Classic',
    blurb: 'Default Vani — Frost daylight look, balanced awaaz aur calm tone.',
    toneHint: '',
    theme: 'frost',
    orbStyle: 'nebula',
    orbTint: null,
    font: 'grotesk',
    mood: 'chill',
    ttsRate: 1,
    pitch: 1,
    voiceLang: 'hi-IN',
    autoSpeak: true,
    avatar3d: false,
  },
  {
    id: 'warm',
    name: 'Warm Companion',
    blurb: 'Expressive, pyaari companion vibe — rosy glow, soft-high awaaz, loving mood aur thoda Hinglish warmth.',
    toneHint:
      'Be extra warm, expressive and playful like a close companion. Use light natural Hinglish (yaar, accha, suno) when the user writes Hinglish, keep replies short and easy to speak aloud, and be encouraging without being clingy or overfamiliar.',
    theme: 'rosewood',
    orbStyle: 'nebula',
    orbTint: '#ff8fb8',
    font: 'grotesk',
    mood: 'loving',
    ttsRate: 0.98,
    pitch: 1.12,
    voiceLang: 'hi-IN',
    autoSpeak: true,
    avatar3d: true,
  },
  {
    id: 'mentor',
    name: 'Calm Mentor',
    blurb: 'Dheemi, saaf awaaz aur deep-sea look — padhai aur focused kaam ke liye patient tutor tone.',
    toneHint:
      'Speak like a calm, patient mentor. Explain step by step in short lines, check understanding with one gentle question when useful, and stay encouraging. Prefer a measured pace over hype.',
    theme: 'abyss',
    orbStyle: 'aurora',
    orbTint: '#1ee3cf',
    font: 'grotesk',
    mood: 'chill',
    ttsRate: 0.92,
    pitch: 0.95,
    voiceLang: 'hi-IN',
    autoSpeak: true,
    avatar3d: false,
  },
  {
    id: 'pro',
    name: 'Sharp Pro',
    blurb: 'Crisp, fast aur minimal — graphite look, tez rate, concise professional replies.',
    toneHint:
      'Be crisp and efficient. Lead with the answer or the action taken, keep paragraphs tight, avoid filler and emojis unless the user uses them first.',
    theme: 'obsidian',
    orbStyle: 'quantum',
    orbTint: '#7dd3fc',
    font: 'mono',
    mood: 'chill',
    ttsRate: 1.08,
    pitch: 0.98,
    voiceLang: 'en-IN',
    autoSpeak: true,
    avatar3d: false,
  },
  {
    id: 'drama',
    name: 'Dramatic Bestie',
    blurb: 'Full masti — cherry-neon look, solar orb, dramatic mood aur high-energy expressive awaaz.',
    toneHint:
      'Be theatrical, high-energy and funny like a dramatic bestie, with punchy one-liners — but still land the actual answer clearly and never mock the user.',
    theme: 'cherry',
    orbStyle: 'solar',
    orbTint: '#ff2d87',
    font: 'grotesk',
    mood: 'dramatic',
    ttsRate: 1.05,
    pitch: 1.2,
    voiceLang: 'hi-IN',
    autoSpeak: true,
    avatar3d: true,
  },
];

export function isStylePresetId(value: unknown): value is StylePresetId {
  return typeof value === 'string' && STYLE_PRESETS.some((preset) => preset.id === value);
}

export function getStylePreset(id: unknown): StylePreset {
  return STYLE_PRESETS.find((preset) => preset.id === id) ?? STYLE_PRESETS[0];
}

/** Reply-tone instruction for the chat system prompt; empty string for classic (no override). */
export function styleToneHint(id: unknown): string {
  return getStylePreset(id).toneHint;
}

/** Normalise a stored preset id; unknown/missing values fall back to Vani Classic. */
export function cleanStylePreset(raw: unknown): StylePresetId {
  return isStylePresetId(raw) ? raw : DEFAULT_STYLE_PRESET;
}

/** Build a full apply-patch for a preset (clamped to the same ranges settings hydration uses). */
export function stylePresetPatch(id: StylePresetId): {
  settings: {
    theme: ThemeId;
    orbStyle: OrbStyleId;
    orbTint: string | null;
    font: FontChoice;
    mood: MoodId;
    ttsRate: number;
    pitch: number;
    autoSpeak: boolean;
  };
  voiceLang: string;
  avatar3d: boolean;
} {
  const preset = getStylePreset(id);
  return {
    settings: {
      theme: preset.theme,
      orbStyle: preset.orbStyle,
      orbTint: preset.orbTint,
      font: preset.font,
      mood: preset.mood,
      ttsRate: Math.min(1.6, Math.max(0.6, preset.ttsRate)),
      pitch: Math.min(1.5, Math.max(0.6, preset.pitch)),
      autoSpeak: preset.autoSpeak,
    },
    voiceLang: cleanVoiceLangPref(preset.voiceLang),
    avatar3d: preset.avatar3d,
  };
}

/** Neutral preview line used by the "Awaaz suno" buttons. */
export function stylePreviewLine(id: StylePresetId): string {
  switch (id) {
    case 'warm':
      return 'Namaste yaar! Main Vani hoon — batao, aaj kya karna hai?';
    case 'mentor':
      return 'Chalo, step by step samajhte hain. Pehle basics dekhte hain, phir practice karte hain.';
    case 'pro':
      return 'Done. Here is the short version, with next steps at the end.';
    case 'drama':
      return 'Arre wah! Ye toh kamaal ho gaya — chalo, ab isko aur dhamakedaar banate hain!';
    default:
      return 'Namaste! Main Vani hoon — tumhari AI voice assistant.';
  }
}
