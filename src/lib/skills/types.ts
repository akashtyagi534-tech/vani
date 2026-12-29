export type SkillCategory =
  | 'daily'
  | 'communication'
  | 'media'
  | 'study'
  | 'productivity'
  | 'device'
  | 'security';

export type SkillEntry = {
  name: string;
  title: string;
  description: string;
  version: string;
  author: string;
  category: SkillCategory;
  permissions: string[];
  updated: string;
  sha256: string;
  body: string;
};

export type InstalledSkillState = {
  version: string;
  enabled: boolean;
  sha256: string;
  installedAt: number;
};

export type SkillUpdateCheckResult =
  | {
      ok: true;
      repo: string;
      updated: string;
      updates: { name: string; localSha: string; remoteSha: string; remoteUpdated: string }[];
      newSkills: { name: string; description: string; updated: string; sha256: string }[];
    }
  | { ok: false; error: string };

export const SKILL_CATEGORIES: { id: 'all' | SkillCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'daily', label: 'Daily' },
  { id: 'communication', label: 'Chat/Calls' },
  { id: 'media', label: 'Media' },
  { id: 'study', label: 'Study' },
  { id: 'productivity', label: 'Work' },
  { id: 'device', label: 'Device' },
  { id: 'security', label: 'Security' },
];
