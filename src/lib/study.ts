/**
 * Study Mode countdown session helpers (pure functions, persisted by the Study Mode page).
 *
 * A session is stored as one JSON value (`study.session`) so it survives navigation and app
 * restarts. Pausing freezes the remaining time; resuming pushes `endsAt` forward by the paused
 * duration so the countdown is exact even after the app was in the background.
 */

export const STUDY_PRESETS = [15, 25, 45, 60] as const;
export const DEFAULT_STUDY_MIN = 25;
export const STUDY_MIN_MINUTES = 1;
export const STUDY_MAX_MINUTES = 180;
export const SESSION_KEY = 'study.session';

export type StudySessionStatus = 'running' | 'paused';

export type StudySession = {
  id: string;
  startedAt: number;
  endsAt: number;
  plannedSec: number;
  pausedAt: number | null;
  pausedTotalMs: number;
  pauses: number;
  status: StudySessionStatus;
};

export type StudyLogEntry = {
  id: string;
  startedAt: number;
  endedAt: number;
  plannedSec: number;
  focusedMs: number;
  pausedMs: number;
  pauses: number;
  completed: boolean;
};

let studySeq = 0;

export function makeStudyId(now = Date.now()): string {
  studySeq = (studySeq + 1) % 1_000_000;
  return `study-${now.toString(36)}-${studySeq.toString(36)}`;
}

export function normaliseStudyMinutes(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return DEFAULT_STUDY_MIN;
  return Math.min(STUDY_MAX_MINUTES, Math.max(STUDY_MIN_MINUTES, Math.round(num)));
}

export function createStudySession(
  minutes: number,
  now = Date.now(),
  id: string = makeStudyId(now),
): StudySession {
  const plannedSec = normaliseStudyMinutes(minutes) * 60;
  return {
    id,
    startedAt: now,
    endsAt: now + plannedSec * 1000,
    plannedSec,
    pausedAt: null,
    pausedTotalMs: 0,
    pauses: 0,
    status: 'running',
  };
}

export function pauseStudySession(session: StudySession, now = Date.now()): StudySession {
  if (session.status !== 'running') return session;
  if (now >= session.endsAt) return session;
  return {
    ...session,
    status: 'paused',
    pausedAt: Math.max(session.startedAt, now),
    pauses: session.pauses + 1,
  };
}

export function resumeStudySession(session: StudySession, now = Date.now()): StudySession {
  if (session.status !== 'paused' || session.pausedAt == null) return session;
  const pausedFor = Math.max(0, now - session.pausedAt);
  return {
    ...session,
    status: 'running',
    endsAt: session.endsAt + pausedFor,
    pausedAt: null,
    pausedTotalMs: session.pausedTotalMs + pausedFor,
  };
}

/** Remaining countdown time in ms (frozen while paused), clamped to [0, planned]. */
export function remainingMs(session: StudySession, now = Date.now()): number {
  const plannedMs = session.plannedSec * 1000;
  const ref = session.status === 'paused' && session.pausedAt != null ? session.pausedAt : now;
  return Math.max(0, Math.min(plannedMs, session.endsAt - ref));
}

export function focusedMs(session: StudySession, now = Date.now()): number {
  const plannedMs = session.plannedSec * 1000;
  const elapsed = session.endsAt - session.startedAt - session.pausedTotalMs - remainingMs(session, now);
  return Math.max(0, Math.min(plannedMs, elapsed));
}

export function isStudyComplete(session: StudySession, now = Date.now()): boolean {
  return remainingMs(session, now) <= 0;
}

function effectiveMoment(session: StudySession, now: number): number {
  if (session.status === 'paused' && session.pausedAt != null) return Math.min(session.pausedAt, session.endsAt);
  return Math.min(Math.max(now, session.startedAt), session.endsAt);
}

/** Close a session into a log entry. `completed` = countdown naturally reached zero. */
export function finishStudySession(session: StudySession, now = Date.now(), completed: boolean): StudyLogEntry {
  const plannedMs = session.plannedSec * 1000;
  const endedAt = completed ? session.endsAt : effectiveMoment(session, now);
  const focused = completed ? plannedMs : focusedMs(session, endedAt);
  return {
    id: session.id,
    startedAt: session.startedAt,
    endedAt,
    plannedSec: session.plannedSec,
    focusedMs: Math.round(Math.max(0, Math.min(plannedMs, focused))),
    pausedMs: Math.round(Math.max(0, endedAt - session.startedAt - Math.max(0, Math.min(plannedMs, focused)))),
    pauses: session.pauses,
    completed,
  };
}

