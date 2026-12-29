/**
 * VaniPluginManager — Unified facade over MIT `maya-plugins-marketplace` runtime
 * (`src/lib/plugins/`), adding manifest health checks, version inspection,
 * permission gating, and execution logs under one common tool registry.
 */

import {
  clearPluginLogs,
  defaultPluginLoader,
  loadPluginLogs,
  type PluginExecutionLog,
} from '../plugins/PluginLoader';
import { defaultPluginRegistry } from '../plugins/PluginRegistry';
import type { InstalledPluginState, PluginManifest, PluginPermission, PluginToolResult } from '../plugins/types';
import type { HttpTransport } from '../ai/transport';

export const PLUGINS_STATE_STORAGE_KEY = 'vani.plugins.state.v1';

export type PluginHealthReport = {
  id: string;
  version: string;
  installed: boolean;
  enabled: boolean;
  healthy: boolean;
  reason?: string;
};

export class VaniPluginManager {
  private readonly storage?: Storage;

  constructor(storage: Storage | undefined = globalThis.localStorage) {
    this.storage = storage;
  }

  private loadState(): Record<string, InstalledPluginState> {
    if (!this.storage) return {};
    try {
      const raw = this.storage.getItem(PLUGINS_STATE_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, InstalledPluginState>) : {};
    } catch {
      return {};
    }
  }

  private saveState(state: Record<string, InstalledPluginState>): void {
    if (!this.storage) return;
    this.storage.setItem(PLUGINS_STATE_STORAGE_KEY, JSON.stringify(state));
  }

  list(opts: { query?: string; permission?: 'all' | PluginPermission } = {}): PluginManifest[] {
    return defaultPluginRegistry.search(opts);
  }

  getInstalledState(): Record<string, InstalledPluginState> {
    return this.loadState();
  }

  install(pluginId: string): PluginManifest | null {
    const plugin = defaultPluginRegistry.get(pluginId);
    if (!plugin) return null;
    const compat = defaultPluginLoader.compatibilityCheck(plugin);
    if (!compat.ok) return null;
    const state = this.loadState();
    state[plugin.id] = {
      version: plugin.version,
      installedAt: Date.now(),
      enabled: true,
    };
    this.saveState(state);
    return plugin;
  }

  setEnabled(pluginId: string, enabled: boolean): boolean {
    const plugin = defaultPluginRegistry.get(pluginId);
    if (!plugin) return false;
    const state = this.loadState();
    const prev = state[plugin.id] ?? {
      version: plugin.version,
      installedAt: Date.now(),
      enabled,
    };
    state[plugin.id] = { ...prev, enabled };
    this.saveState(state);
    return true;
  }

  remove(pluginId: string): boolean {
    const plugin = defaultPluginRegistry.get(pluginId);
    if (!plugin) return false;
    const state = this.loadState();
    if (!(plugin.id in state)) return false;
    delete state[plugin.id];
    this.saveState(state);
    return true;
  }

  healthCheckAll(): PluginHealthReport[] {
    const state = this.loadState();
    return defaultPluginRegistry.list().map((p) => {
      const compat = defaultPluginLoader.compatibilityCheck(p);
      const st = state[p.id];
      return {
        id: p.id,
        version: p.version,
        installed: Boolean(st),
        enabled: st?.enabled === true,
        healthy: compat.ok,
        reason: compat.reason,
      };
    });
  }

  async execute(opts: {
    pluginId: string;
    toolName: string;
    args: Record<string, unknown>;
    transport?: HttpTransport;
  }): Promise<PluginToolResult> {
    return defaultPluginLoader.execute({
      pluginId: opts.pluginId,
      toolName: opts.toolName,
      args: opts.args,
      installed: this.loadState(),
      transport: opts.transport,
    });
  }

  getLogs(): PluginExecutionLog[] {
    return loadPluginLogs();
  }

  clearLogs(): void {
    clearPluginLogs();
  }
}
