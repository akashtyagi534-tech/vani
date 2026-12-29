import { describe, expect, it } from 'vitest';
import {
  PATTERN_HASH_KEY,
  PATTERN_MAX,
  PATTERN_MIN,
  PATTERN_SALT_KEY,
  PIN_HASH_KEY,
  PIN_LENGTH_KEY,
  PIN_SALT_KEY,
  hasAppLockCredential,
  hasAppLockPattern,
  hashPattern,
  hashPin,
  isAppLockArmed,
  isValidPattern,
  normalisePattern,
  verifyPattern,
} from '../src/lib/lock/appLock';
import {
  MAX_REPORT_TEMPLATES,
  MAX_TEMPLATE_BODY,
  defaultReportTemplates,
  extractPlaceholders,
  missingPlaceholders,
  normalisePhone,
  renderTemplate,
  sanitiseReportTemplates,
  validateReportTemplate,
  whatsappShareUrl,
  type ReportTemplate,
} from '../src/lib/reports';
import {
  DEFAULT_STUDY_MIN,
  STUDY_MAX_MINUTES,
  SESSION_KEY as STUDY_SESSION_KEY,
  createStudySession,
  finishStudySession,
  focusedMs,
  formatStudyClock,
  formatStudyDuration,
  isStudyComplete,
  normaliseStudyMinutes,
  parseStudySessionValue,
  pauseStudySession,
  remainingMs,
  resumeStudySession,
  sanitiseStudyLog,
  studySummaryText,
  totalsFromLog,
  type StudyLogEntry,
} from '../src/lib/study';
import { createInitialData, reducer, sanitizeHydrated, type AppData } from '../src/store/state';

const SALT = 'a1b2c3d4e5f60718a1b2c3d4e5f60718';

