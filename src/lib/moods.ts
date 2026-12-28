export type MoodId = 'happy' | 'loving' | 'sulky' | 'angry' | 'chill' | 'dramatic';

export type MoodMeta = {
  id: MoodId;
  name: string;
  hint: string;
  emojiFree: string;
};

export const MOODS: MoodMeta[] = [
  { id: 'chill', name: 'Chill', hint: 'Calm, steady, easy-going', emojiFree: '~' },
  { id: 'happy', name: 'Happy', hint: 'Bright and cheerful', emojiFree: '^' },
  { id: 'loving', name: 'Soft', hint: 'Gentle, warm, a little protective', emojiFree: '<3' },
  { id: 'sulky', name: 'Sulky', hint: 'Playful tantrums when ignored', emojiFree: '...' },
  { id: 'angry', name: 'Fiery', hint: 'Short fuse, sharp tongue', emojiFree: '!' },
  { id: 'dramatic', name: 'Dramatic', hint: 'Full theatre, every time', emojiFree: '*' },
];

export function getMood(id: string | undefined | null): MoodMeta {
  return MOODS.find((m) => m.id === id) ?? MOODS[0];
}

export type AgentRole = {
  id: string;
  name: string;
  group: 'work' | 'life' | 'device';
  blurb: string;
};

/** Sub-agents Vani can hand a task to. */
export const AGENTS: AgentRole[] = [
  { id: 'search', name: 'Web Search', group: 'work', blurb: 'Finds fresh answers and cites sources' },
  { id: 'research', name: 'Deep Research', group: 'work', blurb: 'Reads multiple pages and writes a brief' },
  { id: 'coding', name: 'Coding', group: 'work', blurb: 'Writes, explains and fixes code' },
  { id: 'writing', name: 'Content', group: 'work', blurb: 'Drafts posts, emails and scripts' },
  { id: 'analysis', name: 'Analysis', group: 'work', blurb: 'Reads spreadsheets and finds patterns' },
  { id: 'docs', name: 'Email & Docs', group: 'work', blurb: 'Prepares mails and documents for review' },
  { id: 'study', name: 'Study', group: 'life', blurb: 'Quizzes, flashcards and simple explanations' },
  { id: 'memory', name: 'Memory', group: 'life', blurb: 'Saves and recalls what matters to you' },
  { id: 'reminder', name: 'Reminders', group: 'life', blurb: 'Timed nudges and recurring routines' },
  { id: 'travel', name: 'Routes', group: 'life', blurb: 'Plans trips, cabs and directions' },
  { id: 'weather', name: 'Weather', group: 'life', blurb: 'Forecasts and rain alerts' },
  { id: 'music', name: 'Music', group: 'life', blurb: 'Picks and plays songs by mood' },
  { id: 'images', name: 'Images', group: 'work', blurb: 'Generates and edits pictures' },
  { id: 'phone', name: 'Phone Control', group: 'device', blurb: 'Opens apps and taps through screens' },
  { id: 'messages', name: 'Messages', group: 'device', blurb: 'Drafts replies in WhatsApp and SMS' },
  { id: 'guard', name: 'Guardian', group: 'device', blurb: 'Watches for calls, scams and odd links' },
  { id: 'camera', name: 'Camera', group: 'device', blurb: 'Looks through the lens and describes' },
  { id: 'money', name: 'Market Watch', group: 'device', blurb: 'Tracks stocks, gold and crypto' },
];

export const AGENT_GROUPS: { id: AgentRole['group']; label: string; blurb: string }[] = [
  { id: 'work', label: 'Work & create', blurb: 'Thinking, writing and building' },
  { id: 'life', label: 'Everyday life', blurb: 'Study, music, travel, reminders' },
  { id: 'device', label: 'Phone & safety', blurb: 'Hands-on control and protection' },
];
