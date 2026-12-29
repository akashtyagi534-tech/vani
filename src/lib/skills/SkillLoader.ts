import { defaultSkillRegistry, type SkillRegistry } from './SkillRegistry';
import type { InstalledSkillState, SkillEntry } from './types';

export type LoadedSkill = {
  entry: SkillEntry;
  instructions: string;
  installed: boolean;
  enabled: boolean;
  integrityOk: boolean;
  sha256: string;
};

/**
 * Loads full SKILL.md playbooks strictly from Vani's local bundled library.
 * Never fetches executable instructions from external HunterisLive repositories.
 */
export class SkillLoader {
  private readonly registry: SkillRegistry;

  constructor(registry: SkillRegistry = defaultSkillRegistry) {
    this.registry = registry;
  }

  load(nameOrAlias: string, installed: Record<string, InstalledSkillState> = {}): LoadedSkill | null {
    const entry = this.registry.resolve(nameOrAlias);
    if (!entry) return null;
    const state = installed[entry.name];
    const integrityOk = !state || !state.sha256 || state.sha256 === entry.sha256;
    return {
      entry,
      instructions: entry.body,
      installed: Boolean(state),
      enabled: state ? state.enabled === true : false,
      integrityOk,
      sha256: entry.sha256,
    };
  }
}

export const defaultSkillLoader = new SkillLoader();
