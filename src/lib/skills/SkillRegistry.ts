import { BUNDLED_SKILLS } from './catalog';
import type { InstalledSkillState, SkillCategory, SkillEntry } from './types';

/** Cross-ecosystem aliases mapping Hunter mobile/marketplace names onto Vani's clean-room skills. */
export const SKILL_ALIASES: Record<string, string> = {
  'whatsapp-pro': 'whatsapp-assistant',
  'whatsapp': 'whatsapp-assistant',
  'chatgpt-image-gen': 'image-gen-guide',
  'image-gen': 'image-gen-guide',
  'excel-dashboard': 'data-dashboard',
  'excel-live-edit': 'data-dashboard',
  'internet-speed-check': 'speed-check',
  'pdf-maker': 'pdf-summary-maker',
  'email_writing_pro': 'email-writing-pro',
  'interview_prep_coach': 'interview-prep-coach',
  'research_planner': 'research-planner',
  'video_story_studio': 'video-story-studio',
  'system_health_report': 'system-health-report',
  'password_generator': 'password-generator',
  'currency_converter': 'currency-converter',
};

const INTENT_PATTERNS: { skill: string; pattern: RegExp }[] = [
  { skill: 'daily-briefing', pattern: /\b(daily briefing|subah ka update|good morning update|aaj ka update|din ka update)\b/i },
  { skill: 'whatsapp-assistant', pattern: /\b(whatsapp|wa message|whatsapp pe|whatsapp par)\b/i },
  { skill: 'call-secretary', pattern: /\b(call secretary|missed call|call back|call karo|phone lagao)\b/i },
  { skill: 'photo-share', pattern: /\b(photo share|image share|photo bhejo)\b/i },
  { skill: 'music-dj', pattern: /\b(music dj|gaana|gaane|playlist|song chalao|music bajao)\b/i },
  { skill: 'phone-care', pattern: /\b(phone care|battery health|storage cleanup|phone slow|ram clean)\b/i },
  { skill: 'study-focus', pattern: /\b(study focus|padhai|pomodoro|exam prep|flashcard)\b/i },
  { skill: 'image-gen-guide', pattern: /\b(image gen|chatgpt image|photo banao|image prompt|poster banao)\b/i },
  { skill: 'email-writing-pro', pattern: /\b(email likh|mail draft|formal email)\b/i },
  { skill: 'interview-prep-coach', pattern: /\b(interview prep|mock interview|hr question)\b/i },
  { skill: 'research-planner', pattern: /\b(research plan|deep research|study roadmap)\b/i },
  { skill: 'system-health-report', pattern: /\b(system health|device health|health report)\b/i },
  { skill: 'security-checkup', pattern: /\b(security check|privacy audit|safe check)\b/i },
];

export class SkillRegistry {
  private readonly items: SkillEntry[];

  constructor(skills: SkillEntry[] = BUNDLED_SKILLS) {
    this.items = skills;
  }

  list(): SkillEntry[] {
    return [...this.items];
  }

  resolve(nameOrAlias: string): SkillEntry | undefined {
    const key = nameOrAlias.trim().toLowerCase();
    const canonical = SKILL_ALIASES[key] ?? key;
    return this.items.find((s) => s.name === canonical);
  }

  search(opts: { query?: string; category?: 'all' | SkillCategory } = {}): SkillEntry[] {
    const q = (opts.query ?? '').trim().toLowerCase();
    const cat = opts.category ?? 'all';
    return this.items.filter((s) => {
      if (cat !== 'all' && s.category !== cat) return false;
      if (!q) return true;
      const aliasHit = Object.entries(SKILL_ALIASES).some(([a, target]) => target === s.name && a.includes(q));
      return (
        aliasHit ||
        s.name.toLowerCase().includes(q) ||
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      );
    });
  }

  matchIntent(text: string, installed?: Record<string, InstalledSkillState>): SkillEntry | undefined {
    const clean = text.trim();
    if (!clean) return undefined;
    for (const rule of INTENT_PATTERNS) {
      if (!rule.pattern.test(clean)) continue;
      if (installed && installed[rule.skill]?.enabled === false) continue;
      const skill = this.resolve(rule.skill);
      if (skill) return skill;
    }
    return undefined;
  }
}

export const defaultSkillRegistry = new SkillRegistry();
