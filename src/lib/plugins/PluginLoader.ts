import type { HttpTransport } from '../ai/transport';
import { auditPluginManifest } from './PluginPermissions';
import { defaultPluginRegistry, type PluginRegistry } from './PluginRegistry';
import type { InstalledPluginState, PluginManifest, PluginToolResult } from './types';

export const PLUGIN_LOGS_STORAGE_KEY = 'vani.plugin.logs.v1';
const MAX_LOGS = 50;

export type PluginExecutionLog = {
  id: string;
  ts: number;
  pluginId: string;
  toolName: string;
  ok: boolean;
  outputPreview: string;
};

let memoryLogs: PluginExecutionLog[] = [];

function getSafeStorage(): Storage | null {
  try {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return null;
    return localStorage;
  } catch {
    return null;
  }
}

export function loadPluginLogs(): PluginExecutionLog[] {
  const store = getSafeStorage();
  if (!store) return [...memoryLogs];
  try {
    const raw = store.getItem(PLUGIN_LOGS_STORAGE_KEY);
    if (!raw) return [...memoryLogs];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_LOGS) : [...memoryLogs];
  } catch {
    return [...memoryLogs];
  }
}

export function appendPluginLog(entry: Omit<PluginExecutionLog, 'id' | 'ts'>): PluginExecutionLog {
  const full: PluginExecutionLog = {
    id: `pl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
    ...entry,
    outputPreview: entry.outputPreview.slice(0, 180),
  };
  const next = [full, ...loadPluginLogs()].slice(0, MAX_LOGS);
  memoryLogs = next;
  const store = getSafeStorage();
  if (store) {
    try {
      store.setItem(PLUGIN_LOGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }
  return full;
}

export function clearPluginLogs(): void {
  memoryLogs = [];
  const store = getSafeStorage();
  if (store) {
    try { store.removeItem(PLUGIN_LOGS_STORAGE_KEY); } catch { /* ignore */ }
  }
}

export class PluginLoader {
  private readonly registry: PluginRegistry;

  constructor(registry: PluginRegistry = defaultPluginRegistry) {
    this.registry = registry;
  }

  compatibilityCheck(plugin: PluginManifest): { ok: boolean; reason?: string } {
    const audit = auditPluginManifest(plugin);
    if (!audit.platformOk) return { ok: false, reason: audit.blockedReason };
    if (!plugin.version || !plugin.tools.length) return { ok: false, reason: 'Invalid plugin manifest.' };
    return { ok: true };
  }

  async execute(opts: {
    pluginId: string;
    toolName: string;
    args: Record<string, unknown>;
    installed: Record<string, InstalledPluginState>;
    transport?: HttpTransport;
  }): Promise<PluginToolResult> {
    const plugin = this.registry.get(opts.pluginId);
    if (!plugin) return { ok: false, output: `Plugin “${opts.pluginId}” nahi mila.` };
    const compat = this.compatibilityCheck(plugin);
    if (!compat.ok) return { ok: false, output: compat.reason ?? 'Plugin incompatible.' };
    if (opts.installed[plugin.id]?.enabled !== true) {
      return { ok: false, output: `Plugin “${plugin.name}” abhi disabled hai.` };
    }
    const tool = plugin.tools.find((t) => t.name === opts.toolName);
    if (!tool) return { ok: false, output: `Tool “${opts.toolName}” plugin me nahi mila.` };
    try {
      const res = await tool.run(opts.args, opts.transport);
      appendPluginLog({
        pluginId: plugin.id,
        toolName: tool.name,
        ok: res.ok,
        outputPreview: res.output,
      });
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Plugin execution error';
      appendPluginLog({ pluginId: plugin.id, toolName: tool.name, ok: false, outputPreview: msg });
      return { ok: false, output: msg };
    }
  }
}

export const defaultPluginLoader = new PluginLoader();
