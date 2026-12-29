import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Code2, Copy, GraduationCap, Image as ImageIcon, LineChart, MonitorSmartphone,
  Play, RefreshCw, Search, Sparkles, Terminal as TerminalIcon, Wifi,
} from 'lucide-react';
import { ToolScaffold } from '../Play';
import { useApp } from '../../store/AppStore';
import { THEMES, getTheme, type ThemeId } from '../../lib/themes';
import { ORB_STYLES, type OrbStyleId } from '../../lib/orbs';

/* ─────────────────────────── Terminal ─────────────────────────── */

type TermLine = { id: number; text: string; tone?: 'cmd' | 'ok' | 'warn' | 'muted' };

export function TerminalTool() {
  const { data, setSetting, navigate } = useApp();
  const [lines, setLines] = useState<TermLine[]>([
    { id: 0, text: 'Vani local terminal v0.1 — type "help" to see commands.', tone: 'muted' },
  ]);
  const [input, setInput] = useState('');
  const seq = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines.length]);

  const append = (text: string, tone?: TermLine['tone']) => {
    setLines((prev) => [...prev, { id: seq.current++, text, tone }]);
  };

  const run = (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    append(`$ ${cmd}`, 'cmd');
    const [name, ...args] = cmd.split(/\s+/);
    const arg = args.join(' ');
    switch (name.toLowerCase()) {
      case 'help':
        append('Commands: help, whoami, date, status, theme <id>, themes, orb <id>, orbs, agents, chat, snake, clear, about');
        break;
      case 'whoami':
        append(`${data.settings.userName || 'Dost'} · mood: ${data.settings.mood} · theme: ${data.settings.theme} · orb: ${data.settings.orbStyle}`);
        break;
      case 'date':
        append(new Date().toString());
        break;
      case 'status':
        append(`provider: ${data.settings.provider} · key: ${data.secrets[data.settings.provider] ? 'saved' : 'not set'} · wake word: ${data.settings.wakeWord} · voice rate: ${data.settings.ttsRate}x`);
        break;
      case 'themes':
        append(THEMES.map((t) => `${t.id}${t.id === data.settings.theme ? '*' : ''}`).join('  '));
        break;
      case 'theme': {
        const found = THEMES.find((t) => t.id === arg);
        if (found) { setSetting('theme', found.id as ThemeId); append(`Theme → ${found.name}`, 'ok'); }
        else append(`Unknown theme. Options: ${THEMES.map((t) => t.id).join(', ')}`, 'warn');
        break;
      }
      case 'orbs':
        append(ORB_STYLES.map((o) => `${o.id}${o.id === data.settings.orbStyle ? '*' : ''}`).join('  '));
        break;
      case 'orb': {
        const found = ORB_STYLES.find((o) => o.id === arg);
        if (found) { setSetting('orbStyle', found.id as OrbStyleId); append(`Orb → ${found.name}`, 'ok'); }
        else append(`Unknown orb. Options: ${ORB_STYLES.map((o) => o.id).join(', ')}`, 'warn');
        break;
      }
      case 'agents':
        append(Object.entries(data.agents).map(([k, v]) => `${k}:${v ? 'on' : 'off'}`).join('  '));
        break;
      case 'chat':
        navigate('chat');
        break;
      case 'snake':
        navigate('play/snake');
        break;
      case 'clear':
        setLines([]);
        break;
      case 'about':
        append('Vani — voice-first AI assistant. Clean-room React + Capacitor app. Phase 1: UI shell, local state, no network.');
        break;
      case 'echo':
        append(arg);
        break;
      default:
        append(`command not found: ${name}. "help" try karo.`, 'warn');
    }
  };

  return (
    <ToolScaffold title="Terminal" icon={<TerminalIcon size={17} />}>
      <div className="card flex-1 min-h-0 flex flex-col p-0 overflow-hidden" style={{ fontFamily: 'var(--font-mono)' }}>
        <div className="flex-1 overflow-y-auto p-3.5 text-[0.78rem] leading-relaxed" style={{ minHeight: 260 }}>
          {lines.map((l) => (
            <div key={l.id} style={{
              color: l.tone === 'cmd' ? 'var(--accent)' : l.tone === 'ok' ? 'var(--ok)' : l.tone === 'warn' ? 'var(--warn)' : l.tone === 'muted' ? 'var(--muted)' : 'var(--text)',
              whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginBottom: 3,
            }}>
              {l.text}
            </div>
          ))}
          <div ref={endRef} />
        </div>
        <form
          className="flex items-center gap-2 px-3 py-2.5"
          style={{ borderTop: '1px solid var(--border)', background: 'var(--surface-2)' }}
          onSubmit={(e) => { e.preventDefault(); run(input); setInput(''); }}
        >
          <span className="accent font-bold">$</span>
          <input
            className="flex-1 bg-transparent outline-none text-[0.8rem] min-w-0"
            style={{ color: 'var(--text)', border: 0, fontFamily: 'var(--font-mono)' }}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="type a command…"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Terminal command"
          />
          <button type="submit" className="btn btn-sm" style={{ height: 32 }}>Run</button>
        </form>
      </div>
      <div className="flex gap-2 overflow-x-auto mt-3 pb-1">
        {['help', 'status', 'themes', 'orbs', 'agents', 'clear'].map((c) => (
          <button key={c} type="button" className="chip" onClick={() => run(c)}>{c}</button>
        ))}
      </div>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Market ─────────────────────────── */

type Ticker = { symbol: string; name: string; price: number; change: number; seed: number };

const BASE_TICKERS: Ticker[] = [
  { symbol: 'NIFTY 50', name: 'Index', price: 24812.4, change: 0.42, seed: 1 },
  { symbol: 'SENSEX', name: 'Index', price: 81244.9, change: 0.31, seed: 2 },
  { symbol: 'GOLD 24K', name: '10g', price: 76420, change: -0.18, seed: 3 },
  { symbol: 'SILVER', name: '1kg', price: 94100, change: 0.64, seed: 4 },
  { symbol: 'BTC', name: 'USD', price: 64230, change: 2.1, seed: 5 },
  { symbol: 'USD/INR', name: 'Forex', price: 83.92, change: -0.05, seed: 6 },
  { symbol: 'RELIANCE', name: 'NSE', price: 2942.5, change: 0.88, seed: 7 },
  { symbol: 'TCS', name: 'NSE', price: 4188.2, change: -0.42, seed: 8 },
];

function Sparkline({ seed, up }: { seed: number; up: boolean }) {
  const points = useMemo(() => {
    let s = seed * 9301 + 49297;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    const pts: string[] = [];
    let y = 14;
    for (let i = 0; i < 14; i++) {
      y += (rnd() - (up ? 0.42 : 0.58)) * 9;
      y = Math.max(3, Math.min(25, y));
      pts.push(`${i * 6},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [seed, up]);
  return (
    <svg width="80" height="28" viewBox="0 0 80 28" aria-hidden="true">
      <polyline points={points} fill="none" stroke={up ? 'var(--ok)' : 'var(--danger)'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function MarketTool() {
  const [tickers, setTickers] = useState(BASE_TICKERS);
  const [tick, setTick] = useState(0);

  const refresh = () => {
    setTickers((prev) => prev.map((t) => {
      const drift = (Math.random() - 0.48) * 0.9;
      return { ...t, price: Number((t.price * (1 + drift / 100)).toFixed(2)), change: Number((t.change + drift).toFixed(2)) };
    }));
    setTick((n) => n + 1);
  };

  return (
    <ToolScaffold title="Market Watch" icon={<LineChart size={17} />}>
      <div className="flex items-center justify-between mb-3">
        <span className="pill pill-warn">Demo data — live feed Phase 4 me</span>
        <button type="button" className="btn btn-sm" onClick={refresh}><RefreshCw size={14} /> Refresh</button>
      </div>
      <div className="grid gap-2.5">
        {tickers.map((t) => {
          const up = t.change >= 0;
          return (
            <div key={t.symbol} className="card card-tight flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-[0.92rem]">{t.symbol}</div>
                <div className="tiny">{t.name}</div>
              </div>
              <Sparkline seed={t.seed * 17 + (tick % 2)} up={up} />
              <div className="text-right shrink-0">
                <div className="font-mono text-[0.88rem] font-semibold">{t.price.toLocaleString('en-IN')}</div>
                <div className="tiny font-mono" style={{ color: up ? 'var(--ok)' : 'var(--danger)' }}>
                  {up ? '+' : ''}{t.change.toFixed(2)}%
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="tiny mt-3">Ye random walk demo hai — asli market data nahi. Phase 4 me user ki key/feed se live quotes aayenge.</p>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Browser ─────────────────────────── */

const DEMO_PAGES: Record<string, { title: string; body: string[] }> = {
  vani: {
    title: 'Vani — Voice-first assistant',
    body: [
      'Vani is a clean-room Android assistant built with React, TypeScript, Vite and Capacitor.',
      'Phase 1 ships the complete interface: onboarding, home orb, chat, settings hub and tools.',
      'Bring your own key from Gemini, Groq or OpenRouter in Settings → Brain to unlock real answers.',
    ],
  },
  weather: {
    title: 'Weather reader (demo)',
    body: ['Live weather needs a network provider and location permission.', 'Phase 4 wires the weather agent to a real forecast API using your chosen provider.'],
  },
};

export function BrowserTool() {
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [reader, setReader] = useState<{ title: string; body: string[] } | null>(null);

  const results = useMemo(() => {
    const q = submitted.trim().toLowerCase();
    if (!q) return [];
    const key = Object.keys(DEMO_PAGES).find((k) => q.includes(k));
    const base = key ? DEMO_PAGES[key] : null;
    return [
      base ?? {
        title: `“${submitted}” — search preview`,
        body: [`Ye ek simulated search result hai “${submitted}” ke liye.`, 'Asli web search Phase 4 me provider ke search tool se aayega.', 'Tab tak Tools → Terminal ya Chat me poochh kar dekho.'],
      },
      {
        title: 'Vani docs · Getting started',
        body: ['Vani sirf tumhare phone par state rakhti hai. API keys Settings → Brain me jaati hain.', 'Phase 1 me sab kuch local/dummy hai — internet calls abhi ek bhi nahi hoti.'],
      },
      {
        title: 'Privacy note',
        body: ['Is phase me Vani koi network request nahi karti. Chat replies local dummy generator se aate hain.'],
      },
    ];
  }, [submitted]);

  return (
    <ToolScaffold title="Browser" icon={<Search size={17} />}>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setSubmitted(query); }}>
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 muted" />
          <input className="input pl-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search ya URL likho…" aria-label="Search" />
        </div>
        <button type="submit" className="btn btn-primary">Go</button>
      </form>

      {!submitted ? (
        <div className="mt-5 grid gap-3">
          <button type="button" className="card text-left" onClick={() => { setQuery('vani'); setSubmitted('vani'); }} style={{ cursor: 'pointer' }}>
            <div className="eyebrow">Try this</div>
            <div className="font-semibold mt-1">Vani kya hai?</div>
            <p className="sub mt-1">Simulated reader kholo aur dekho browser tool kaise kaam karega.</p>
          </button>
          <div className="card flex items-start gap-3">
            <span className="row-icon"><Wifi size={17} /></span>
            <div>
              <div className="font-semibold text-[0.92rem]">Offline demo</div>
              <p className="sub mt-1">Ye browser phase 1 me simulate karta hai — WebView me asli pages Phase 4 me khulenge.</p>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-2.5">
          <div className="eyebrow">Results for “{submitted}”</div>
          {results.map((r, i) => (
            <button key={i} type="button" className="card text-left" onClick={() => setReader(r)} style={{ cursor: 'pointer' }}>
              <div className="font-semibold text-[0.94rem] accent">{r.title}</div>
              <p className="sub mt-1 line-clamp-2">{r.body[0]}</p>
            </button>
          ))}
        </div>
      )}

      {reader && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'var(--scrim)' }} onClick={() => setReader(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grip" />
            <div className="eyebrow mb-1">Reader</div>
            <h2 className="h2">{reader.title}</h2>
            <div className="mt-4 grid gap-3">
              {reader.body.map((p, i) => <p key={i} className="text-[0.93rem] leading-relaxed">{p}</p>)}
            </div>
            <button type="button" className="btn btn-block mt-5" onClick={() => setReader(null)}>Band karo</button>
          </div>
        </div>
      )}
    </ToolScaffold>
  );
}

/* ─────────────────────────── Study ─────────────────────────── */

const CARDS = [
  { q: 'What does “BYOK” stand for?', a: 'Bring Your Own Key — you plug in your own AI provider key instead of the app shipping one.' },
  { q: 'React me state update kaise karte hain?', a: 'useState hook se; functional components me useState [value, setValue] deta hai.' },
  { q: 'Duniya ka sabse bada mahadeep kaunsa hai?', a: 'Asia — area aur population dono me sabse bada.' },
  { q: 'What is the time complexity of binary search?', a: 'O(log n) — har step me search space aadha ho jaata hai.' },
  { q: 'Capacitor kya karta hai?', a: 'Web app ko native Android/iOS shell me chalata hai aur JS se native APIs bridge karta hai.' },
  { q: 'Photosynthesis me kaunsi gas use hoti hai?', a: 'Carbon dioxide (CO₂) — paani aur sunlight ke saath glucose banta hai.' },
];

export function StudyTool() {
  const { navigate } = useApp();
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const card = CARDS[idx];

  const go = (dir: 1 | -1) => {
    setIdx((i) => (i + dir + CARDS.length) % CARDS.length);
    setFlipped(false);
  };

  return (
    <ToolScaffold title="Study" icon={<GraduationCap size={17} />}>
      <div className="flex items-center justify-between mb-3">
        <span className="pill pill-accent">Card {idx + 1} of {CARDS.length}</span>
        <span className="pill pill-ok">Known {known}</span>
      </div>
      <button
        type="button"
        onClick={() => setFlipped((f) => !f)}
        className="card w-full text-left flex flex-col justify-center"
        style={{ minHeight: 230, cursor: 'pointer', borderColor: flipped ? 'var(--accent)' : undefined }}
        aria-label={flipped ? 'Show question' : 'Show answer'}
      >
        <div className="eyebrow mb-3">{flipped ? 'Answer' : 'Question'}</div>
        <div className="text-[1.15rem] font-semibold leading-snug" style={{ letterSpacing: '-0.01em' }}>
          {flipped ? card.a : card.q}
        </div>
        <div className="tiny mt-5">Tap karke {flipped ? 'question' : 'answer'} dekho</div>
      </button>
      <div className="flex gap-2 mt-3">
        <button type="button" className="btn flex-1" onClick={() => { setKnown((k) => k + 1); go(1); }}>Aata hai</button>
        <button type="button" className="btn flex-1" onClick={() => go(1)}>Dobara</button>
      </div>
      <div className="flex items-center justify-between mt-4">
        <button type="button" className="icon-btn" onClick={() => go(-1)} aria-label="Previous card"><ChevronLeft size={18} /></button>
        <div className="flex gap-1.5">
          {CARDS.map((_, i) => (
            <span key={i} className="w-2 h-2 rounded-full" style={{ background: i === idx ? 'var(--accent)' : 'var(--surface-3)' }} />
          ))}
        </div>
        <button type="button" className="icon-btn" onClick={() => go(1)} aria-label="Next card"><ChevronRight size={18} /></button>
      </div>
      <button type="button" className="btn btn-block mt-4" onClick={() => navigate('settings/study')}>
        <GraduationCap size={15} /> Study Mode timer kholo
      </button>
      <p className="tiny mt-4 text-center">Phase 1 local deck hai — Phase 4 me Vani tumhare notes se cards banayegi.</p>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Images ─────────────────────────── */

export function ImagesTool() {
  const [seed, setSeed] = useState(7);
  const [paletteIdx, setPaletteIdx] = useState(0);
  const { data } = useApp();
  const palettes = useMemo(() => {
    const t = getTheme(data.settings.theme);
    return [
      t.orb,
      ['#ff6b6b', '#ffd93d', '#6bcb77'],
      ['#845ec2', '#d65db1', '#ff6f91'],
      ['#00c9a7', '#4d8076', '#c4f9e1'],
      ['#f72585', '#7209b7', '#3a0ca3'],
    ];
  }, [data.settings.theme]);
  const colors = palettes[paletteIdx % palettes.length];

  const shapes = useMemo(() => {
    let s = seed * 7919 + 13;
    const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
    return Array.from({ length: 7 }, (_, i) => ({
      cx: 40 + rnd() * 220,
      cy: 40 + rnd() * 160,
      r: 36 + rnd() * 64,
      color: colors[i % colors.length],
      opacity: 0.45 + rnd() * 0.45,
    }));
  }, [seed, colors]);

  return (
    <ToolScaffold title="Images" icon={<ImageIcon size={17} />}>
      <div className="card p-2.5">
        <svg viewBox="0 0 300 300" style={{ width: '100%', display: 'block', borderRadius: 14, background: 'var(--surface-2)' }} role="img" aria-label="Generated abstract art">
          <defs>
            <filter id="blur-art"><feGaussianBlur stdDeviation="22" /></filter>
          </defs>
          <rect width="300" height="300" fill="var(--surface-2)" />
          <g filter="url(#blur-art)">
            {shapes.map((sh, i) => (
              <circle key={i} cx={sh.cx} cy={sh.cy} r={sh.r} fill={sh.color} opacity={sh.opacity} />
            ))}
          </g>
          <circle cx="150" cy="150" r="58" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
          <circle cx="150" cy="150" r="34" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
        </svg>
      </div>
      <div className="flex items-center justify-between mt-3">
        <span className="tiny font-mono">seed #{seed}</span>
        <div className="flex gap-2">
          <button type="button" className="btn btn-sm" onClick={() => setPaletteIdx((i) => i + 1)}>Palette</button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setSeed((s) => s + 1)}><Sparkles size={14} /> Naya banao</button>
        </div>
      </div>
      <div className="card mt-4 flex items-start gap-3">
        <span className="row-icon"><ImageIcon size={17} /></span>
        <div>
          <div className="font-semibold text-[0.92rem]">Procedural art</div>
          <p className="sub mt-1">Phase 1 me ye local generator hai. Phase 4 me Vani image agent real image model ko prompt bhejega.</p>
        </div>
      </div>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Code Lab ─────────────────────────── */

const DEFAULT_SNIPPET = `// Vani Code Lab — JavaScript chalao
const nums = [3, 7, 1, 9, 4];
const sorted = [...nums].sort((a, b) => a - b);
return {
  sorted,
  sum: nums.reduce((a, b) => a + b, 0),
  max: Math.max(...nums),
};`;

export function CodeTool() {
  const [code, setCode] = useState(DEFAULT_SNIPPET);
  const [output, setOutput] = useState('// Output yahan aayega');
  const [error, setError] = useState('');

  const run = () => {
    setError('');
    const logs: string[] = [];
    try {
      const fn = new Function('console', code);
      const result = fn({
        log: (...args: unknown[]) => logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a, null, 2))).join(' ')),
      });
      const parts: string[] = [];
      if (logs.length) parts.push(...logs);
      if (result !== undefined) parts.push(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
      setOutput(parts.join('\n') || '// Koi output nahi');
    } catch (e) {
      setOutput('');
      setError(e instanceof Error ? `${e.name}: ${e.message}` : String(e));
    }
  };

  return (
    <ToolScaffold title="Code Lab" icon={<Code2 size={17} />}>
      <p className="sub mb-3">Local JS scratchpad (runs only when you tap Run, inside this WebView — do not paste untrusted code). `return` se final value aayegi.</p>
      <textarea
        className="textarea font-mono text-[0.8rem]"
        style={{ minHeight: 210 }}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        spellCheck={false}
        aria-label="JavaScript code"
      />
      <button type="button" className="btn btn-primary btn-block mt-3" onClick={run}><Play size={16} /> Run</button>
      <div className="card mt-3" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', minHeight: 84 }}>
        <div className="eyebrow mb-2" style={{ fontFamily: 'var(--font-ui)' }}>Output</div>
        {error ? <div className="danger whitespace-pre-wrap">{error}</div> : <div className="whitespace-pre-wrap">{output}</div>}
      </div>
    </ToolScaffold>
  );
}

/* ─────────────────────────── PC Relay ─────────────────────────── */

export function RelayTool() {
  const [pairCode] = useState(() => String(100000 + Math.floor(Math.random() * 899999)));
  const [code, setCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const connect = () => {
    if (code.trim().length < 6 || status !== 'idle') return;
    setStatus('connecting');
    timer.current = window.setTimeout(() => setStatus('connected'), 900);
  };

  return (
    <ToolScaffold title="PC Relay" icon={<MonitorSmartphone size={17} />}>
      <div className="card text-center py-6">
        <div className="eyebrow">Is phone ka pair code</div>
        <div className="font-mono font-bold tracking-[0.3em] text-[2rem] mt-2 accent">{pairCode}</div>
        <p className="sub mt-2">Desktop companion app me ye code daalo — ya neeche PC ka code likho.</p>
        <button type="button" className="btn btn-sm mt-3" onClick={() => navigator.clipboard?.writeText(pairCode).catch(() => undefined)}>
          <Copy size={14} /> Copy
        </button>
      </div>

      <div className="card mt-3">
        <div className="eyebrow mb-2">PC ka code</div>
        <div className="flex gap-2">
          <input
            className="input font-mono"
            placeholder="6-digit code"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            aria-label="PC pair code"
          />
          <button type="button" className="btn btn-primary" onClick={connect} disabled={code.length < 6 || status !== 'idle'}>Connect</button>
        </div>
        <div className="mt-3 text-[0.86rem] flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: status === 'connected' ? 'var(--ok)' : status === 'connecting' ? 'var(--warn)' : 'var(--faint)' }} />
          {status === 'idle' && 'Not connected'}
          {status === 'connecting' && 'Handshake ho raha hai…'}
          {status === 'connected' && 'Connected (demo) — files share kar sakte ho'}
        </div>
      </div>

      <div className="list mt-4">
        {['Clipboard sync', 'File drop', 'Open link on phone'].map((f) => (
          <div key={f} className="list-row" style={{ cursor: 'default' }}>
            <span className="row-body"><span className="row-title">{f}</span><span className="row-sub">Phase 4 me desktop bridge ke saath</span></span>
            <span className="pill">Soon</span>
          </div>
        ))}
      </div>
    </ToolScaffold>
  );
}
