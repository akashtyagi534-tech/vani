import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUNDLED_SKILLS, SKILLS_CATALOG_INDEX_URL } from '../src/lib/skills/catalog';
import {
  activeSkillEntries, buildSkillIndexPrompt, checkCatalogUpdates, defaultInstalledSkills, filterSkills, getSkillByName,
} from '../src/lib/skills/engine';
import { BUILTIN_PLUGINS, defaultInstalledPlugins, runPluginTool } from '../src/lib/plugins';
import {
  addDocument, chunkPages, createEmptyRagStore, extractTextFromPdfBytes, formatRagCitations, removeDocument, searchRag,
} from '../src/lib/rag/engine';
import { OWNED_SOURCES, checkRuntimeIndependence } from '../src/lib/sources/manifest';
import { getActiveToolsWithPlugins, runTool, type ToolContext } from '../src/lib/tools';
import { createInitialData, reducer, sanitizeHydrated } from '../src/store/state';
import type { HttpTransport } from '../src/lib/ai/transport';

const here = dirname(fileURLToPath(import.meta.url));

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function fakeTransport(handler: (url: string) => { status: number; body: string }): HttpTransport {
  return {
    kind: 'web',
    async request(req) {
      const r = handler(req.url);
      return { status: r.status, headers: {}, body: r.body };
    },
    async stream() {
      throw new Error('not used');
    },
  };
}

function baseCtx(overrides: Partial<ToolContext> = {}): ToolContext {
  return {
    agentEnabled: () => true,
    saveMemory: () => {},
    addStudyCard: () => {},
    device: {
      kind: 'web',
      status: async () => ({ battery: 80, charging: false, online: true, network: 'wifi', model: 'test', sdk: 34 }),
      setVolume: async ({ level }) => ({ level: Math.round((level ?? 50) / 10), max: 10, percent: level ?? 50 }),
      setRinger: async (mode) => ({ ringer: mode }),
      mediaControl: async (action) => ({ action }),
      vibrate: async (ms) => ({ ms }),
      openApp: async (name) => ({ opened: name }),
      openUrl: async (url) => ({ url }),
      ensureNotifications: async () => 'granted',
      addReminder: async (r) => ({ id: 'rem-1', title: r.title, body: r.body ?? '', triggerAt: r.triggerAt }),
      listReminders: async () => [],
      cancelReminder: async () => true,
      cancelAllReminders: async () => 0,
    },
    ...overrides,
  };
}