describe('3×3 pattern unlock helpers', () => {
  it('normalises sequences, drops repeats and rejects malformed grids', () => {
    expect(normalisePattern([0, 1, 1, 9, -1, 2, 3])).toEqual([0, 1, 2, 3]);
    expect(normalisePattern('0-1-2-3-0')).toEqual([0, 1, 2, 3]);
    expect(normalisePattern([0, 1, 2, 3, 4, 5, 6, 7, 8, 0])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(normalisePattern([1.5, 2, 3, 4])).toEqual([2, 3, 4]);
    expect(PATTERN_MIN).toBe(4);
    expect(PATTERN_MAX).toBe(9);

    expect(isValidPattern([0, 1, 2, 3])).toBe(true);
    expect(isValidPattern([0, 1, 2, 3, 4, 5, 6, 7, 8])).toBe(true);
    expect(isValidPattern([0, 1, 2])).toBe(false);
    expect(isValidPattern([0, 1, 2, 2])).toBe(false);
    expect(isValidPattern([0, 1, 2, 9])).toBe(false);
    expect(isValidPattern([0, 1, 2, 3.5])).toBe(false);
  });

  it('hashes with its own salted domain and verifies only the right sequence', () => {
    const hash = hashPattern([0, 1, 2, 4], SALT);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('0124');
    expect(hashPattern([0, 1, 2, 4], SALT)).toBe(hash);
    expect(hashPattern([4, 2, 1, 0], SALT)).not.toBe(hash);
    expect(hashPattern([0, 1, 2, 4], 'ffffffffffffffffffffffffffffffff')).not.toBe(hash);
    expect(verifyPattern([0, 1, 2, 4], SALT, hash)).toBe(true);
    expect(verifyPattern([0, 1, 2, 3], SALT, hash)).toBe(false);
    expect(verifyPattern([0, 1, 2, 4], '', hash)).toBe(false);
    expect(verifyPattern([0, 1, 2, 4], SALT, 'bad')).toBe(false);
    // Domain separation: a PIN "0124" must not verify as a pattern with the same salt.
    expect(hashPattern([0, 1, 2, 4], SALT)).not.toBe(hashPin('0124', SALT));
    expect(verifyPattern([0, 1, 2, 4], SALT, hashPin('0124', SALT))).toBe(false);
  });

  it('arms the lock from a pattern-only state and keeps it disarmed without the flag', () => {
    const base = createInitialData(1_000);
    const values = {
      ...base.values,
      [PATTERN_SALT_KEY]: SALT,
      [PATTERN_HASH_KEY]: hashPattern([0, 1, 2, 4], SALT),
    };
    expect(hasAppLockPattern(base)).toBe(false);
    expect(hasAppLockPattern({ values })).toBe(true);
    expect(hasAppLockCredential({ values })).toBe(true);
    expect(isAppLockArmed({ flags: { 'safety.appLock': false }, values })).toBe(false);
    expect(isAppLockArmed({ flags: { 'safety.appLock': true }, values })).toBe(true);
  });

  it('hydrates pattern-only and dual-credential state, dropping malformed or plaintext fields', () => {
    const base = createInitialData(1_000);
    const patternHash = hashPattern([0, 1, 2, 4], SALT);
    const patternOnly = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: { ...base.values, [PATTERN_SALT_KEY]: SALT, [PATTERN_HASH_KEY]: patternHash, 'applock.pattern': '0-1-2-4' },
    });
    expect(patternOnly.flags['safety.appLock']).toBe(true);
    expect(hasAppLockPattern(patternOnly)).toBe(true);
    expect(hasAppLockCredential(patternOnly)).toBe(true);
    expect('applock.pattern' in patternOnly.values).toBe(false);
    expect(JSON.stringify(patternOnly)).not.toContain('0-1-2-4');
    expect(JSON.stringify(patternOnly)).not.toContain('0124');

    // A corrupt PIN is cleaned but a valid pattern keeps the lock armed (and attempt throttle intact).
    const pinSalt = '11112222333344445555666677778888';
    const mixed = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: {
        ...base.values,
        [PIN_SALT_KEY]: 'zz',
        [PIN_HASH_KEY]: 'nothex',
        [PIN_LENGTH_KEY]: 9,
        [PATTERN_SALT_KEY]: SALT,
        [PATTERN_HASH_KEY]: patternHash,
        'applock.failedAttempts': 2,
      },
    });
    expect(mixed.values[PIN_HASH_KEY]).toBe('');
    expect(mixed.values[PIN_LENGTH_KEY]).toBe(0);
    expect(hasAppLockPattern(mixed)).toBe(true);
    expect(mixed.flags['safety.appLock']).toBe(true);
    expect(mixed.values['applock.failedAttempts']).toBe(2);

    const dual = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: {
        ...base.values,
        [PIN_SALT_KEY]: pinSalt,
        [PIN_HASH_KEY]: hashPin('2468', pinSalt),
        [PIN_LENGTH_KEY]: 4,
        [PATTERN_SALT_KEY]: SALT,
        [PATTERN_HASH_KEY]: patternHash,
      },
    });
    expect(hasAppLockPattern(dual)).toBe(true);
    expect(verifyPattern([0, 1, 2, 4], String(dual.values[PATTERN_SALT_KEY]), String(dual.values[PATTERN_HASH_KEY]))).toBe(true);
    expect(dual.values[PIN_SALT_KEY]).toBe(pinSalt);

    // A malformed pattern is cleaned and disarms pattern-only state.
    const bad = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: { ...base.values, [PATTERN_SALT_KEY]: 'not-hex', [PATTERN_HASH_KEY]: 'abc' },
    });
    expect(bad.values[PATTERN_SALT_KEY]).toBe('');
    expect(bad.values[PATTERN_HASH_KEY]).toBe('');
    expect(bad.flags['safety.appLock']).toBe(false);
  });
});

