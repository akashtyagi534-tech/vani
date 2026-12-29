/**
 * Safe Android/TypeScript Plugin Runtime for Vani.
 *
 * The 6 plugins dice_and_coin, unit_converter, password_generator, text_toolkit,
 * emi_calculator, and dad_joke are TypeScript ports of the MIT-licensed
 * maya-plugins-marketplace (Copyright (c) 2026 Maya (getmaya.online)), mirrored at
 * https://github.com/akashtyagi534-tech/maya-plugins-marketplace
 * (commit 1eba1a3343c1e14983630def1a2f70b1ba2e4b6d).
 *
 * Desktop Python plugins are intentionally never executed on Android.
 */
import type { HttpTransport } from '../ai/transport';
import type { InstalledPluginState, PluginManifest, PluginToolResult } from './types';

function objSchema(properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> {
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

function asNum(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return fallback;
}

function asStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : v === undefined || v === null ? fallback : String(v);
}

function secureRandInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const arr = new Uint32Array(1);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let x = 0;
    do {
      globalThis.crypto.getRandomValues(arr);
      x = arr[0];
    } while (x >= limit);
    return x % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

const LENGTH_M: Record<string, number> = {
  mm: 0.001, cm: 0.01, m: 1, km: 1000,
  in: 0.0254, inch: 0.0254, ft: 0.3048, feet: 0.3048,
  yd: 0.9144, mi: 1609.344, mile: 1609.344,
};

const WEIGHT_G: Record<string, number> = {
  mg: 0.001, g: 1, kg: 1000, ton: 1_000_000,
  oz: 28.349523125, lb: 453.59237, lbs: 453.59237,
};

const PASSPHRASE_WORDS = [
  'apple', 'river', 'tiger', 'cloud', 'stone', 'maple', 'ember', 'frost', 'coral', 'otter',
  'amber', 'quartz', 'willow', 'harbor', 'comet', 'meadow', 'pixel', 'raven', 'silver', 'thunder',
];

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(val * f) / f;
}

