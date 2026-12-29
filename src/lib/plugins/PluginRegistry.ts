import { BUILTIN_PLUGINS } from './index';
import type { PluginManifest, PluginPermission } from './types';

export class PluginRegistry {
  private readonly items: PluginManifest[];

  constructor(plugins: PluginManifest[] = BUILTIN_PLUGINS) {
    this.items = plugins;
  }

  list(): PluginManifest[] {
    return [...this.items];
  }

  get(id: string): PluginManifest | undefined {
    const key = id.trim().toLowerCase();
    return this.items.find((p) => p.id === key);
  }

  search(opts: { query?: string; permission?: 'all' | PluginPermission } = {}): PluginManifest[] {
    const q = (opts.query ?? '').trim().toLowerCase();
    const perm = opts.permission ?? 'all';
    return this.items.filter((p) => {
      if (perm !== 'all' && p.permission !== perm) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.tools.some((t) => t.name.toLowerCase().includes(q))
      );
    });
  }
}

export const defaultPluginRegistry = new PluginRegistry();
