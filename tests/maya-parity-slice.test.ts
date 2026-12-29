import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/lib/lock/sha256';
import {
  FAILED_ATTEMPTS_KEY,
  LOCK_UNTIL_KEY,
  LOCKOUT_MS,
  MAX_PIN_ATTEMPTS,
  PIN_HASH_KEY,
  PIN_HASH_ROUNDS,
  PIN_LENGTH_KEY,
  PIN_SALT_KEY,
  failedAttempts,
  hashPin,
  hasAppLockPin,
  isAppLockArmed,
  isValidPin,
  lockoutRemainingMs,
  makeSalt,
  normalisePin,
  pinLength,
  registerWrongPin,
  verifyPin,
} from '../src/lib/lock/appLock';
import { createInitialData, sanitizeHydrated } from '../src/store/state';
import {
  BOARD_BG,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_POINTS_PER_STROKE,
  PEN_COLORS,
  appendPoint,
  buildStrokePath,
  clampPoint,
  createStroke,
  escapeXml,
  renderedColor,
  strokeSummary,
  strokesToSvg,
  totalPoints,
  undoLast,
  type WhiteboardStroke,
} from '../src/lib/whiteboard/model';
import { VIBES, VIBE_IDS, getVibe, isVibeId, vibeMusicSearchUrl, vibePrompt } from '../src/lib/vibes';
import { MOODS } from '../src/lib/moods';

describe('SHA-256 (FIPS 180-4 vectors)', () => {
  it('matches official test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('hashes multi-byte UTF-8 input without throwing', () => {
    expect(sha256Hex('वाणी')).toHaveLength(64);
    expect(sha256Hex('नमस्ते Vani')).not.toBe(sha256Hex('नमस्ते vani'));
  });
});

