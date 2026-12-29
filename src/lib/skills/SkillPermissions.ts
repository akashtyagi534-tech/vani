import type { SkillEntry } from './types';

export type SkillRisk = 'safe' | 'confirm' | 'sensitive';

export type SkillPermissionReport = {
  allowed: boolean;
  risk: SkillRisk;
  requiresConfirmation: boolean;
  requiredPermissions: string[];
  missingPermissions: string[];
  reason?: string;
};

const CONFIRM_PERMISSIONS = new Set([
  'open_app', 'send_message', 'dial_phone', 'sms', 'notifications', 'share', 'security', 'settings',
]);

const SENSITIVE_SKILLS = new Set(['whatsapp-assistant', 'call-secretary', 'security-checkup']);

/** Assess risk & check explicit permission flags before executing a skill. */
export function evaluateSkillPermissions(
  skill: SkillEntry,
  granted: Record<string, boolean> = {},
): SkillPermissionReport {
  const perms = Array.isArray(skill.permissions) ? skill.permissions : [];
  const needsConfirm = SENSITIVE_SKILLS.has(skill.name) || perms.some((p) => CONFIRM_PERMISSIONS.has(p));
  const risk: SkillRisk = SENSITIVE_SKILLS.has(skill.name) ? 'sensitive' : needsConfirm ? 'confirm' : 'safe';
  const missing = perms.filter((p) => granted[p] === false);
  return {
    allowed: missing.length === 0,
    risk,
    requiresConfirmation: needsConfirm,
    requiredPermissions: perms,
    missingPermissions: missing,
    reason: missing.length ? `Blocked: missing permissions (${missing.join(', ')})` : undefined,
  };
}