export const BUILTIN_PLUGINS: PluginManifest[] = [
  {
    id: 'dice_and_coin',
    name: 'Dice & Coin',
    description: 'Fun randomizers — roll dice (d2 to d1000) and flip a coin.',
    version: '1.0.0',
    author: 'Maya (MIT port for Vani)',
    license: 'MIT',
    sourceNote: 'Ported from maya-plugins-marketplace/plugins/dice_and_coin.py',
    permission: 'none',
    platform: 'android-safe',
    tools: [
      {
        name: 'roll_dice',
        description: 'Roll one or more dice (default 1 x d6).',
        parameters: objSchema({
          sides: { type: 'integer', minimum: 2, maximum: 1000, description: 'Faces per die (default 6).' },
          count: { type: 'integer', minimum: 1, maximum: 20, description: 'How many dice (default 1).' },
        }),
        sampleArgs: { sides: 6, count: 2 },
        run(args) {
          const sides = Math.max(2, Math.min(1000, Math.round(asNum(args.sides, 6))));
          const count = Math.max(1, Math.min(20, Math.round(asNum(args.count, 1))));
          const rolls = Array.from({ length: count }, () => secureRandInt(sides) + 1);
          if (count === 1) return { ok: true, output: `Rolled a d${sides}: ${rolls[0]}` };
          const total = rolls.reduce((a, b) => a + b, 0);
          return { ok: true, output: `Rolled ${count} x d${sides}: [${rolls.join(', ')}] — total ${total}` };
        },
      },
      {
        name: 'flip_coin',
        description: 'Flip a fair coin and return Heads or Tails.',
        parameters: objSchema({}),
        sampleArgs: {},
        run() {
          return { ok: true, output: secureRandInt(2) === 0 ? 'Heads' : 'Tails' };
        },
      },
    ],
  },
  {
    id: 'unit_converter',
    name: 'Unit Converter',
    description: 'Convert length, weight and temperature units offline.',
    version: '1.0.0',
    author: 'Maya (MIT port for Vani)',
    license: 'MIT',
    sourceNote: 'Ported from maya-plugins-marketplace/plugins/unit_converter.py',
    permission: 'none',
    platform: 'android-safe',
    tools: [
      {
        name: 'convert_length',
        description: 'Convert length between mm, cm, m, km, in, ft, yd, mi.',
        parameters: objSchema({
          value: { type: 'number', description: 'Number to convert.' },
          from_unit: { type: 'string', description: 'Source unit (e.g. km, ft, in).' },
          to_unit: { type: 'string', description: 'Target unit (e.g. mi, m, cm).' },
        }, ['value', 'from_unit', 'to_unit']),
        sampleArgs: { value: 5, from_unit: 'km', to_unit: 'mi' },
        run(args) {
          const val = asNum(args.value, NaN);
          const f = asStr(args.from_unit).toLowerCase().trim();
          const t = asStr(args.to_unit).toLowerCase().trim();
          if (!Number.isFinite(val)) return { ok: false, output: 'Valid number do.' };
          if (!(f in LENGTH_M) || !(t in LENGTH_M)) {
            return { ok: false, output: `Unknown length unit. Use: ${Object.keys(LENGTH_M).sort().join(', ')}` };
          }
          const out = (val * LENGTH_M[f]) / LENGTH_M[t];
          return { ok: true, output: `${val} ${args.from_unit} = ${roundTo(out, 6)} ${args.to_unit}` };
        },
      },
      {
        name: 'convert_weight',
        description: 'Convert weight between mg, g, kg, ton, oz, lb.',
        parameters: objSchema({
          value: { type: 'number' },
          from_unit: { type: 'string' },
          to_unit: { type: 'string' },
        }, ['value', 'from_unit', 'to_unit']),
        sampleArgs: { value: 2, from_unit: 'kg', to_unit: 'lb' },
        run(args) {
          const val = asNum(args.value, NaN);
          const f = asStr(args.from_unit).toLowerCase().trim();
          const t = asStr(args.to_unit).toLowerCase().trim();
          if (!Number.isFinite(val)) return { ok: false, output: 'Valid number do.' };
          if (!(f in WEIGHT_G) || !(t in WEIGHT_G)) {
            return { ok: false, output: `Unknown weight unit. Use: ${Object.keys(WEIGHT_G).sort().join(', ')}` };
          }
          const out = (val * WEIGHT_G[f]) / WEIGHT_G[t];
          return { ok: true, output: `${val} ${args.from_unit} = ${roundTo(out, 6)} ${args.to_unit}` };
        },
      },
      {
        name: 'convert_temperature',
        description: 'Convert temperature between C, F and K.',
        parameters: objSchema({
          value: { type: 'number' },
          from_unit: { type: 'string', description: 'C, F or K' },
          to_unit: { type: 'string', description: 'C, F or K' },
        }, ['value', 'from_unit', 'to_unit']),
        sampleArgs: { value: 37, from_unit: 'C', to_unit: 'F' },
        run(args) {
          const val = asNum(args.value, NaN);
          const f = asStr(args.from_unit).toLowerCase().trim()[0];
          const t = asStr(args.to_unit).toLowerCase().trim()[0];
          if (!Number.isFinite(val)) return { ok: false, output: 'Valid number do.' };
          const celsius = f === 'c' ? val : f === 'f' ? ((val - 32) * 5) / 9 : f === 'k' ? val - 273.15 : NaN;
          if (!Number.isFinite(celsius)) return { ok: false, output: 'Use C, F or K.' };
          const out = t === 'c' ? celsius : t === 'f' ? (celsius * 9) / 5 + 32 : t === 'k' ? celsius + 273.15 : NaN;
          if (!Number.isFinite(out)) return { ok: false, output: 'Use C, F or K.' };
          return { ok: true, output: `${val}°${f.toUpperCase()} = ${roundTo(out, 2)}°${t.toUpperCase()}` };
        },
      },
    ],
  },
  {
    id: 'password_generator',
    name: 'Password Generator',
    description: 'Create strong random passwords and passphrases using Web Crypto.',
    version: '1.0.0',
    author: 'Maya (MIT port for Vani)',
    license: 'MIT',
    sourceNote: 'Ported from maya-plugins-marketplace/plugins/password_generator.py',
    permission: 'none',
    platform: 'android-safe',
    tools: [
      {
        name: 'generate_password',
        description: 'Generate a strong cryptographically random password.',
        parameters: objSchema({
          length: { type: 'integer', minimum: 6, maximum: 128 },
          symbols: { type: 'boolean' },
        }),
        sampleArgs: { length: 16, symbols: true },
        run(args) {
          const length = Math.max(6, Math.min(128, Math.round(asNum(args.length, 16))));
          const symbols = args.symbols !== false;
          let alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
          if (symbols) alphabet += '!@#$%^&*()-_=+[]{}';
          let pwd = '';
          for (let i = 0; i < length; i++) pwd += alphabet[secureRandInt(alphabet.length)];
          return { ok: true, output: `Generated password (${length} chars): ${pwd}` };
        },
      },
      {
        name: 'generate_passphrase',
        description: 'Generate a memorable word-based passphrase.',
        parameters: objSchema({
          words: { type: 'integer', minimum: 2, maximum: 10 },
        }),
        sampleArgs: { words: 4 },
        run(args) {
          const words = Math.max(2, Math.min(10, Math.round(asNum(args.words, 4))));
          const picked = Array.from({ length: words }, () => {
            const w = PASSPHRASE_WORDS[secureRandInt(PASSPHRASE_WORDS.length)];
            return w[0].toUpperCase() + w.slice(1);
          });
          const num = secureRandInt(100);
          return { ok: true, output: `Passphrase: ${picked.join('-')}-${num}` };
        },
      },
    ],
  },
  {
    id: 'text_toolkit',
    name: 'Text Toolkit',
    description: 'Word/char count, case transform and UTF-8 safe Base64 encode/decode.',
    version: '1.0.0',
    author: 'Maya (MIT port for Vani)',
    license: 'MIT',
    sourceNote: 'Ported from maya-plugins-marketplace/plugins/text_toolkit.py',
    permission: 'none',
    platform: 'android-safe',
    tools: [
      {
        name: 'text_stats',
        description: 'Count words, characters and lines in text.',
        parameters: objSchema({ text: { type: 'string' } }, ['text']),
        sampleArgs: { text: 'Vani offline brain is ready!' },
        run(args) {
          const text = asStr(args.text);
          const trimmed = text.trim();
          const words = trimmed ? trimmed.split(/\s+/).length : 0;
          const lines = text ? text.split(/\r?\n/).length : 0;
          return { ok: true, output: `${words} words, ${text.length} characters, ${lines} line(s).` };
        },
      },
      {
        name: 'change_case',
        description: 'Transform text case (upper, lower, title, swap).',
        parameters: objSchema({
          text: { type: 'string' },
          style: { type: 'string', enum: ['upper', 'lower', 'title', 'swap'] },
        }, ['text']),
        sampleArgs: { text: 'hello vani assistant', style: 'title' },
        run(args) {
          const text = asStr(args.text);
          const style = asStr(args.style, 'upper').toLowerCase().trim();
          if (style === 'upper') return { ok: true, output: text.toUpperCase() };
          if (style === 'lower') return { ok: true, output: text.toLowerCase() };
          if (style === 'title') {
            return { ok: true, output: text.replace(/\b\w/g, (c) => c.toUpperCase()) };
          }
          if (style === 'swap') {
            return {
              ok: true,
              output: Array.from(text)
                .map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()))
                .join(''),
            };
          }
          return { ok: false, output: 'Use style: upper, lower, title or swap.' };
        },
      },
      {
        name: 'base64_encode',
        description: 'UTF-8 Base64 encode text.',
        parameters: objSchema({ text: { type: 'string' } }, ['text']),
        sampleArgs: { text: 'Vani' },
        run(args) {
          return { ok: true, output: utf8ToBase64(asStr(args.text)) };
        },
      },
      {
        name: 'base64_decode',
        description: 'UTF-8 Base64 decode text.',
        parameters: objSchema({ text: { type: 'string' } }, ['text']),
        sampleArgs: { text: 'VmFuaQ==' },
        run(args) {
          try {
            return { ok: true, output: base64ToUtf8(asStr(args.text)) };
          } catch {
            return { ok: false, output: 'Not valid base64 input.' };
          }
        },
      },
    ],
  },
  {
    id: 'emi_calculator',
    name: 'EMI & Interest',
    description: 'Calculate monthly loan EMI and compound interest offline.',
    version: '1.0.0',
    author: 'Maya (MIT port for Vani)',
    license: 'MIT',
    sourceNote: 'Ported from maya-plugins-marketplace/plugins/emi_calculator.py',
    permission: 'none',
    platform: 'android-safe',
    tools: [
      {
        name: 'loan_emi',
        description: 'Calculate monthly EMI for a loan (principal, annual_rate %, months).',
        parameters: objSchema({
          principal: { type: 'number' },
          annual_rate: { type: 'number' },
          months: { type: 'integer', minimum: 1 },
        }, ['principal', 'annual_rate', 'months']),
        sampleArgs: { principal: 500000, annual_rate: 9, months: 24 },
        run(args) {
          const p = asNum(args.principal, NaN);
          const n = Math.max(1, Math.round(asNum(args.months, 0)));
          const r = asNum(args.annual_rate, NaN) / 12 / 100;
          if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(r) || n <= 0) {
            return { ok: false, output: 'Valid principal, annual_rate aur months do.' };
          }
          const emi = r === 0 ? p / n : (p * r * (1 + r) ** n) / ((1 + r) ** n - 1);
          const total = emi * n;
          return {
            ok: true,
            output: `EMI: ${roundTo(emi, 2)}/month for ${n} months. Total payable: ${roundTo(total, 2)} (interest ${roundTo(total - p, 2)}).`,
          };
        },
      },
      {
        name: 'compound_interest',
        description: 'Calculate compound interest final amount.',
        parameters: objSchema({
          principal: { type: 'number' },
          annual_rate: { type: 'number' },
          years: { type: 'number' },
          times_per_year: { type: 'integer', minimum: 1 },
        }, ['principal', 'annual_rate', 'years']),
        sampleArgs: { principal: 100000, annual_rate: 8, years: 5, times_per_year: 1 },
        run(args) {
          const p = asNum(args.principal, NaN);
          const r = asNum(args.annual_rate, NaN) / 100;
          const t = asNum(args.years, NaN);
          const n = Math.max(1, Math.round(asNum(args.times_per_year, 1)));
          if (!Number.isFinite(p) || !Number.isFinite(r) || !Number.isFinite(t)) {
            return { ok: false, output: 'Valid principal, annual_rate aur years do.' };
          }
          const amount = p * (1 + r / n) ** (n * t);
          return {
            ok: true,
            output: `After ${t} year(s): amount = ${roundTo(amount, 2)}, interest = ${roundTo(amount - p, 2)}.`,
          };
        },
      },
    ],
  },
  {
    id: 'dad_joke',
    name: 'Dad Joke',
    description: 'Fetch a random clean joke from icanhazdadjoke.com (graceful offline fallback).',
    version: '1.0.0',
    author: 'Maya (MIT port for Vani)',
    license: 'MIT',
    sourceNote: 'Ported from maya-plugins-marketplace/plugins/dad_joke.py',
    permission: 'network',
    platform: 'android-safe',
    tools: [
      {
        name: 'random_dad_joke',
        description: 'Get a random dad joke.',
        parameters: objSchema({}),
        sampleArgs: {},
        async run(_args, transport) {
          if (!transport) return { ok: false, output: 'Network transport available nahi hai — offline mode.' };
          try {
            const res = await transport.request({
              url: 'https://icanhazdadjoke.com/',
              method: 'GET',
              headers: { Accept: 'application/json', 'User-Agent': 'Vani-Plugin (dad_joke)' },
              timeoutMs: 10_000,
            });
            if (res.status < 200 || res.status >= 300) {
              return { ok: false, output: `Joke service HTTP ${res.status}.` };
            }
            const data = JSON.parse(res.body) as { joke?: string };
            const joke = asStr(data.joke).trim();
            return joke ? { ok: true, output: joke } : { ok: false, output: 'Empty joke response.' };
          } catch {
            return { ok: false, output: 'Joke service abhi reachable nahi hai (offline ya timeout).' };
          }
        },
      },
    ],
  },
  {
    id: 'currency_reference',
    name: 'Currency Converter',
    description: 'Live FX conversion via open.er-api.com (no API key, fails cleanly offline).',
    version: '1.0.0',
    author: 'Vani Project (clean-room)',
    license: 'MIT',
    sourceNote: 'Clean-room Android TypeScript implementation for Vani',
    permission: 'network',
    platform: 'android-safe',
    tools: [
      {
        name: 'convert_currency',
        description: 'Convert an amount between currency codes (e.g. 100 USD to INR).',
        parameters: objSchema({
          amount: { type: 'number' },
          from_currency: { type: 'string', description: '3-letter ISO code, e.g. USD' },
          to_currency: { type: 'string', description: '3-letter ISO code, e.g. INR' },
        }, ['amount', 'from_currency', 'to_currency']),
        sampleArgs: { amount: 100, from_currency: 'USD', to_currency: 'INR' },
        async run(args, transport) {
          const amount = asNum(args.amount, NaN);
          const from = asStr(args.from_currency, 'USD').toUpperCase().trim().slice(0, 3);
          const to = asStr(args.to_currency, 'INR').toUpperCase().trim().slice(0, 3);
          if (!Number.isFinite(amount) || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
            return { ok: false, output: 'Format: amount + 3-letter codes (jaise 100 USD to INR).' };
          }
          if (!transport) return { ok: false, output: 'Live currency rate ke liye internet transport chahiye.' };
          try {
            const res = await transport.request({
              url: `https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`,
              method: 'GET',
              headers: { Accept: 'application/json' },
              timeoutMs: 10_000,
            });
            if (res.status < 200 || res.status >= 300) {
              return { ok: false, output: `FX API HTTP ${res.status}.` };
            }
            const json = JSON.parse(res.body) as {
              result?: string;
              rates?: Record<string, number>;
              time_last_update_utc?: string;
            };
            const rate = json.rates?.[to];
            if (typeof rate !== 'number') return { ok: false, output: `Currency code “${to}” nahi mila.` };
            return {
              ok: true,
              output: `${amount} ${from} = ${roundTo(amount * rate, 2)} ${to} (rate ${roundTo(rate, 4)} · ${json.time_last_update_utc ?? 'live'})`,
            };
          } catch {
            return { ok: false, output: 'Internet offline ya FX API unreachable — stale fake rate nahi dikhaunga.' };
          }
        },
      },
    ],
  },
  {
    id: 'study_math',
    name: 'Study & Percentage Helper',
    description: 'Offline percentage, discount and Pomodoro session planner.',
    version: '1.0.0',
    author: 'Vani Project (clean-room)',
    license: 'MIT',
    sourceNote: 'Clean-room Android utility for Vani',
    permission: 'none',
    platform: 'android-safe',
    tools: [
      {
        name: 'percentage_calc',
        description: 'Calculate X% of Y or percentage change.',
        parameters: objSchema({
          percent: { type: 'number' },
          of_value: { type: 'number' },
        }, ['percent', 'of_value']),
        sampleArgs: { percent: 18, of_value: 2500 },
        run(args) {
          const pct = asNum(args.percent, NaN);
          const val = asNum(args.of_value, NaN);
          if (!Number.isFinite(pct) || !Number.isFinite(val)) return { ok: false, output: 'Valid numbers do.' };
          const part = (pct / 100) * val;
          return { ok: true, output: `${pct}% of ${val} = ${roundTo(part, 4)} (total +${roundTo(val + part, 2)}, minus ${roundTo(val - part, 2)})` };
        },
      },
      {
        name: 'focus_plan',
        description: 'Create a Pomodoro study schedule for total available minutes.',
        parameters: objSchema({
          total_minutes: { type: 'integer', minimum: 15, maximum: 480 },
          block_minutes: { type: 'integer', minimum: 15, maximum: 60 },
        }, ['total_minutes']),
        sampleArgs: { total_minutes: 120, block_minutes: 25 },
        run(args) {
          const total = Math.max(15, Math.min(480, Math.round(asNum(args.total_minutes, 60))));
          const block = Math.max(15, Math.min(60, Math.round(asNum(args.block_minutes, 25))));
          const brk = 5;
          const cycles = Math.max(1, Math.floor((total + brk) / (block + brk)));
          return {
            ok: true,
            output: `${total} min plan: ${cycles} focus block(s) x ${block} min + ${brk} min break each. Total study ≈ ${cycles * block} min.`,
          };
        },
      },
    ],
  },
];