/** mm:ss or h:mm:ss from a millisecond duration. */
export function formatStudyClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Compact human duration like "25m" or "12m 40s". */
export function formatStudyDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  if (minutes === 0) return `${seconds}s`;
  if (seconds === 0) return `${minutes} min`;
  return `${minutes}m ${seconds}s`;
}

export function studySummaryText(entry: StudyLogEntry): string {
  return [
    `Study session · ${formatStudyDuration(entry.plannedSec * 1000)} planned`,
    `${formatStudyDuration(entry.focusedMs)} focused`,
    `${entry.pauses} pause${entry.pauses === 1 ? '' : 's'}`,
    entry.completed ? 'completed on time' : 'ended early',
  ].join(' · ');
}

export function totalsFromLog(entries: StudyLogEntry[]): { sessions: number; completed: number; focusedMs: number } {
  return entries.reduce(
    (acc, entry) => ({
      sessions: acc.sessions + 1,
      completed: acc.completed + (entry.completed ? 1 : 0),
      focusedMs: acc.focusedMs + entry.focusedMs,
    }),
    { sessions: 0, completed: 0, focusedMs: 0 },
  );
}

function parseEntry(raw: unknown): StudyLogEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<StudyLogEntry>;
  if (typeof e.id !== 'string' || !e.id.trim()) return null;
  const plannedSec = Number(e.plannedSec);
  const startedAt = Number(e.startedAt);
  const endedAt = Number(e.endedAt);
  if (!Number.isFinite(plannedSec) || plannedSec < 60 || plannedSec > STUDY_MAX_MINUTES * 60) return null;
  if (!Number.isFinite(startedAt) || startedAt <= 0 || !Number.isFinite(endedAt) || endedAt < startedAt) return null;
  const focused = Number(e.focusedMs);
  const paused = Number(e.pausedMs);
  const pauses = Number(e.pauses);
  return {
    id: e.id.trim().slice(0, 80),
    startedAt,
    endedAt,
    plannedSec: Math.round(plannedSec),
    focusedMs: Number.isFinite(focused) ? Math.min(plannedSec * 1000, Math.max(0, Math.round(focused))) : 0,
    pausedMs: Number.isFinite(paused) ? Math.max(0, Math.round(paused)) : 0,
    pauses: Number.isFinite(pauses) && pauses > 0 ? Math.floor(pauses) : 0,
    completed: Boolean(e.completed),
  };
}

export function sanitiseStudyLog(raw: unknown): StudyLogEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const out: StudyLogEntry[] = [];
  for (const item of raw) {
    const entry = parseEntry(item);
    if (entry) out.push(entry);
    if (out.length >= 100) break;
  }
  return out;
}

export function parseStudySessionValue(raw: unknown): StudySession | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const s = obj as Partial<StudySession>;
  const startedAt = Number(s.startedAt);
  const endsAt = Number(s.endsAt);
  const plannedSec = Number(s.plannedSec);
  if (!Number.isFinite(startedAt) || startedAt <= 0) return null;
  if (!Number.isFinite(endsAt) || endsAt < startedAt) return null;
  if (!Number.isFinite(plannedSec) || plannedSec < 60 || plannedSec > STUDY_MAX_MINUTES * 60) return null;
  const status: StudySessionStatus = s.status === 'paused' ? 'paused' : 'running';
  const pausedAt = status === 'paused' && typeof s.pausedAt === 'number' && Number.isFinite(s.pausedAt) ? s.pausedAt : null;
  if (status === 'paused' && pausedAt == null) return null;
  const pausedTotalMs = typeof s.pausedTotalMs === 'number' && Number.isFinite(s.pausedTotalMs) && s.pausedTotalMs >= 0 ? s.pausedTotalMs : 0;
  const pauses = typeof s.pauses === 'number' && Number.isFinite(s.pauses) && s.pauses > 0 ? Math.floor(s.pauses) : 0;
  return {
    id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 80) : `study-${startedAt.toString(36)}`,
    startedAt,
    endsAt,
    plannedSec: Math.round(plannedSec),
    pausedAt,
    pausedTotalMs,
    pauses,
    status,
  };
}
