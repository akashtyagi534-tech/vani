import type { ToolContext } from '../tools/types';
import { defaultSkillLoader, type SkillLoader } from './SkillLoader';
import { evaluateSkillPermissions, type SkillPermissionReport } from './SkillPermissions';
import { defaultSkillRegistry, type SkillRegistry } from './SkillRegistry';
import type { InstalledSkillState } from './types';

export type SkillExecutionResult = {
  ok: boolean;
  skillName?: string;
  title?: string;
  status: 'executed' | 'confirmation-required' | 'blocked' | 'not-found';
  permission?: SkillPermissionReport;
  toolOutputs: { tool: string; summary: string; ok: boolean }[];
  instructions?: string;
  summary: string;
};

const SKILL_AUTO_TOOLS: Record<string, string[]> = {
  'daily-briefing': ['get_time', 'device_status', 'list_reminders'],
  'phone-care': ['device_status'],
  'system-health-report': ['device_status'],
  'security-checkup': ['device_status'],
};

/**
 * Executes an installed Vani skill locally:
 *   resolve -> load SKILL.md -> check permissions -> confirm sensitive actions -> run safe linked tools.
 */
export class SkillExecutor {
  private readonly registry: SkillRegistry;
  private readonly loader: SkillLoader;

  constructor(registry: SkillRegistry = defaultSkillRegistry, loader: SkillLoader = defaultSkillLoader) {
    this.registry = registry;
    this.loader = loader;
  }

  async runByName(opts: {
    name: string;
    installed: Record<string, InstalledSkillState>;
    confirmed?: boolean;
    grantedPermissions?: Record<string, boolean>;
    toolCtx?: ToolContext;
    runToolFn?: (name: string, args: Record<string, unknown>, ctx: ToolContext) => Promise<{ ok: boolean; summary: string }>;
  }): Promise<SkillExecutionResult> {
    const loaded = this.loader.load(opts.name, opts.installed);
    if (!loaded) {
      return {
        ok: false,
        status: 'not-found',
        toolOutputs: [],
        summary: `Skill “${opts.name}” local Skills Library me nahi mili.`,
      };
    }
    if (!loaded.integrityOk) {
      return {
        ok: false,
        skillName: loaded.entry.name,
        title: loaded.entry.title,
        status: 'blocked',
        toolOutputs: [],
        summary: `Integrity check fail: “${loaded.entry.name}” ka SHA-256 mismatch hua.`,
      };
    }

    const perm = evaluateSkillPermissions(loaded.entry, opts.grantedPermissions);
    if (!perm.allowed) {
      return {
        ok: false,
        skillName: loaded.entry.name,
        title: loaded.entry.title,
        status: 'blocked',
        permission: perm,
        toolOutputs: [],
        summary: perm.reason ?? `Skill “${loaded.entry.name}” permission ke bina blocked hai.`,
      };
    }

    if (perm.requiresConfirmation && !opts.confirmed) {
      return {
        ok: true,
        skillName: loaded.entry.name,
        title: loaded.entry.title,
        status: 'confirmation-required',
        permission: perm,
        instructions: loaded.instructions,
        toolOutputs: [],
        summary: `“${loaded.entry.title}” (${perm.risk}) ko chalane se pehle user confirmation zaroori hai (permissions: ${perm.requiredPermissions.join(', ') || 'none'}).`,
      };
    }

    const outputs: { tool: string; summary: string; ok: boolean }[] = [];
    const safeTools = SKILL_AUTO_TOOLS[loaded.entry.name] ?? [];
    if (opts.toolCtx && opts.runToolFn && safeTools.length > 0) {
      for (const toolName of safeTools) {
        try {
          const res = await opts.runToolFn(toolName, {}, opts.toolCtx);
          outputs.push({ tool: toolName, summary: res.summary, ok: res.ok });
        } catch (err) {
          outputs.push({ tool: toolName, summary: err instanceof Error ? err.message : 'Tool error', ok: false });
        }
      }
    }

    const toolLine = outputs.length ? '\n' + outputs.map((o) => `• ${o.tool}: ${o.summary}`).join('\n') : '';
    return {
      ok: true,
      skillName: loaded.entry.name,
      title: loaded.entry.title,
      status: 'executed',
      permission: perm,
      instructions: loaded.instructions,
      toolOutputs: outputs,
      summary: `Skill “${loaded.entry.title}” load aur execute hui.${toolLine}`,
    };
  }

  matchAndPlan(userText: string, installed: Record<string, InstalledSkillState>) {
    const matched = this.registry.matchIntent(userText, installed);
    if (!matched) return null;
    const perm = evaluateSkillPermissions(matched);
    return { skill: matched, permission: perm };
  }
}

export const defaultSkillExecutor = new SkillExecutor();
