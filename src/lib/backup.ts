import { sanitizeHydrated, type AppData } from '../store/state';

export type VaniBackup = {
  app: 'vani';
  exportedAt: string;
  version: number;
  data: AppData;
};

/** Build the JSON backup envelope. Keys are stripped unless explicitly requested. */
export function buildBackup(data: AppData, includeKeys: boolean, now: Date = new Date()): VaniBackup {
  return {
    app: 'vani',
    exportedAt: now.toISOString(),
    version: data.version,
    data: includeKeys ? data : { ...data, secrets: { gemini: '', groq: '', openrouter: '' } },
  };
}

export type BackupParseResult =
  | { ok: true; data: AppData }
  | { ok: false; error: string };

/**
 * Accepts either a Vani backup envelope (`{ app, data }`) or a raw AppData object.
 * Everything is passed through sanitizeHydrated so a bad or partial file can never
 * corrupt the running app state.
 */
export function parseBackup(text: string): BackupParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Ye valid JSON nahi hai. Poora backup text paste karo.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file ka format theek nahi hai.' };
  }
  const obj = parsed as { data?: unknown } & Record<string, unknown>;
  const candidate = obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data) ? obj.data : obj;
  const settings = (candidate as { settings?: unknown }).settings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return { ok: false, error: 'Isme Vani settings nahi mili — shayad ye doosri file hai.' };
  }
  if (obj.data !== undefined) {
    const appTag = obj.app;
    if (appTag !== undefined && appTag !== 'vani') {
      return { ok: false, error: 'Ye backup kisi doosri app ka lagta hai.' };
    }
  }
  const data = sanitizeHydrated(candidate as Partial<AppData>);
  return { ok: true, data };
}
