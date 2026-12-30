/**
 * Persistent ring buffers for local offline command execution, skill invocations,
 * and failed/unsupported commands (zero secrets stored, capped to 100 entries).
 */

export type ExecutionClass = 'local-device' | 'local-knowledge' | 'online-ai';

export type CommandHistoryEntry = {
  id: string;
  ts: number;
  input: string;
  executionClass: ExecutionClass;
  tool: string;
  label: string;
  ok: boolean;
  confidence: number;
  summary: string;
  skillName?: string;
  offline: boolean;
};

export const COMMAND_HISTORY_KEY = 'vani.command.history.v1';
const MAX_ENTRIES = 100;

function safeStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadCommandHistory(storage: Storage | undefined = safeStorage()): CommandHistoryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(COMMAND_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is CommandHistoryEntry => Boolean(x && typeof x === 'object' && typeof (x as CommandHistoryEntry).input === 'string'));
  } catch {
    return [];
  }
}

export function recordCommandExecution(
  entry: Omit<CommandHistoryEntry, 'id' | 'ts'>,
  storage: Storage | undefined = safeStorage(),
): CommandHistoryEntry {
  const full: CommandHistoryEntry = {
    ...entry,
    id: `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    ts: Date.now(),
  };
  if (storage) {
    try {
      const next = [full, ...loadCommandHistory(storage)].slice(0, MAX_ENTRIES);
      storage.setItem(COMMAND_HISTORY_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable or full */
    }
  }
  return full;
}

export function clearCommandHistory(storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.removeItem(COMMAND_HISTORY_KEY);
  } catch {
    /* ignore */
  }
}

export function getSkillExecutionHistory(storage: Storage | undefined = safeStorage()): CommandHistoryEntry[] {
  return loadCommandHistory(storage).filter((e) => Boolean(e.skillName) || e.tool === 'use_skill');
}

export function getFailedCommands(storage: Storage | undefined = safeStorage()): CommandHistoryEntry[] {
  return loadCommandHistory(storage).filter((e) => !e.ok);
}