export const DEFAULT_ENABLED_PLUGIN_IDS = [
  'dice_and_coin',
  'unit_converter',
  'password_generator',
  'text_toolkit',
  'emi_calculator',
  'dad_joke',
];

export function defaultInstalledPlugins(now = 0): Record<string, InstalledPluginState> {
  const out: Record<string, InstalledPluginState> = {};
  for (const id of DEFAULT_ENABLED_PLUGIN_IDS) {
    const p = BUILTIN_PLUGINS.find((x) => x.id === id);
    if (!p) continue;
    out[id] = { version: p.version, enabled: true, installedAt: now };
  }
  return out;
}

export function findPluginTool(toolName: string): { plugin: PluginManifest; tool: PluginManifest['tools'][number] } | null {
  for (const p of BUILTIN_PLUGINS) {
    const t = p.tools.find((x) => x.name === toolName);
    if (t) return { plugin: p, tool: t };
  }
  return null;
}

export async function runPluginTool(
  toolName: string,
  args: Record<string, unknown>,
  transport?: HttpTransport,
): Promise<PluginToolResult> {
  const found = findPluginTool(toolName);
  if (!found) return { ok: false, output: `Plugin tool “${toolName}” nahi mila.` };
  try {
    return await found.tool.run(args, transport);
  } catch (err) {
    return { ok: false, output: err instanceof Error ? err.message : 'Plugin run error.' };
  }
}

export function activePluginTools(installed: Record<string, InstalledPluginState>) {
  return BUILTIN_PLUGINS.filter((p) => installed[p.id]?.enabled === true).flatMap((p) =>
    p.tools.map((t) => ({ plugin: p, tool: t })),
  );
}