describe('Vani Skills Marketplace (offline catalog)', () => {
  it('bundles 22 clean-room skills with valid SHA-256 and limits', () => {
    expect(BUNDLED_SKILLS).toHaveLength(22);
    expect(new Set(BUNDLED_SKILLS.map((s) => s.name)).size).toBe(22);
    for (const s of BUNDLED_SKILLS) {
      expect(s.name).toMatch(/^[a-z0-9][a-z0-9-]{1,40}$/);
      expect(s.description.length).toBeLessThanOrEqual(140);
      expect(s.body.length).toBeLessThanOrEqual(6000);
      expect(s.sha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it('filters by category and search query', () => {
    expect(filterSkills({ category: 'study' }).map((s) => s.name)).toContain('study-focus');
    expect(filterSkills({ query: 'whatsapp' }).map((s) => s.name)).toEqual(['whatsapp-assistant']);
  });

  it('pre-enables 8 core skills and generates prompt index', () => {
    const inst = defaultInstalledSkills(100);
    expect(activeSkillEntries(inst)).toHaveLength(8);
    expect(buildSkillIndexPrompt(inst)).toContain('daily-briefing');
    expect(getSkillByName('music-dj')?.category).toBe('media');
  });

  it('runs optional update check against akashtyagi534-tech repo without overwriting local state', async () => {
    const inst = defaultInstalledSkills(100);
    const transport = fakeTransport((url) => {
      expect(url).toBe(SKILLS_CATALOG_INDEX_URL);
      return {
        status: 200,
        body: JSON.stringify({
          updated: '2026-12-30',
          skills: [
            { name: 'daily-briefing', updated: '2026-12-30', sha256: 'f'.repeat(64) },
            { name: 'brand-new-skill', description: 'New one', updated: '2026-12-30', sha256: 'a'.repeat(64) },
          ],
        }),
      };
    });
    const res = await checkCatalogUpdates(inst, transport);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.updates).toHaveLength(1);
      expect(res.newSkills).toHaveLength(1);
      expect(inst['daily-briefing'].sha256).not.toBe('f'.repeat(64));
    }
  });

  it('exposes list_skills and use_skill via tool registry and blocks disabled skills', async () => {
    const inst = defaultInstalledSkills(100);
    const ctx = baseCtx({ installedSkills: inst });
    const listRes = await runTool('list_skills', {}, ctx);
    expect(listRes.ok).toBe(true);
    expect(listRes.summary).toContain('daily-briefing');
    const useRes = await runTool('use_skill', { name: 'study-focus' }, ctx);
    expect(useRes.ok).toBe(true);
    expect(useRes.summary).toContain('pomodoro');
    const blocked = await runTool('use_skill', { name: 'email-writing-pro' }, ctx);
    expect(blocked.blocked).toBe(true);
  });
});

describe('Vani Plugin Marketplace (Android-safe TS ports)', () => {
  it('ships 8 plugins (6 MIT ports + 2 clean-room utilities)', () => {
    expect(BUILTIN_PLUGINS).toHaveLength(8);
    expect(Object.keys(defaultInstalledPlugins(100))).toHaveLength(6);
  });

  it('runs dice, coin, unit converter, password generator, text toolkit, EMI and math tools', async () => {
    expect((await runPluginTool('roll_dice', { sides: 6, count: 2 })).output).toContain('Rolled 2 x d6');
    expect(['Heads', 'Tails']).toContain((await runPluginTool('flip_coin', {})).output);
    expect((await runPluginTool('convert_length', { value: 1, from_unit: 'km', to_unit: 'm' })).output).toBe('1 km = 1000 m');
    expect((await runPluginTool('convert_weight', { value: 2, from_unit: 'kg', to_unit: 'g' })).output).toBe('2 kg = 2000 g');
    expect((await runPluginTool('convert_temperature', { value: 0, from_unit: 'C', to_unit: 'F' })).output).toBe('0°C = 32°F');
    expect((await runPluginTool('generate_password', { length: 16, symbols: true })).output).toMatch(/\(16 chars\): .{16}$/);
    expect((await runPluginTool('generate_passphrase', { words: 4 })).output).toMatch(/^Passphrase: /);
    expect((await runPluginTool('text_stats', { text: 'hello world\nvani' })).output).toBe('3 words, 16 characters, 2 line(s).');
    expect((await runPluginTool('change_case', { text: 'abc', style: 'upper' })).output).toBe('ABC');
    const enc = await runPluginTool('base64_encode', { text: 'Vani वाणी' });
    const dec = await runPluginTool('base64_decode', { text: enc.output });
    expect(dec.output).toBe('Vani वाणी');
    expect((await runPluginTool('loan_emi', { principal: 120000, annual_rate: 0, months: 12 })).output).toContain('EMI: 10000/month');
    expect((await runPluginTool('percentage_calc', { percent: 10, of_value: 200 })).output).toContain('= 20');
    expect((await runPluginTool('focus_plan', { total_minutes: 60, block_minutes: 25 })).output).toContain('focus block');
  });

  it('handles network plugins cleanly with mocked transport and offline failure', async () => {
    const jokeOk = await runPluginTool('random_dad_joke', {}, fakeTransport(() => ({
      status: 200,
      body: JSON.stringify({ joke: 'Why do devs love dark mode? Light attracts bugs.' }),
    })));
    expect(jokeOk.ok).toBe(true);
    expect(jokeOk.output).toContain('dark mode');
    const jokeOff = await runPluginTool('random_dad_joke', {});
    expect(jokeOff.ok).toBe(false);
    const fxOk = await runPluginTool('convert_currency', { amount: 10, from_currency: 'USD', to_currency: 'INR' }, fakeTransport(() => ({
      status: 200,
      body: JSON.stringify({ rates: { INR: 85.0 }, time_last_update_utc: '2026-12-29' }),
    })));
    expect(fxOk.ok).toBe(true);
    expect(fxOk.output).toContain('850 INR');
  });

  it('gates plugin tool execution through installedPlugins state', async () => {
    const active = getActiveToolsWithPlugins({}, { dice_and_coin: { version: '1.0.0', enabled: true, installedAt: 1 } });
    expect(active.some((t) => t.name === 'roll_dice')).toBe(true);
    const blocked = await runTool('roll_dice', {}, baseCtx({ installedPlugins: {} }));
    expect(blocked.blocked).toBe(true);
  });
});

describe('Local Offline RAG Engine', () => {
  it('chunks with overlap and preserves page boundaries', () => {
    const p1 = Array.from({ length: 120 }, (_, i) => `alpha${i}`).join(' ');
    const p2 = Array.from({ length: 120 }, (_, i) => `beta${i}`).join(' ');
    const chunks = chunkPages('d1', 'Book', [p1, p2], 100, 20);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0].page).toBe(1);
    expect(chunks[chunks.length - 1].page).toBe(2);
  });

  it('indexes, retrieves with [Source, Page] citations and deletes docs', () => {
    let store = createEmptyRagStore();
    store = addDocument(store, { name: 'Solar Notes', text: 'Solar panels convert sunlight directly into DC electricity using photovoltaic cells.', id: 'doc-solar' });
    const hits = searchRag(store, 'photovoltaic electricity', 3);
    expect(hits[0].chunk.docName).toBe('Solar Notes');
    expect(formatRagCitations(hits)).toContain('[Source: Solar Notes, Page 1]');
    store = removeDocument(store, 'doc-solar');
    expect(store.docs.some((d) => d.id === 'doc-solar')).toBe(false);
  });

  it('handles PDF uncompressed text and reports honest fallback when empty', () => {
    const fakePdf = new TextEncoder().encode('%PDF-1.4\nBT (Hello Vani Knowledge Base) Tj ET');
    expect(extractTextFromPdfBytes(fakePdf).ok).toBe(true);
    const emptyPdf = new TextEncoder().encode('%PDF-1.4\n%binary-only');
    expect(extractTextFromPdfBytes(emptyPdf).ok).toBe(false);
  });

  it('wires rag_search and rag_add_note tools', async () => {
    let savedTitle = '';
    const ctx = baseCtx({
      ragSearch: (q) => `[Source: Test, Page 1] ${q}`,
      ragAddNote: (title) => { savedTitle = title; },
    });
    expect((await runTool('rag_search', { query: 'keystore' }, ctx)).summary).toContain('[Source: Test, Page 1] keystore');
    expect((await runTool('rag_add_note', { title: 'Note A', text: 'Body text' }, ctx)).ok).toBe(true);
    expect(savedTitle).toBe('Note A');
  });
});