describe('App Lock PIN hashing & throttle', () => {
  const salt = 'a1b2c3d4e5f60718a1b2c3d4e5f60718';

  it('normalises and validates 4–6 digit PINs only', () => {
    expect(normalisePin('12ab34-5678')).toBe('123456');
    expect(isValidPin('1234')).toBe(true);
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('123')).toBe(false);
    expect(isValidPin('1234567')).toBe(false);
    expect(isValidPin('12a4')).toBe(false);
  });

  it('generates a 32-hex-char salt', () => {
    expect(makeSalt()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('produces a salted iterated digest that verifies only the right PIN', () => {
    const hash = hashPin('2468', salt);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('2468');
    expect(hashPin('2468', salt)).toBe(hash);
    expect(hashPin('2468', 'ffffffffffffffffffffffffffffffff')).not.toBe(hash);
    expect(verifyPin('2468', salt, hash)).toBe(true);
    expect(verifyPin('2469', salt, hash)).toBe(false);
    expect(verifyPin('2468', '', hash)).toBe(false);
    expect(verifyPin('2468', salt, 'bad')).toBe(false);
    expect(PIN_HASH_ROUNDS).toBeGreaterThanOrEqual(200);
  });

  it('locks out on the 5th consecutive wrong attempt and resets the counter', () => {
    const now = 1_700_000_000_000;
    expect(registerWrongPin(0, now)).toEqual({ failed: 1, lockUntil: 0, attemptsLeft: 4, lockedOut: false });
    expect(registerWrongPin(3, now)).toEqual({ failed: 4, lockUntil: 0, attemptsLeft: 1, lockedOut: false });
    const out = registerWrongPin(4, now);
    expect(out).toEqual({ failed: 0, lockUntil: now + LOCKOUT_MS, attemptsLeft: 0, lockedOut: true });
    expect(MAX_PIN_ATTEMPTS).toBe(5);
  });

  it('computes remaining lockout time clamped to the lockout window', () => {
    const now = 1_000_000;
    expect(lockoutRemainingMs({ values: { [LOCK_UNTIL_KEY]: now + 12_000 } }, now)).toBe(12_000);
    expect(lockoutRemainingMs({ values: { [LOCK_UNTIL_KEY]: now - 1 } }, now)).toBe(0);
    expect(lockoutRemainingMs({ values: { [LOCK_UNTIL_KEY]: now + 10 * LOCKOUT_MS } }, now)).toBe(LOCKOUT_MS);
  });

  it('derives armed state, PIN length and attempts from state values', () => {
    const base = createInitialData(1_000);
    expect(hasAppLockPin(base)).toBe(false);
    expect(isAppLockArmed(base)).toBe(false);
    const values = {
      ...base.values,
      [PIN_SALT_KEY]: salt,
      [PIN_HASH_KEY]: hashPin('13579', salt),
      [PIN_LENGTH_KEY]: 5,
      [FAILED_ATTEMPTS_KEY]: 3,
    };
    expect(hasAppLockPin({ values })).toBe(true);
    expect(isAppLockArmed({ flags: { ...base.flags, 'safety.appLock': true }, values })).toBe(true);
    expect(isAppLockArmed({ flags: { ...base.flags, 'safety.appLock': false }, values })).toBe(false);
    expect(pinLength({ values })).toBe(5);
    expect(failedAttempts({ values })).toBe(3);
    expect(pinLength({ values: { ...values, [PIN_LENGTH_KEY]: 9 } })).toBe(4);
    expect(failedAttempts({ values: { ...values, [FAILED_ATTEMPTS_KEY]: 99 } })).toBe(5);
  });

  it('hydrates a valid armed lock and drops legacy plaintext PINs', () => {
    const base = createInitialData(1_000);
    const good = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: {
        ...base.values,
        [PIN_SALT_KEY]: salt,
        [PIN_HASH_KEY]: hashPin('2468', salt),
        [PIN_LENGTH_KEY]: 4,
        [LOCK_UNTIL_KEY]: 0,
        'applock.pin': '2468',
      },
    });
    expect(good.flags['safety.appLock']).toBe(true);
    expect(hasAppLockPin(good)).toBe(true);
    expect(isAppLockArmed(good)).toBe(true);
    expect(verifyPin('2468', String(good.values[PIN_SALT_KEY]), String(good.values[PIN_HASH_KEY]))).toBe(true);
    expect('applock.pin' in good.values).toBe(false);

    // A legacy plaintext PIN alone (no hash) must not arm the lock or leave the PIN in state.
    const legacy = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: { ...base.values, 'applock.pin': '1234' },
    });
    expect(legacy.flags['safety.appLock']).toBe(false);
    expect('applock.pin' in legacy.values).toBe(false);

    // Malformed hash / salt are cleaned and the lock is disarmed.
    const malformed = sanitizeHydrated({
      ...base,
      flags: { ...base.flags, 'safety.appLock': true },
      values: { ...base.values, [PIN_SALT_KEY]: 'zz', [PIN_HASH_KEY]: 'nothex', [PIN_LENGTH_KEY]: 12 },
    });
    expect(malformed.flags['safety.appLock']).toBe(false);
    expect(malformed.values[PIN_HASH_KEY]).toBe('');
    expect(malformed.values[PIN_LENGTH_KEY]).toBe(0);
  });
});

