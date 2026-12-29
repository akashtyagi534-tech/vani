import type { PluginManifest, PluginPermission } from './types';

export type PluginRisk = 'safe-offline' | 'network';

export type PluginPermissionAudit = {
  id: string;
  permission: PluginPermission;
  risk: PluginRisk;
  platformOk: boolean;
  blockedReason?: string;
};

/** Validates plugin permissions & enforces Android safety (blocks desktop Python execution). */
export function auditPluginManifest(manifest: PluginManifest): PluginPermissionAudit {
  const platformOk = manifest.platform === 'android-safe';
  return {
    id: manifest.id,
    permission: manifest.permission,
    risk: manifest.permission === 'network' ? 'network' : 'safe-offline',
    platformOk,
    blockedReason: platformOk ? undefined : 'Desktop-only plugins are blocked on Android for security.',
  };
}
