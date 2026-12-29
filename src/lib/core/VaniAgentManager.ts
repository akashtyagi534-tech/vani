/**
 * VaniAgentManager — Single central stateful task orchestrator for Vani Ultra.
 *
 * Unifies multi-step task planning, checkpoint & resume persistence, bounded retry,
 * skill/plugin/macro dispatch, task history, and mandatory user-approval interrupts
 * before sensitive actions (inspired by MIT `ghost-creator-vani` graph checkpoints
 * and Jarvis task orchestration — ZERO competing background agents).
 */

import { BUILTIN_MACROS, executeMacro, type MacroExecutor } from '../macros/engine';
import type { VaniPluginManager } from './VaniPluginManager';
import type { VaniRAGManager } from './VaniRAGManager';
import type { VaniSkillManager } from './VaniSkillManager';

export const AGENT_TASKS_STORAGE_KEY = 'vani.agent.tasks.v1';

export type AgentTaskStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type AgentStepKind =
  | 'rag-search'
  | 'skill-load'
  | 'plugin-tool'
  | 'macro'
  | 'sensitive-action';

export type AgentStep = {
  id: string;
  title: string;
  kind: AgentStepKind;
  sensitive: boolean;
  approved?: boolean;
  status: 'pending' | 'done' | 'failed' | 'skipped' | 'awaiting_approval';
  payload: Record<string, unknown>;
  output?: string;
  attempts: number;
};

export type AgentTask = {
  id: string;
  goal: string;
  status: AgentTaskStatus;
  currentStepIndex: number;
  maxRetries: number;
  steps: AgentStep[];
  createdAt: string;
  updatedAt: string;
  lastError?: string;
};

const SENSITIVE_PATTERN = /\b(send|post|publish|delete|remove|uninstall|termux|shell|transfer|pay|call|sms|whatsapp send|upload)\b/i;

export function isSensitiveStep(title: string, kind: AgentStepKind): boolean {
  return kind === 'sensitive-action' || SENSITIVE_PATTERN.test(title);
}

export type AgentDeps = {
  skills: VaniSkillManager;
  plugins: VaniPluginManager;
  rag: VaniRAGManager;
  macroExecutor?: MacroExecutor;
  storage?: Storage;
};

export class VaniAgentManager {
  private readonly deps: AgentDeps;

  constructor(deps: AgentDeps) {
    this.deps = deps;
  }

  private get storage(): Storage | undefined {
    return this.deps.storage ?? globalThis.localStorage;
  }