describe('Whiteboard model', () => {
  const azure = PEN_COLORS[1].value;

  it('clamps points to the logical board and rounds to 0.1', () => {
    expect(clampPoint({ x: -20, y: 9999 })).toEqual({ x: 0, y: BOARD_HEIGHT });
    expect(clampPoint({ x: 123.456, y: NaN })).toEqual({ x: 123.5, y: 0 });
    expect(clampPoint({ x: BOARD_WIDTH + 5, y: 10 })).toEqual({ x: BOARD_WIDTH, y: 10 });
  });

  it('creates pen and eraser strokes with the right rendered colour', () => {
    const pen = createStroke('pen', azure, 6, { x: 10, y: 20 }, 's1');
    expect(pen).toMatchObject({ id: 's1', tool: 'pen', color: azure, width: 6 });
    expect(renderedColor(pen)).toBe(azure);
    const eraser = createStroke('eraser', azure, 28, { x: 10, y: 20 }, 's2');
    expect(eraser.color).toBe(BOARD_BG);
    expect(renderedColor(eraser)).toBe(BOARD_BG);
    expect(createStroke('pen', azure, 999, { x: 0, y: 0 }, 's3').width).toBe(80);
  });

  it('appends points immutably and caps the point count per stroke', () => {
    const base = createStroke('pen', azure, 6, { x: 10, y: 20 }, 's1');
    const next = appendPoint(base, { x: 30, y: 40 });
    expect(base.points).toHaveLength(1);
    expect(next.points).toEqual([{ x: 10, y: 20 }, { x: 30, y: 40 }]);
    expect(next).not.toBe(base);
    let long = next;
    for (let i = 0; i < MAX_POINTS_PER_STROKE + 20; i += 1) long = appendPoint(long, { x: i % BOARD_WIDTH, y: 5 });
    expect(long.points).toHaveLength(MAX_POINTS_PER_STROKE);
    expect(appendPoint(long, { x: 1, y: 1 })).toBe(long);
  });

  it('supports undo, totals and path building', () => {
    const a = createStroke('pen', azure, 6, { x: 10, y: 20 }, 'a');
    const b = appendPoint(createStroke('pen', '#e5484d', 3, { x: 1, y: 2 }, 'b'), { x: 3, y: 4 });
    const list: WhiteboardStroke[] = [a, b];
    expect(totalPoints(list)).toBe(3);
    expect(undoLast(list)).toEqual([a]);
    expect(undoLast([])).toEqual([]);
    expect(buildStrokePath([])).toBe('');
    expect(buildStrokePath(a.points)).toBe('M 10 20 l 0.01 0');
    expect(buildStrokePath(b.points)).toBe('M 1 2 L 3 4');
  });

  it('serialises strokes to SVG with background, eraser colour and escaped title', () => {
    const pen = appendPoint(createStroke('pen', azure, 6, { x: 10, y: 20 }, 'pen'), { x: 30, y: 40 });
    const eraser = createStroke('eraser', azure, 28, { x: 50, y: 60 }, 'eraser');
    const svg = strokesToSvg([pen, eraser], { title: 'Mera <board> & "notes"' });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 700"');
    expect(svg).toContain('<rect width="1000" height="700" fill="#ffffff"/>');
    expect(svg).toContain(`d="M 10 20 L 30 40" fill="none" stroke="${azure}" stroke-width="6"`);
    expect(svg).toContain('stroke="#ffffff" stroke-width="28"');
    expect(svg).toContain('<title>Mera &lt;board&gt; &amp; &quot;notes&quot;</title>');
    expect(svg).not.toContain('<board>');
    expect(escapeXml(`<'">`)).toBe('&lt;&apos;&quot;&gt;');
  });

  it('summarises strokes for notes and RAG', () => {
    expect(strokeSummary([])).toContain('khaali');
    const pen = appendPoint(createStroke('pen', azure, 6, { x: 0, y: 0 }, 'p1'), { x: 10, y: 10 });
    const pen2 = createStroke('pen', '#e5484d', 3, { x: 5, y: 5 }, 'p2');
    const eraser = createStroke('eraser', azure, 28, { x: 1, y: 1 }, 'e1');
    const summary = strokeSummary([pen, pen2, eraser]);
    expect(summary).toContain('2 pen strokes');
    expect(summary).toContain('1 eraser stroke');
    expect(summary).toContain('4 points');
    expect(summary).toContain('Azure');
    expect(summary).toContain('Red');
  });
});

describe('Vibes presets', () => {
  it('has 4 unique vibes mapped to valid Vani moods', () => {
    expect(VIBES).toHaveLength(4);
    expect(new Set(VIBES.map((v) => v.id)).size).toBe(4);
    expect(VIBE_IDS).toEqual(['chill', 'energy', 'party', 'favourite']);
    for (const vibe of VIBES) {
      expect(MOODS.some((m) => m.id === vibe.mood)).toBe(true);
      expect(vibe.tracks.length).toBeGreaterThanOrEqual(3);
      expect(vibe.accent).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('resolves known ids, falls back to chill and builds text/URLs', () => {
    expect(getVibe('party').name).toBe('Party');
    expect(getVibe('unknown').id).toBe('chill');
    expect(isVibeId('energy')).toBe(true);
    expect(isVibeId('nope')).toBe(false);
    const url = vibeMusicSearchUrl(getVibe('energy'));
    expect(url.startsWith('https://www.youtube.com/results?search_query=')).toBe(true);
    expect(url).toContain('gym%20workout');
    expect(vibePrompt(getVibe('chill'))).toContain('"Chill"');
  });

  it('keeps vibes.current sanitised in state', () => {
    const base = createInitialData(1_000);
    expect(base.values['vibes.current']).toBe('chill');
    expect(sanitizeHydrated({ ...base, values: { ...base.values, 'vibes.current': 'party' } }).values['vibes.current']).toBe('party');
    expect(sanitizeHydrated({ ...base, values: { ...base.values, 'vibes.current': 'hack' } }).values['vibes.current']).toBe('chill');
  });
});