describe('Ownership Independence & State Migration', () => {
  it('has 5 owned MIT GitHub repos and zero runtime HunterisLive-1 URLs in src/', () => {
    expect(OWNED_SOURCES).toHaveLength(6);
    expect(checkRuntimeIndependence().independent).toBe(true);
    const srcFiles = walk(resolve(here, '../src')).filter((f) => /\.(ts|tsx|css)$/.test(f));
    const runtimeHits: string[] = [];
    for (const f of srcFiles) {
      if (f.includes('sources/manifest.ts')) continue;
      const content = readFileSync(f, 'utf8');
      if (/https?:\/\/[^\s'"]*hunterislive-1/i.test(content)) runtimeHits.push(f);
    }
    expect(runtimeHits).toEqual([]);
  });

  it('migrates legacy v0.5.0 state cleanly and manages skills/plugins/proposals/files', () => {
    const legacy = createInitialData(1000) as Partial<ReturnType<typeof createInitialData>>;
    delete legacy.installedSkills;
    delete legacy.installedPlugins;
    delete legacy.upgradeProposals;
    delete legacy.localFiles;
    const hydrated = sanitizeHydrated(legacy);
    expect(Object.keys(hydrated.installedSkills)).toHaveLength(8);
    expect(Object.keys(hydrated.installedPlugins)).toHaveLength(6);
    const next = reducer(hydrated, { type: 'TOGGLE_SKILL', name: 'daily-briefing', enabled: false });
    expect(next.installedSkills['daily-briefing'].enabled).toBe(false);
    const p2 = reducer(next, {
      type: 'ADD_PROPOSAL',
      proposal: { id: 'p-test', title: 'Test', summary: 'Summary', category: 'ui', status: 'pending', createdAt: 1 },
    });
    expect(p2.upgradeProposals[0].id).toBe('p-test');
    const p3 = reducer(p2, { type: 'SET_PROPOSAL_STATUS', id: 'p-test', status: 'approved' });
    expect(p3.upgradeProposals[0].status).toBe('approved');
  });
});
