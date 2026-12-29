/**
 * VaniSkillManager — Unified facade over Vani's 22 clean-room MIT local skills
 * (`src/lib/skills/`), covering all 8 mobile-maya-skills playbooks cleanly via
 * `SKILL_ALIASES` without copying unlicensed upstream markdown.
 */

import { defaultSkillExecutor, type SkillExecutionResult } from '../skills/SkillExecutor';
import { defaultSkillLoader, type LoadedSkill } from '../skills/SkillLoader';
import { defaultSkillRegistry } from '../skills/SkillRegistry';
import type { InstalledSkillState, SkillCategory, SkillEntry } from '../skills/types';
import type { ToolContext } from '../tools/types';

export const SKILLS_STATE_STORAGE_KEY = 'vani.skills.state.v1';

export class VaniSkillManager {
  private readonly storage?: Storage;

  constructor(storage: Storage | undefined = globalThis.localStorage) {
    this.storage = storage;
  }

  private loadState(): Record<string, InstalledSkillState> {
    if (!this.storage) return {};
    try {
      const raw = this.storage.getItem(SKILLS_STATE_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, InstalledSkillState>) : {};
    } catch {
      return {};
    }
  }

  private saveState(state: Record<string, InstalledSkillState>): void {
    if (!this.storage) return;
    this.storage.setItem(SKILLS_STATE_STORAGE_KEY, JSON.stringify(state));
  }

  list(opts: { query?: string; category?: 'all' | SkillCategory } = {}): SkillEntry[] {
    return defaultSkillRegistry.search(opts);
  }

  resolve(nameOrAlias: string): SkillEntry | undefined {
    return defaultSkillRegistry.resolve(nameOrAlias);
  }

  loadSkill(nameOrAlias: string): LoadedSkill | null {
    return defaultSkillLoader.load(nameOrAlias, this.loadState());
  }

  getInstalledState(): Record<string, InstalledSkillState> {
    return this.loadState();
  }

  install(nameOrAlias: string): SkillEntry | null {
    const entry = this.resolve(nameOrAlias);
    if (!entry) return null;
    const state = this.loadState();
    state[entry.name] = {
      version: entry.version,
      installedAt: Date.now(),
      enabled: true,
      sha256: entry.sha256,
    };
    this.saveState(state);
    return entry;
  }

  setEnabled(nameOrAlias: string, enabled: boolean): boolean {
    const entry = this.resolve(nameOrAlias);
    if (!entry) return false;
    const state = this.loadState();
    const existing = state[entry.name] ?? {
      version: entry.version,
      installedAt: Date.now(),
      enabled,
      sha256: entry.sha256,
    };
    state[entry.name] = { ...existing, enabled };
    this.saveState(state);
    return true;
  }

  uninstall(nameOrAlias: string): boolean {
    const entry = this.resolve(nameOrAlias);
    if (!entry) return false;
    const state = this.loadState();
    if (!(entry.name in state)) return false;
    delete state[entry.name];
    this.saveState(state);
    return true;
  }

  matchIntent(text: string): SkillEntry | undefined {
    return defaultSkillRegistry.matchIntent(text, this.loadState());
  }

  async execute(
    nameOrAlias: string,
    opts: { confirmed?: boolean; grantedPermissions?: Record<string, boolean> },
    ctx: ToolContext,
  ): Promise<SkillExecutionResult> {
    return defaultSkillExecutor.runByName({
      name: nameOrAlias,
      installed: this.loadState(),
      confirmed: opts.confirmed,
      grantedPermissions: opts.grantedPermissions,
      toolCtx: ctx,
    });
  }

  /** Compact prompt context listing enabled skills for Vani's central AI Agent. */
  getAgentPromptBlock(): string {
    const state = this.loadState();
    const active = this.list().filter((s) => state[s.name]?.enabled === true);
    if (!active.length) return '';
    return [
      'Enabled Vani Skills (load on demand via SkillManager):',
      ...active.map((s) => `- ${s.name}: ${s.description}`),
    ].join('\n');
  }
}