  listTasks(): AgentTask[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(AGENT_TASKS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as AgentTask[]) : [];
    } catch {
      return [];
    }
  }

  private saveTasks(tasks: AgentTask[]): void {
    if (!this.storage) return;
    this.storage.setItem(AGENT_TASKS_STORAGE_KEY, JSON.stringify(tasks.slice(0, 50)));
  }

  private upsertTask(task: AgentTask): AgentTask {
    const next = { ...task, updatedAt: new Date().toISOString() };
    const existing = this.listTasks().filter((t) => t.id !== next.id);
    this.saveTasks([next, ...existing]);
    return next;
  }

  createTask(
    goal: string,
    steps: Array<{ title: string; kind: AgentStepKind; payload?: Record<string, unknown>; sensitive?: boolean }>,
    maxRetries = 1,
  ): AgentTask {
    const task: AgentTask = {
      id: `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      goal: goal.trim() || 'Untitled task',
      status: 'pending',
      currentStepIndex: 0,
      maxRetries: Math.max(0, Math.min(3, maxRetries)),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      steps: steps.map((s, idx) => ({
        id: `s${idx + 1}`,
        title: s.title,
        kind: s.kind,
        sensitive: s.sensitive ?? isSensitiveStep(s.title, s.kind),
        status: 'pending',
        payload: s.payload ?? {},
        attempts: 0,
      })),
    };
    return this.upsertTask(task);
  }

  /** Builds a safe default multi-step plan from a natural-language goal. */
  planFromGoal(goal: string): AgentTask {
    const clean = goal.trim() || 'Check system status';
    const steps: Array<{ title: string; kind: AgentStepKind; payload?: Record<string, unknown>; sensitive?: boolean }> = [
      { title: `Search local Knowledge Brain for "${clean.slice(0, 48)}"`, kind: 'rag-search', payload: { query: clean } },
    ];
    const matchedSkill = this.deps.skills.resolve(clean) ?? this.deps.skills.matchIntent(clean);
    if (matchedSkill) {
      steps.push({
        title: `Load skill playbook: ${matchedSkill.name}`,
        kind: 'skill-load',
        payload: { skill: matchedSkill.name },
      });
    }
    if (SENSITIVE_PATTERN.test(clean)) {
      steps.push({
        title: `Confirm sensitive action: ${clean}`,
        kind: 'sensitive-action',
        sensitive: true,
        payload: { summary: clean },
      });
    }
    return this.createTask(clean, steps);
  }

  approveCurrentStep(taskId: string, approved: boolean): AgentTask | null {
    const task = this.listTasks().find((t) => t.id === taskId);
    if (!task) return null;
    const step = task.steps[task.currentStepIndex];
    if (!step) return task;
    step.approved = approved;
    if (!approved) {
      step.status = 'skipped';
      step.output = 'User rejected sensitive action.';
      task.status = 'cancelled';
      return this.upsertTask(task);
    }
    step.status = 'pending';
    task.status = 'pending';
    return this.upsertTask(task);
  }

  cancelTask(taskId: string): AgentTask | null {
    const task = this.listTasks().find((t) => t.id === taskId);
    if (!task) return null;
    task.status = 'cancelled';
    return this.upsertTask(task);
  }

  deleteTask(taskId: string): AgentTask[] {
    const next = this.listTasks().filter((t) => t.id !== taskId);
    this.saveTasks(next);
    return next;
  }

  /**
   * Executes or resumes a task from its last checkpoint (`currentStepIndex`).
   * Pauses cleanly with `status='awaiting_approval'` before any unapproved sensitive step.
   */
  async runTask(
    taskId: string,
    customRunner?: (step: AgentStep) => Promise<{ ok: boolean; output: string }>,
  ): Promise<AgentTask> {
    const task = this.listTasks().find((t) => t.id === taskId);
    if (!task) throw new Error(`Task "${taskId}" not found.`);
    if (task.status === 'cancelled' || task.status === 'completed') return task;

    task.status = 'running';
    task.lastError = undefined;
    this.upsertTask(task);

    while (task.currentStepIndex < task.steps.length) {
      const step = task.steps[task.currentStepIndex];
      if (step.sensitive && step.approved !== true) {
        step.status = 'awaiting_approval';
        task.status = 'awaiting_approval';
        return this.upsertTask(task);
      }

      let ok = false;
      let output = '';
      const maxAttempts = task.maxRetries + 1;

      while (step.attempts < maxAttempts && !ok) {
        step.attempts += 1;
        try {
          if (customRunner) {
            const res = await customRunner(step);
            ok = res.ok;
            output = res.output;
          } else {
            const res = await this.executeBuiltinStep(step);
            ok = res.ok;
            output = res.output;
          }
        } catch (err) {
          ok = false;
          output = err instanceof Error ? err.message : 'Step execution error.';
        }
      }

      step.output = output;
      if (!ok) {
        step.status = 'failed';
        task.status = 'failed';
        task.lastError = output;
        return this.upsertTask(task);
      }

      step.status = 'done';
      task.currentStepIndex += 1;
      this.upsertTask(task); // Checkpoint after every completed step
    }

    task.status = 'completed';
    return this.upsertTask(task);
  }

  private async executeBuiltinStep(step: AgentStep): Promise<{ ok: boolean; output: string }> {
    if (step.kind === 'rag-search') {
      const q = String(step.payload.query || step.title);
      const { hits, promptContext } = this.deps.rag.buildDocumentChatContext(q, 3);
      return {
        ok: true,
        output: hits.length ? `Found ${hits.length} RAG hit(s):\n${promptContext.slice(0, 400)}` : 'No local RAG hits.',
      };
    }
    if (step.kind === 'skill-load') {
      const name = String(step.payload.skill || '');
      const loaded = this.deps.skills.loadSkill(name);
      if (!loaded) return { ok: false, output: `Skill "${name}" not found.` };
      return { ok: true, output: `Loaded ${loaded.entry.title} (sha256 OK=${loaded.integrityOk}).` };
    }
    if (step.kind === 'plugin-tool') {
      const pluginId = String(step.payload.pluginId || '');
      const toolName = String(step.payload.toolName || '');
      const args = (step.payload.args as Record<string, unknown>) || {};
      const res = await this.deps.plugins.execute({ pluginId, toolName, args });
      return { ok: res.ok, output: res.output };
    }
    if (step.kind === 'macro') {
      if (!this.deps.macroExecutor) return { ok: false, output: 'Native macro executor unavailable in this runtime.' };
      const macroId = String(step.payload.macroId || '');
      const macro = BUILTIN_MACROS.find((m) => m.id === macroId);
      if (!macro) return { ok: false, output: `Macro "${macroId}" not found.` };
      const params = (step.payload.params as Record<string, string>) || {};
      const res = await executeMacro(macro, params, this.deps.macroExecutor);
      return { ok: res.ok, output: res.summary };
    }
    return { ok: true, output: `Approved sensitive step acknowledged: ${String(step.payload.summary || step.title)}` };
  }

  getContextSummary(): string {
    const ragCount = this.deps.rag.listDocs().length;
    const skillBlock = this.deps.skills.getAgentPromptBlock();
    const tasks = this.listTasks();
    const awaiting = tasks.filter((t) => t.status === 'awaiting_approval').length;
    return [
      `Knowledge Brain docs: ${ragCount}`,
      `Pending approval tasks: ${awaiting}`,
      skillBlock,
    ]
      .filter(Boolean)
      .join('\n');
  }
}
