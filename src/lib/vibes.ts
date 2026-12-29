import type { MoodId } from './moods';

/** Maya-style "Vibes" presets — each one sets Vani's mood and prepares music + a prompt. */
export type VibeId = 'chill' | 'energy' | 'party' | 'favourite';

export type Vibe = {
  id: VibeId;
  name: string;
  tagline: string;
  blurb: string;
  mood: MoodId;
  accent: string;
  accent2: string;
  /** Free-text search phrases (not bundled audio — Vani only opens the user's music app). */
  tracks: string[];
  searchQuery: string;
};

export const VIBES: Vibe[] = [
  {
    id: 'chill',
    name: 'Chill',
    tagline: 'Lo-fi · sukoon',
    blurb: 'Kam roshni, halka music aur dheemi baat-cheet. Kaam ke baad ka default mood.',
    mood: 'chill',
    accent: '#2e86f5',
    accent2: '#5bb2ff',
    tracks: ['Lo-fi hip hop relaxed mix', 'Acoustic evening chill', 'Baarish wali lo-fi'],
    searchQuery: 'lofi chill mix relaxing',
  },
  {
    id: 'energy',
    name: 'Gym / Energy',
    tagline: 'Full power',
    blurb: 'Fast beat, high energy aur short punchy replies. Workout aur focus sprints ke liye.',
    mood: 'happy',
    accent: '#f97316',
    accent2: '#facc15',
    tracks: ['High energy workout mix', 'Phonk gym sprint', 'Bollywood hype workout'],
    searchQuery: 'gym workout high energy mix',
  },
  {
    id: 'party',
    name: 'Party',
    tagline: 'Full masti',
    blurb: 'Dance floor wali vibe — Vani thodi dramatic ho jaati hai aur playlist boss ban jaati hai.',
    mood: 'dramatic',
    accent: '#d946ef',
    accent2: '#7c5cff',
    tracks: ['Party dance hits mix', 'Bollywood party bangers', 'House party continuous mix'],
    searchQuery: 'party dance hits mix',
  },
  {
    id: 'favourite',
    name: 'Mera favourite',
    tagline: 'Wahi ek gaana',
    blurb: 'Repeat-on wala mood — wahi gaana, wahi sukoon. Vani tumhari pasand yaad rakhti hai.',
    mood: 'loving',
    accent: '#e5484d',
    accent2: '#f59e0b',
    tracks: ['Mera favourite gaana — repeat', 'Purane favourites ka playlist', 'Guilty pleasure throwbacks'],
    searchQuery: 'my favourite song repeat playlist',
  },
];

export const VIBE_IDS: VibeId[] = VIBES.map((v) => v.id);

export function isVibeId(value: unknown): value is VibeId {
  return typeof value === 'string' && (VIBE_IDS as string[]).includes(value);
}

export function getVibe(id: string | undefined | null): Vibe {
  return VIBES.find((v) => v.id === id) ?? VIBES[0];
}

export function vibeMusicSearchUrl(vibe: Vibe): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(vibe.searchQuery)}`;
}

export function vibePrompt(vibe: Vibe): string {
  return `Aaj ka vibe "${vibe.name}" (${vibe.tagline}) hai. Is mood ke 5 gaane suggest karo aur ek chhota sa ${vibe.name} message likho.`;
}
