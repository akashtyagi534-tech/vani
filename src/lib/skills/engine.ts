import type { HttpTransport } from '../ai/transport';
import { BUNDLED_SKILLS, DEFAULT_ENABLED_SKILLS, SKILLS_CATALOG_INDEX_URL, SKILLS_CATALOG_REPO } from './catalog';
import type { InstalledSkillState, SkillCategory, SkillEntry, SkillUpdateCheckResult } from './types';

export function defaultInstalledSkills(now = 0): Record<string, InstalledSkillState> {
  const out: Record<string, InstalledSkillState> = {};
  for (const name of DEFAULT_ENABLED_SKILLS) {
    const entry = BUNDLED_SKILLS.find((s) => s.name === name);
    if (!entry) continue;
    out[name] = {
      version: entry.version,
      enabled: true,
      sha256: entry.sha256,
      installedAt: now,
    };
  }
  return out;
}

export function getSkillByName(name: string): SkillEntry | undefined {
  const target = name.trim().toLowerCase();
  return BUNDLED_SKILLS.find((s) => s.name === target);
}

export function filterSkills(opts: { query?: string; category?: 'all' | SkillCategory }): SkillEntry[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  const cat = opts.category ?? 'all';
  return BUNDLED_SKILLS.filter((s) => {
    if (cat !== 'all' && s.category !== cat) return false;
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.title.toLowerCase().includes(q) ||
      s.description.toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q)
    );
  });
}

export function activeSkillEntries(installed: Record<string, InstalledSkillState>): SkillEntry[] {
  return BUNDLED_SKILLS.filter((s) => installed[s.name]?.enabled === true);
}

/** Compact one-line index injected into the AI system prompt for installed+enabled skills. */
export function buildSkillIndexPrompt(installed: Record<string, InstalledSkillState>): string {
  const active = activeSkillEntries(installed);
  if (!active.length) return '';
  return (
    'Installed Vani skills (call use_skill with exact name to load full playbook when relevant):\n' +
    active.map((s) => `- ${s.name}: ${s.description}`).join('\n')
  );
}

/**
 * Optional read-only update check against the user's own GitHub catalog
 * (akashtyagi534-tech/vani-skills-catalog). Never downloads executable code and
 * never overwrites local bundled skills automatically.
 */
export async function checkCatalogUpdates(
  installed: Record<string, InstalledSkillState>,
  transport: HttpTransport,
): Promise<SkillUpdateCheckResult> {
  try {
    const res = await transport.request({
      url: SKILLS_CATALOG_INDEX_URL,
      method: 'GET',
      headers: { Accept: 'application/json' },
      timeoutMs: 12_000,
    });
    if (res.status < 200 || res.status >= 300) {
      return { ok: false, error: `Catalog check HTTP ${res.status} — offline bundled skills safe hain.` };
    }
    const parsed = JSON.parse(res.body) as {
      updated?: string;
      repo?: string;
      skills?: { name?: string; description?: string; updated?: string; sha256?: string }[];
    };
    const remoteList = Array.isArray(parsed.skills) ? parsed.skills : [];
    const updates: { name: string; localSha: string; remoteSha: string; remoteUpdated: string }[] = [];
    const newSkills: { name: string; description: string; updated: string; sha256: string }[] = [];

    for (const r of remoteList) {
      const name = typeof r.name === 'string' ? r.name : '';
      const sha = typeof r.sha256 === 'string' ? r.sha256 : '';
      if (!name || !sha) continue;
      const local = installed[name] ?? BUNDLED_SKILLS.find((s) => s.name === name);
      if (!local) {
        newSkills.push({
          name,
          description: typeof r.description === 'string' ? r.description : '',
          updated: typeof r.updated === 'string' ? r.updated : '',
          sha256: sha,
        });
      } else if (local.sha256 !== sha) {
        updates.push({
          name,
          localSha: local.sha256,
          remoteSha: sha,
          remoteUpdated: typeof r.updated === 'string' ? r.updated : '',
        });
      }
    }
    return {
      ok: true,
      repo: SKILLS_CATALOG_REPO,
      updated: typeof parsed.updated === 'string' ? parsed.updated : '',
      updates,
      newSkills,
    };
  } catch {
    return {
      ok: false,
      error: 'Offline ya network error — saari bundled skills local storage se chalti rahengi.',
    };
  }
}