describe('WhatsApp group report templates', () => {
  it('ships five valid built-in templates with unique ids and usable placeholders', () => {
    const templates = defaultReportTemplates(1_000);
    expect(templates).toHaveLength(5);
    expect(new Set(templates.map((t) => t.id)).size).toBe(5);
    for (const tpl of templates) {
      expect(tpl.builtIn).toBe(true);
      expect(tpl.updatedAt).toBe(1_000);
      expect(validateReportTemplate(tpl.name, tpl.body)).toBeNull();
      expect(extractPlaceholders(tpl.body).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('extracts unique trimmed placeholders in order and ignores malformed braces', () => {
    expect(extractPlaceholders('Hi {name}, { name } aaj {task} — {name} again')).toEqual(['name', 'task']);
    expect(extractPlaceholders('{} {   } {a'.repeat(1))).toEqual([]);
    expect(extractPlaceholders('{a very long placeholder key that exceeds thirty two chars}')).toEqual([]);
    expect(extractPlaceholders('plain text')).toEqual([]);
  });

  it('renders values live, trims them and keeps unfilled placeholders visible', () => {
    const values = { name: '  Ravi ', amount: '  ', month: 'December' };
    expect(renderTemplate('Namaste {name}, {month} ka {amount} pending hai. ({name})', values)).toBe(
      'Namaste Ravi, December ka {amount} pending hai. (Ravi)',
    );
    expect(missingPlaceholders('Namaste {name}, {month} ka {amount}', values)).toEqual(['amount']);
  });

  it('validates names, body length and brace balance', () => {
    expect(validateReportTemplate('', 'Hi {name}')).toBeTruthy();
    expect(validateReportTemplate('x'.repeat(61), 'Hi {name}')).toBeTruthy();
    expect(validateReportTemplate('Report', '   ')).toBeTruthy();
    expect(validateReportTemplate('Report', 'x'.repeat(MAX_TEMPLATE_BODY + 1))).toBeTruthy();
    expect(validateReportTemplate('Report', 'Hello {name')).toBeTruthy();
    expect(validateReportTemplate('Report', 'Hello name}')).toBeTruthy();
    expect(validateReportTemplate('Report', 'Hello {name}, total {amount}.')).toBeNull();
    expect(validateReportTemplate('Daily Update', 'Plain text without placeholders is fine.')).toBeNull();
  });

  it('builds wa.me URLs with normalised phone digits and encoded text', () => {
    expect(normalisePhone('+91 98765-43210')).toBe('919876543210');
    expect(normalisePhone('12345678901234567890')).toBe('123456789012345');
    expect(normalisePhone('abc')).toBe('');
    expect(whatsappShareUrl('Hi {name}\nline', '')).toBe(`https://wa.me/?text=${encodeURIComponent('Hi {name}\nline')}`);
    expect(whatsappShareUrl('Hi', '+91 98765 43210')).toBe('https://wa.me/919876543210?text=Hi');
  });

  it('sanitises hydrated templates and falls back safely', () => {
    const fallback = defaultReportTemplates(1_000);
    expect(sanitiseReportTemplates(undefined, fallback)).toBe(fallback);
    expect(sanitiseReportTemplates('nope', fallback)).toBe(fallback);
    const cleaned = sanitiseReportTemplates(
      [
        { id: 'a', name: '  One  ', body: ' Hi {x} ', updatedAt: 5, builtIn: false },
        { id: 'a', name: 'Dup', body: 'Dup', updatedAt: 5 },
        { id: '', name: 'Bad', body: 'Bad' },
        { id: 'b', name: 'No body', body: '   ' },
        null,
      ],
      fallback,
    );
    expect(cleaned).toEqual([{ id: 'a', name: 'One', body: 'Hi {x}', updatedAt: 5, builtIn: false }]);
    expect(sanitiseReportTemplates([], fallback)).toEqual([]);
  });

  it('persists templates through reducer actions and hydration', () => {
    const base = createInitialData(1_000);
    expect(base.reportTemplates).toHaveLength(5);

    const tpl: ReportTemplate = { id: 'tpl-custom', name: 'Custom', body: 'Hi {name}', updatedAt: 2_000 };
    const saved = reducer(base, { type: 'SAVE_REPORT_TEMPLATE', template: tpl });
    expect(saved.reportTemplates[0].name).toBe('Custom');
    expect(saved.reportTemplates).toHaveLength(6);

    const edited = reducer(saved, { type: 'SAVE_REPORT_TEMPLATE', template: { ...tpl, name: 'Custom 2' } });
    expect(edited.reportTemplates.filter((t) => t.id === 'tpl-custom')).toHaveLength(1);
    expect(edited.reportTemplates.find((t) => t.id === 'tpl-custom')!.name).toBe('Custom 2');

    // Empty / malformed templates are rejected by the reducer.
    expect(reducer(saved, { type: 'SAVE_REPORT_TEMPLATE', template: { id: 'bad', name: '  ', body: 'x', updatedAt: 1 } })).toBe(saved);

    const deleted = reducer(saved, { type: 'DELETE_REPORT_TEMPLATE', id: 'tpl-custom' });
    expect(deleted.reportTemplates.some((t) => t.id === 'tpl-custom')).toBe(false);
    expect(deleted.reportTemplates).toHaveLength(5);

    const reset = reducer(saved, { type: 'RESET_REPORT_TEMPLATES' });
    expect(reset.reportTemplates.some((t) => t.id === 'tpl-custom')).toBe(false);
    expect(reset.reportTemplates).toHaveLength(5);

    // Cap at MAX_REPORT_TEMPLATES.
    let many = reset;
    for (let i = 0; i < MAX_REPORT_TEMPLATES + 5; i += 1) {
      many = reducer(many, { type: 'SAVE_REPORT_TEMPLATE', template: { id: `m-${i}`, name: `T${i}`, body: 'x', updatedAt: i } });
    }
    expect(many.reportTemplates).toHaveLength(MAX_REPORT_TEMPLATES);

    // Hydration: missing/garbage falls back to defaults; a valid explicit list survives.
    const legacy = createInitialData(1_000) as Partial<AppData>;
    delete legacy.reportTemplates;
    expect(sanitizeHydrated(legacy).reportTemplates).toHaveLength(5);
    expect(sanitizeHydrated({ ...base, reportTemplates: 'garbage' as unknown as ReportTemplate[] }).reportTemplates).toHaveLength(5);
    const hydrated = sanitizeHydrated({ ...base, reportTemplates: [{ ...tpl, body: 'Hi {name}' }] });
    expect(hydrated.reportTemplates).toEqual([{ ...tpl, builtIn: false }]);
    const emptied = sanitizeHydrated({ ...base, reportTemplates: [] });
    expect(emptied.reportTemplates).toEqual([]);
  });
});

describe('Study Mode timer model', () => {
  const T0 = 1_700_000_000_000;

  it('normalises study minutes and creates a running session', () => {
    expect(normaliseStudyMinutes(0)).toBe(1);
    expect(normaliseStudyMinutes(999)).toBe(STUDY_MAX_MINUTES);
    expect(normaliseStudyMinutes('45')).toBe(45);
    expect(normaliseStudyMinutes('abc')).toBe(DEFAULT_STUDY_MIN);
    expect(normaliseStudyMinutes(24.6)).toBe(25);

    const s = createStudySession(25, T0, 's1');
    expect(s).toEqual({
      id: 's1',
      startedAt: T0,
      endsAt: T0 + 25 * 60 * 1000,
      plannedSec: 1500,
      pausedAt: null,
      pausedTotalMs: 0,
      pauses: 0,
      status: 'running',
    });
  });

  it('counts down, freezes while paused and resumes without losing time', () => {
    const s = createStudySession(10, T0, 's1');
    expect(remainingMs(s, T0)).toBe(600_000);
    expect(remainingMs(s, T0 + 10_000)).toBe(590_000);
    expect(focusedMs(s, T0 + 10_000)).toBe(10_000);

    const paused = pauseStudySession(s, T0 + 10_000);
    expect(paused.status).toBe('paused');
    expect(paused.pausedAt).toBe(T0 + 10_000);
    expect(paused.pauses).toBe(1);
    expect(remainingMs(paused, T0 + 40_000)).toBe(590_000);
    expect(focusedMs(paused, T0 + 40_000)).toBe(10_000);
    // Pausing twice is a no-op.
    expect(pauseStudySession(paused, T0 + 50_000)).toBe(paused);

    const resumed = resumeStudySession(paused, T0 + 40_000);
    expect(resumed.status).toBe('running');
    expect(resumed.pausedAt).toBeNull();
    expect(resumed.pausedTotalMs).toBe(30_000);
    expect(resumed.endsAt).toBe(T0 + 630_000);
    expect(remainingMs(resumed, T0 + 40_000)).toBe(590_000);
    expect(remainingMs(resumed, T0 + 50_000)).toBe(580_000);
    expect(focusedMs(resumed, T0 + 50_000)).toBe(20_000);
    expect(isStudyComplete(resumed, T0 + 629_999)).toBe(false);
    expect(isStudyComplete(resumed, T0 + 630_000)).toBe(true);
    expect(remainingMs(resumed, T0 + 900_000)).toBe(0);
  });

  it('supports multiple pauses and clamps clock jumps', () => {
    const s = createStudySession(5, T0, 's1');
    const p1 = pauseStudySession(s, T0 + 5_000);
    const r1 = resumeStudySession(p1, T0 + 15_000); // 10 s pause
    const p2 = pauseStudySession(r1, T0 + 25_000); // 10 s run
    const r2 = resumeStudySession(p2, T0 + 45_000); // 20 s pause
    expect(r2.pauses).toBe(2);
    expect(r2.pausedTotalMs).toBe(30_000);
    expect(remainingMs(r2, T0 + 45_000)).toBe(285_000);
    expect(focusedMs(r2, T0 + 45_000)).toBe(15_000);
    // Clock earlier than start never exceeds planned time.
    expect(remainingMs(s, T0 - 60_000)).toBe(300_000);
    expect(focusedMs(s, T0 - 60_000)).toBe(0);
  });

  it('finishes on time or early with accurate focus and pause totals', () => {
    const s = createStudySession(1, T0, 's1');
    const done = finishStudySession(s, T0 + 60_000, true);
    expect(done).toMatchObject({ id: 's1', startedAt: T0, endedAt: T0 + 60_000, plannedSec: 60, focusedMs: 60_000, pausedMs: 0, pauses: 0, completed: true });

    const early = finishStudySession(s, T0 + 12_500, false);
    expect(early.focusedMs).toBe(12_500);
    expect(early.pausedMs).toBe(0);
    expect(early.completed).toBe(false);
    expect(early.endedAt).toBe(T0 + 12_500);

    // Pause at 5s, resume at 15s (10s pause), then end early at 25s → 15s focused + 10s paused.
    const paused = pauseStudySession(s, T0 + 5_000);
    const resumed = resumeStudySession(paused, T0 + 15_000);
    const earlyPaused = finishStudySession(resumed, T0 + 25_000, false);
    expect(earlyPaused.focusedMs).toBe(15_000);
    expect(earlyPaused.pausedMs).toBe(10_000);
    expect(earlyPaused.pauses).toBe(1);
    expect(earlyPaused.completed).toBe(false);

    // Ending early while still paused freezes at pausedAt.
    const pausedOnly = pauseStudySession(s, T0 + 8_000);
    const earlyWhilePaused = finishStudySession(pausedOnly, T0 + 50_000, false);
    expect(earlyWhilePaused.focusedMs).toBe(8_000);
    expect(earlyWhilePaused.endedAt).toBe(T0 + 8_000);
    expect(earlyWhilePaused.pausedMs).toBe(0);
  });

  it('formats clocks, durations, summaries and totals', () => {
    expect(formatStudyClock(0)).toBe('00:00');
    expect(formatStudyClock(59_001)).toBe('01:00');
    expect(formatStudyClock(1_500_000)).toBe('25:00');
    expect(formatStudyClock(3_661_000)).toBe('1:01:01');
    expect(formatStudyDuration(1_500_000)).toBe('25 min');
    expect(formatStudyDuration(62_000)).toBe('1m 2s');
    expect(formatStudyDuration(45_000)).toBe('45s');
    expect(formatStudyDuration(-5)).toBe('0s');

    const entry: StudyLogEntry = {
      id: 's1', startedAt: T0, endedAt: T0 + 600_000, plannedSec: 900, focusedMs: 540_000, pausedMs: 60_000, pauses: 2, completed: false,
    };
    expect(studySummaryText(entry)).toContain('15 min planned');
    expect(studySummaryText(entry)).toContain('9 min focused');
    expect(studySummaryText(entry)).toContain('2 pauses');
    expect(studySummaryText(entry)).toContain('ended early');
    expect(totalsFromLog([entry, { ...entry, completed: true, focusedMs: 900_000 }])).toEqual({ sessions: 2, completed: 1, focusedMs: 1_440_000 });
  });

  it('parses stored sessions defensively and sanitises the study log', () => {
    const s = createStudySession(25, T0, 's1');
    expect(parseStudySessionValue('')).toBeNull();
    expect(parseStudySessionValue('not json')).toBeNull();
    expect(parseStudySessionValue('{}')).toBeNull();
    expect(parseStudySessionValue(JSON.stringify({ ...s, startedAt: 0 }))).toBeNull();
    expect(parseStudySessionValue(JSON.stringify({ ...s, endsAt: T0 - 1 }))).toBeNull();
    expect(parseStudySessionValue(JSON.stringify({ ...s, plannedSec: 10 }))).toBeNull();
    expect(parseStudySessionValue(JSON.stringify({ ...s, status: 'paused', pausedAt: null }))).toBeNull();
    expect(parseStudySessionValue(JSON.stringify(s))).toEqual(s);
    expect(parseStudySessionValue(s)).toBeNull();

    const parsedPaused = parseStudySessionValue(JSON.stringify({ ...pauseStudySession(s, T0 + 1_000) }));
    expect(parsedPaused?.status).toBe('paused');
    expect(parsedPaused?.pausedAt).toBe(T0 + 1_000);

    const entry = finishStudySession(s, T0 + 10_000, false);
    expect(sanitiseStudyLog(undefined)).toBeNull();
    expect(sanitiseStudyLog('nope')).toBeNull();
    expect(sanitiseStudyLog([])).toEqual([]);
    expect(sanitiseStudyLog([entry, { id: 'bad' }, null, { ...entry, id: 's2', focusedMs: 9_999_999 }])).toEqual([
      entry,
      expect.objectContaining({ id: 's2', focusedMs: 1_500_000 }),
    ]);
  });

  it('persists active sessions and study history through state hydration', () => {
    const base = createInitialData(1_000);
    const session = createStudySession(25, T0, 's1');
    const legacy = createInitialData(1_000) as Partial<AppData>;
    delete legacy.studyLog;

    expect(base.studyLog).toEqual([]);
    expect(sanitizeHydrated(legacy).studyLog).toEqual([]);

    const hydrated = sanitizeHydrated({
      ...base,
      values: { ...base.values, [STUDY_SESSION_KEY]: JSON.stringify(session), 'study.sessionMin': 999, 'study.breakMin': 'abc' },
    });
    expect(parseStudySessionValue(hydrated.values[STUDY_SESSION_KEY])).toEqual(session);
    expect(hydrated.values['study.sessionMin']).toBe(180);
    expect(hydrated.values['study.breakMin']).toBe(5);

    const bad = sanitizeHydrated({ ...base, values: { ...base.values, [STUDY_SESSION_KEY]: '{"broken":true}' } });
    expect(bad.values[STUDY_SESSION_KEY]).toBe('');

    const entry = finishStudySession(session, T0 + 5_000, false);
    const logged = reducer(base, { type: 'ADD_STUDY_LOG', entry });
    expect(logged.studyLog).toHaveLength(1);
    expect(logged.studyLog[0].id).toBe('s1');
    const cleared = reducer(logged, { type: 'CLEAR_STUDY_LOG' });
    expect(cleared.studyLog).toEqual([]);

    let many = base;
    for (let i = 0; i < 105; i += 1) many = reducer(many, { type: 'ADD_STUDY_LOG', entry: { ...entry, id: `log-${i}` } });
    expect(many.studyLog).toHaveLength(100);
    expect(many.studyLog[0].id).toBe('log-104');

    const restored = sanitizeHydrated({ ...base, studyLog: [entry, { id: 'broken' } as StudyLogEntry] });
    expect(restored.studyLog).toEqual([entry]);
  });
});
