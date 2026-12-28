import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleDot, Dices, RotateCcw } from 'lucide-react';
import { ToolScaffold } from '../Play';

/* ─────────────────────────── Chess ─────────────────────────── */

type Piece = { t: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; c: 'w' | 'b' };
type Board = (Piece | null)[];

const GLYPH: Record<string, string> = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
};

function initialBoard(): Board {
  const b: Board = Array(64).fill(null);
  const back: Piece['t'][] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let i = 0; i < 8; i++) {
    b[i] = { t: back[i], c: 'b' };
    b[8 + i] = { t: 'p', c: 'b' };
    b[48 + i] = { t: 'p', c: 'w' };
    b[56 + i] = { t: back[i], c: 'w' };
  }
  return b;
}

function pseudoMoves(board: Board, from: number, piece: Piece): number[] {
  const r = Math.floor(from / 8);
  const c = from % 8;
  const out: number[] = [];
  const at = (rr: number, cc: number) => (rr >= 0 && rr < 8 && cc >= 0 && cc < 8 ? board[rr * 8 + cc] : null);
  const push = (rr: number, cc: number) => {
    if (rr < 0 || rr > 7 || cc < 0 || cc > 7) return false;
    const target = at(rr, cc);
    if (!target) { out.push(rr * 8 + cc); return true; }
    if (target.c !== piece.c) out.push(rr * 8 + cc);
    return false;
  };
  const slide = (dr: number, dc: number) => {
    let rr = r + dr, cc = c + dc;
    while (push(rr, cc)) { rr += dr; cc += dc; }
  };
  if (piece.t === 'p') {
    const dir = piece.c === 'w' ? -1 : 1;
    const startRow = piece.c === 'w' ? 6 : 1;
    if (!at(r + dir, c)) {
      out.push((r + dir) * 8 + c);
      if (r === startRow && !at(r + 2 * dir, c)) out.push((r + 2 * dir) * 8 + c);
    }
    for (const dc of [-1, 1]) {
      const t = at(r + dir, c + dc);
      if (t && t.c !== piece.c) out.push((r + dir) * 8 + c + dc);
    }
  } else if (piece.t === 'n') {
    for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) push(r + dr, c + dc);
  } else if (piece.t === 'b') {
    slide(1, 1); slide(1, -1); slide(-1, 1); slide(-1, -1);
  } else if (piece.t === 'r') {
    slide(1, 0); slide(-1, 0); slide(0, 1); slide(0, -1);
  } else if (piece.t === 'q') {
    slide(1, 0); slide(-1, 0); slide(0, 1); slide(0, -1);
    slide(1, 1); slide(1, -1); slide(-1, 1); slide(-1, -1);
  } else {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) push(r + dr, c + dc);
  }
  return out;
}

export function ChessGame() {
  const [board, setBoard] = useState<Board>(initialBoard);
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [sel, setSel] = useState<number | null>(null);
  const [status, setStatus] = useState('White ki chaal — piece chuno');
  const [moves, setMoves] = useState(0);

  const legal = useMemo(() => {
    if (sel === null) return [] as number[];
    const p = board[sel];
    return p ? pseudoMoves(board, sel, p) : [];
  }, [board, sel]);

  const tap = (i: number) => {
    const p = board[i];
    if (sel !== null && legal.includes(i)) {
      const next = [...board];
      const captured = next[i];
      next[i] = next[sel!];
      next[sel!] = null;
      setBoard(next);
      setSel(null);
      setMoves((m) => m + 1);
      const nextTurn = turn === 'w' ? 'b' : 'w';
      setTurn(nextTurn);
      setStatus(`${nextTurn === 'w' ? 'White' : 'Black'} ki chaal${captured ? ' · piece captured' : ''}`);
      return;
    }
    if (p && p.c === turn) {
      setSel(i);
      setStatus(`${p.c === 'w' ? 'White' : 'Black'} ${p.t.toUpperCase()} chuna — move chuno`);
    } else {
      setSel(null);
    }
  };

  const reset = () => {
    setBoard(initialBoard());
    setTurn('w');
    setSel(null);
    setMoves(0);
    setStatus('White ki chaal — piece chuno');
  };

  return (
    <ToolScaffold title="Chess" icon={<CircleDot size={17} />}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="pill pill-accent">{turn === 'w' ? 'White ki turn' : 'Black ki turn'}</span>
        <span className="tiny">{moves} moves · basic rules demo</span>
        <button type="button" className="icon-btn" onClick={reset} aria-label="Reset board"><RotateCcw size={16} /></button>
      </div>
      <div className="card p-2.5">
        <div className="grid grid-cols-8 rounded-xl overflow-hidden" style={{ aspectRatio: '1 / 1' }}>
          {board.map((p, i) => {
            const r = Math.floor(i / 8), c = i % 8;
            const dark = (r + c) % 2 === 1;
            const isSel = sel === i;
            const isMove = legal.includes(i);
            return (
              <button
                key={i}
                type="button"
                onClick={() => tap(i)}
                aria-label={`Square ${String.fromCharCode(97 + c)}${8 - r}`}
                style={{
                  background: isSel ? 'var(--accent)' : dark ? 'color-mix(in srgb, var(--accent) 24%, var(--surface-3))' : 'color-mix(in srgb, var(--surface-2) 80%, var(--text) 6%)',
                  border: 0, position: 'relative', cursor: 'pointer', display: 'grid', placeItems: 'center',
                  fontSize: 'clamp(20px, 6.2vw, 34px)', lineHeight: 1,
                  color: p?.c === 'w' ? '#fff' : '#111',
                  textShadow: p?.c === 'w' ? '0 0 2px rgba(0,0,0,0.75), 0 1px 2px rgba(0,0,0,0.6)' : '0 1px 1px rgba(255,255,255,0.35)',
                }}
              >
                {isMove && <span className="absolute w-2.5 h-2.5 rounded-full" style={{ background: 'var(--accent)', opacity: p ? 0.85 : 0.6 }} />}
                {p && <span style={{ position: 'relative', zIndex: 1 }}>{GLYPH[`${p.c}${p.t}`]}</span>}
              </button>
            );
          })}
        </div>
      </div>
      <p className="sub mt-3 text-center">{status}</p>
      <p className="tiny mt-1 text-center">Check, castling aur en-passant Phase 4 me.</p>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Snake ─────────────────────────── */

const GRID = 17;

export function SnakeGame() {
  const [snake, setSnake] = useState<{ x: number; y: number }[]>([{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }]);
  const [food, setFood] = useState({ x: 12, y: 6 });
  const [running, setRunning] = useState(false);
  const [over, setOver] = useState(false);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem('vani.snake.best') || '0'); } catch { return 0; }
  });
  const dirRef = useRef({ x: 1, y: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  const turn = useCallback((x: number, y: number) => {
    const cur = dirRef.current;
    if (cur.x === -x && cur.y === -y) return;
    if (cur.x === x && cur.y === y) return;
    dirRef.current = { x, y };
    setRunning(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); turn(0, -1); }
      if (e.key === 'ArrowDown') { e.preventDefault(); turn(0, 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); turn(-1, 0); }
      if (e.key === 'ArrowRight') { e.preventDefault(); turn(1, 0); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [turn]);

  useEffect(() => {
    if (!running || over) return;
    const id = window.setInterval(() => {
      setSnake((prev) => {
        const head = prev[0];
        const d = dirRef.current;
        const nh = { x: head.x + d.x, y: head.y + d.y };
        if (nh.x < 0 || nh.y < 0 || nh.x >= GRID || nh.y >= GRID || prev.some((s) => s.x === nh.x && s.y === nh.y)) {
          setRunning(false);
          setOver(true);
          return prev;
        }
        const grew = nh.x === food.x && nh.y === food.y;
        const next = [nh, ...prev].slice(0, grew ? prev.length + 1 : prev.length);
        if (grew) {
          setScore((s) => {
            const ns = s + 1;
            if (ns > best) {
              setBest(ns);
              try { localStorage.setItem('vani.snake.best', String(ns)); } catch { /* ignore */ }
            }
            return ns;
          });
          let nf = nh;
          let guard = 0;
          while (next.some((s) => s.x === nf.x && s.y === nf.y) && guard++ < 200) {
            nf = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
          }
          setFood(nf);
        }
        return next;
      });
    }, 135);
    return () => window.clearInterval(id);
  }, [running, over, food, best]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const side = Math.min(rect.width || 320, 420);
    canvas.width = side * dpr;
    canvas.height = side * dpr;
    const cs = (side * dpr) / GRID;
    const css = getComputedStyle(document.documentElement);
    const accent = css.getPropertyValue('--accent').trim();
    const accent2 = css.getPropertyValue('--accent-2').trim();
    const surface = css.getPropertyValue('--surface').trim();
    const border = css.getPropertyValue('--border').trim();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? surface : 'rgba(255,255,255,0.028)';
        ctx.fillRect(x * cs, y * cs, cs, cs);
      }
    }
    // food
    ctx.fillStyle = 'var(--danger)';
    ctx.fillStyle = css.getPropertyValue('--danger').trim() || '#ff5c7a';
    ctx.beginPath();
    ctx.arc((food.x + 0.5) * cs, (food.y + 0.5) * cs, cs * 0.34, 0, Math.PI * 2);
    ctx.fill();
    // snake
    snake.forEach((s, i) => {
      const k = i / Math.max(1, snake.length - 1);
      ctx.fillStyle = i === 0 ? accent : accent2;
      ctx.globalAlpha = i === 0 ? 1 : 0.9 - k * 0.45;
      const pad = i === 0 ? cs * 0.08 : cs * 0.15;
      ctx.beginPath();
      ctx.roundRect(s.x * cs + pad, s.y * cs + pad, cs - pad * 2, cs - pad * 2, cs * 0.28);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.strokeStyle = border;
    ctx.strokeRect(0.5, 0.5, canvas.width - 1, canvas.height - 1);
  }, [snake, food]);

  const restart = () => {
    setSnake([{ x: 8, y: 8 }, { x: 7, y: 8 }, { x: 6, y: 8 }]);
    setFood({ x: 12, y: 6 });
    dirRef.current = { x: 1, y: 0 };
    setScore(0);
    setOver(false);
    setRunning(true);
  };

  return (
    <ToolScaffold title="Snake" icon={<CircleDot size={17} />}>
      <div className="flex items-center justify-between mb-3">
        <span className="pill pill-accent">Score {score}</span>
        <span className="pill">Best {best}</span>
        <button type="button" className="btn btn-sm" onClick={restart}><RotateCcw size={14} /> {over ? 'Phir se' : running ? 'Restart' : 'Start'}</button>
      </div>
      <div className="card p-2.5 flex justify-center">
        <canvas
          ref={canvasRef}
          style={{ width: '100%', maxWidth: 400, aspectRatio: '1 / 1', touchAction: 'none', borderRadius: 14 }}
          onTouchStart={(e) => { touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => {
            const start = touchRef.current;
            if (!start) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) < 16 && Math.abs(dy) < 16) return;
            if (Math.abs(dx) > Math.abs(dy)) turn(dx > 0 ? 1 : -1, 0);
            else turn(0, dy > 0 ? 1 : -1);
          }}
        />
      </div>
      {over && <p className="text-center mt-2 danger text-[0.86rem] font-semibold">Wall ya khud se takra gaye! Score: {score}</p>}
      {!running && !over && <p className="text-center mt-2 sub">Arrow keys, swipe ya neeche ke buttons se chalao.</p>}
      <div className="grid grid-cols-3 gap-2 mt-4 max-w-[220px] mx-auto">
        <span />
        <button type="button" className="btn" onClick={() => turn(0, -1)} aria-label="Up"><ChevronUp size={20} /></button>
        <span />
        <button type="button" className="btn" onClick={() => turn(-1, 0)} aria-label="Left"><ChevronLeft size={20} /></button>
        <button type="button" className="btn" onClick={() => turn(0, 1)} aria-label="Down"><ChevronDown size={20} /></button>
        <button type="button" className="btn" onClick={() => turn(1, 0)} aria-label="Right"><ChevronRight size={20} /></button>
      </div>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Ludo ─────────────────────────── */

type LudoColor = 'red' | 'green' | 'yellow' | 'blue';
const LUDO_COLORS: LudoColor[] = ['red', 'green', 'yellow', 'blue'];
const LUDO_HEX: Record<LudoColor, string> = { red: '#ef4444', green: '#22c55e', yellow: '#eab308', blue: '#3b82f6' };

function trackPoint(index: number): { x: number; y: number } {
  // 52-cell perimeter of a 15x15 board; returns col,row centers
  const path: [number, number][] = [];
  for (let x = 6; x <= 8; x++) path.push([x, 0]);
  for (let y = 1; y <= 5; y++) path.push([8, y]);
  path.push([9, 6]); path.push([10, 6]); path.push([11, 6]); path.push([12, 6]); path.push([13, 6]); path.push([14, 6]);
  for (let y = 7; y <= 8; y++) path.push([14, y]);
  for (let x = 13; x >= 9; x--) path.push([x, 8]);
  path.push([8, 9]); path.push([8, 10]); path.push([8, 11]); path.push([8, 12]); path.push([8, 13]); path.push([8, 14]);
  for (let x = 7; x >= 6; x--) path.push([x, 14]);
  for (let y = 13; y >= 9; y--) path.push([6, y]);
  path.push([5, 8]); path.push([4, 8]); path.push([3, 8]); path.push([2, 8]); path.push([1, 8]); path.push([0, 8]);
  for (let x = 0; x <= 5; x++) path.push([x, 6]);
  for (let y = 5; y >= 2; y--) path.push([0, y]);
  path.push([1, 1], [2, 1], [3, 1], [4, 1], [5, 1]);
  // trim to 52 meaningful cells
  const dedup: [number, number][] = [];
  for (const p of path) if (!dedup.some((q) => q[0] === p[0] && q[1] === p[1])) dedup.push(p);
  dedup.push([6, 1], [6, 2], [6, 3], [6, 4], [6, 5]);
  const final = dedup.slice(0, 52);
  while (final.length < 52) final.push(final[final.length % 12]);
  const p = final[((index % 52) + 52) % 52];
  return { x: p[0], y: p[1] };
}

export function LudoGame() {
  const [pos, setPos] = useState<Record<LudoColor, number[]>>({ red: [-1, -1, -1, -1], green: [-1, -1, -1, -1], yellow: [-1, -1, -1, -1], blue: [-1, -1, -1, -1] });
  const [turnIdx, setTurnIdx] = useState(0);
  const [dice, setDice] = useState<number | null>(null);
  const [msg, setMsg] = useState('Red ki turn — dice roll karo');
  const [rolling, setRolling] = useState(false);
  const color = LUDO_COLORS[turnIdx];

  const roll = () => {
    if (rolling) return;
    setRolling(true);
    let ticks = 0;
    const id = window.setInterval(() => {
      const d = 1 + Math.floor(Math.random() * 6);
      setDice(d);
      ticks++;
      if (ticks > 7) {
        window.clearInterval(id);
        setRolling(false);
        applyRoll(d, color);
      }
    }, 80);
  };

  const applyRoll = (d: number, col: LudoColor) => {
    setPos((prev) => {
      const arr = [...prev[col]];
      const homeIdx = arr.findIndex((v) => v === -1);
      let moved = false;
      if (d === 6 && homeIdx >= 0) { arr[homeIdx] = 0; moved = true; }
      else {
        let best = -1;
        for (let i = 0; i < arr.length; i++) if (arr[i] >= 0 && arr[i] < 51 && arr[i] > best) best = i;
        if (best >= 0) { arr[best] = Math.min(56, arr[best] + d); moved = true; }
        else if (homeIdx >= 0) { arr[homeIdx] = 0; moved = true; }
      }
      setMsg(moved ? `${col[0].toUpperCase() + col.slice(1)} ne ${d} chala — ${d === 6 ? 'token ghar se nikla' : 'token aage badha'}` : `${col}: koi move nahi`);
      return { ...prev, [col]: arr };
    });
    if (d !== 6) {
      setTurnIdx((i) => (i + 1) % 4);
      const next = LUDO_COLORS[(LUDO_COLORS.indexOf(col) + 1) % 4];
      setMsg((m) => `${m} · ab ${next} ki turn`);
    } else {
      setMsg((m) => `${m} · six mila, ${col} ko ek aur roll`);
    }
  };

  const reset = () => {
    setPos({ red: [-1, -1, -1, -1], green: [-1, -1, -1, -1], yellow: [-1, -1, -1, -1], blue: [-1, -1, -1, -1] });
    setTurnIdx(0); setDice(null); setMsg('Red ki turn — dice roll karo');
  };

  const offsets: Record<LudoColor, [number, number][]> = {
    red: [[2, 2], [4, 2], [2, 4], [4, 4]],
    green: [[10, 2], [12, 2], [10, 4], [12, 4]],
    yellow: [[10, 10], [12, 10], [10, 12], [12, 12]],
    blue: [[2, 10], [4, 10], [2, 12], [4, 12]],
  };
  const homeStart: Record<LudoColor, number> = { red: 0, green: 13, yellow: 26, blue: 39 };

  return (
    <ToolScaffold title="Ludo" icon={<Dices size={17} />}>
      <div className="flex items-center justify-between mb-3">
        <span className="pill" style={{ color: LUDO_HEX[color], borderColor: LUDO_HEX[color] }}>{color.toUpperCase()} ki turn</span>
        <span className="pill pill-accent"><Dices size={14} /> {dice ?? '–'}</span>
        <button type="button" className="icon-btn" onClick={reset} aria-label="Reset"><RotateCcw size={16} /></button>
      </div>
      <div className="card p-2.5">
        <svg viewBox="0 0 15 15" style={{ width: '100%', display: 'block', borderRadius: 14 }} role="img" aria-label="Ludo board">
          <rect width="15" height="15" fill="var(--surface-2)" />
          {Array.from({ length: 15 }).map((_, y) =>
            Array.from({ length: 15 }).map((__, x) => {
              const cross = (x >= 6 && x <= 8) || (y >= 6 && y <= 8);
              return <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={cross ? 'var(--surface)' : 'transparent'} stroke="var(--border)" strokeWidth="0.04" />;
            }),
          )}
          {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((c) => {
            const box: Record<LudoColor, [number, number]> = { red: [0, 0], green: [9, 0], yellow: [9, 9], blue: [0, 9] };
            const [bx, by] = box[c];
            return (
              <g key={c}>
                <rect x={bx + 0.2} y={by + 0.2} width="5.6" height="5.6" rx="1" fill={LUDO_HEX[c]} opacity="0.86" />
                <rect x={bx + 1.1} y={by + 1.1} width="3.8" height="3.8" rx="0.7" fill="var(--surface)" />
                <circle cx={bx + 3} cy={by + 3} r="1.15" fill={LUDO_HEX[c]} opacity="0.22" />
                <path d={`M7.5 6 L9 7.5 L7.5 9 L6 7.5 Z`} fill={c === 'red' ? LUDO_HEX.red : c === 'green' ? LUDO_HEX.green : c === 'yellow' ? LUDO_HEX.yellow : LUDO_HEX.blue} opacity="0.9" />
              </g>
            );
          })}
          {/* tokens */}
          {LUDO_COLORS.map((c) => pos[c].map((p, i) => {
            let x: number, y: number;
            if (p < 0) {
              [x, y] = offsets[c][i];
              x += 0.5; y += 0.5;
            } else {
              const pt = trackPoint(p + homeStart[c]);
              x = pt.x + 0.5; y = pt.y + 0.5;
            }
            return <circle key={`${c}-${i}`} cx={x} cy={y} r="0.36" fill={LUDO_HEX[c]} stroke="var(--bg)" strokeWidth="0.12" />;
          }))}
        </svg>
      </div>
      <p className="sub text-center mt-3">{msg}</p>
      <button type="button" className="btn btn-primary btn-block mt-3" onClick={roll} disabled={rolling}>
        <Dices size={18} /> {rolling ? 'Dice ghoom raha hai…' : 'Dice roll karo'}
      </button>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Carrom ─────────────────────────── */

type Coin = { id: number; x: number; y: number; queen?: boolean; white?: boolean };

function rackCoins(): Coin[] {
  const coins: Coin[] = [];
  const cx = 50, cy = 50;
  const r = 3.1;
  const spacing = 6.45;
  let id = 0;
  // queen in the middle, ring of 6, outer ring of 12
  coins.push({ id: id++, x: cx, y: cy, queen: true });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    coins.push({ id: id++, x: cx + Math.cos(a) * spacing, y: cy + Math.sin(a) * spacing, white: i % 2 === 0 });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    coins.push({ id: id++, x: cx + Math.cos(a) * spacing * 2, y: cy + Math.sin(a) * spacing * 2, white: i % 2 === 1 });
  }
  void r;
  return coins;
}

export function CarromGame() {
  const [coins, setCoins] = useState<Coin[]>(rackCoins);
  const [striker, setStriker] = useState({ x: 50, y: 83 });
  const [pocketed, setPocketed] = useState(0);
  const [aim, setAim] = useState(-90);
  const [msg, setMsg] = useState('Striker ko drag karo ya aim set karke flick maaro');
  const [flicks, setFlicks] = useState(0);

  const strike = () => {
    setFlicks((f) => f + 1);
    const rad = (aim * Math.PI) / 180;
    const dx = Math.cos(rad), dy = Math.sin(rad);
    let potted = 0;
    setCoins((prev) => prev.map((c) => {
      const rx = c.x - striker.x, ry = c.y - striker.y;
      const along = rx * dx + ry * dy;
      if (along <= 0) return c;
      const perp = Math.abs(rx * -dy + ry * dx);
      if (perp > 11.5) return c;
      const power = 9 + Math.random() * 8;
      let nx = c.x + dx * power + (Math.random() - 0.5) * 6;
      let ny = c.y + dy * power + (Math.random() - 0.5) * 6;
      nx = Math.max(7, Math.min(93, nx));
      ny = Math.max(7, Math.min(93, ny));
      // pocket check near corners / middle pockets
      const corners = [[7, 7], [93, 7], [7, 93], [93, 93], [50, 6], [50, 94], [6, 50], [94, 50]];
      if (corners.some(([px, py]) => Math.hypot(nx - px, ny - py) < 11)) {
        potted++;
        return { ...c, x: -20, y: -20 };
      }
      return { ...c, x: nx, y: ny };
    }));
    setPocketed((p) => p + potted);
    setMsg(potted ? `Shandaar! ${potted} coin pocket hua` : 'Flick laga par koi coin pocket nahi hua');
    setStriker((s) => ({ x: Math.min(82, Math.max(18, s.x + (Math.random() - 0.5) * 12)), y: 83 }));
  };

  const rerack = () => {
    setCoins(rackCoins());
    setStriker({ x: 50, y: 83 });
    setPocketed(0);
    setFlicks(0);
    setMsg('Nayi rack — striker drag karo aur flick maaro');
  };

  const remaining = coins.filter((c) => c.x > 0).length;

  return (
    <ToolScaffold title="Carrom" icon={<CircleDot size={17} />}>
      <div className="flex items-center justify-between mb-3">
        <span className="pill pill-accent">Pocketed {pocketed}</span>
        <span className="pill">{remaining} left</span>
        <button type="button" className="icon-btn" onClick={rerack} aria-label="Re-rack"><RotateCcw size={16} /></button>
      </div>
      <div className="card p-2.5">
        <svg viewBox="0 0 100 100" style={{ width: '100%', display: 'block', aspectRatio: '1 / 1', borderRadius: 14, touchAction: 'none' }} role="img" aria-label="Carrom board"
          onPointerMove={(e) => {
            if (e.buttons !== 1) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / rect.width) * 100;
            setStriker((s) => ({ ...s, x: Math.min(80, Math.max(20, x)) }));
          }}
        >
          <defs>
            <radialGradient id="carrom-board" cx="0.5" cy="0.45" r="0.7">
              <stop offset="0" stopColor="#d9a866" />
              <stop offset="1" stopColor="#8b5a2b" />
            </radialGradient>
          </defs>
          <rect x="2" y="2" width="96" height="96" rx="4" fill="#3b2412" />
          <rect x="6" y="6" width="88" height="88" rx="2" fill="url(#carrom-board)" />
          <rect x="10" y="10" width="80" height="80" fill="none" stroke="#5b3413" strokeWidth="0.6" opacity="0.7" />
          <circle cx="50" cy="50" r="15" fill="none" stroke="#5b3413" strokeWidth="0.5" opacity="0.55" />
          <circle cx="50" cy="50" r="4" fill="none" stroke="#5b3413" strokeWidth="0.4" opacity="0.55" />
          {[[7, 7], [93, 7], [7, 93], [93, 93], [50, 6], [50, 94], [6, 50], [94, 50]].map(([x, y], i) => (
            <g key={i}>
              <circle cx={x} cy={y} r="3.8" fill="#1c1008" />
              <circle cx={x} cy={y} r="3.8" fill="none" stroke="#70461f" strokeWidth="0.5" />
            </g>
          ))}
          {/* baseline arrows */}
          <line x1="22" y1="76" x2="78" y2="76" stroke="#5b3413" strokeWidth="0.5" opacity="0.5" />
          <line x1="22" y1="89" x2="78" y2="89" stroke="#5b3413" strokeWidth="0.5" opacity="0.5" />
          {/* coins */}
          {coins.filter((c) => c.x > 0).map((c) => (
            <g key={c.id}>
              <circle cx={c.x} cy={c.y} r="3.1" fill={c.queen ? '#d946ef' : c.white ? '#f5e6c8' : '#2b2b30'} stroke="#00000055" strokeWidth="0.35" />
              <circle cx={c.x} cy={c.y} r="1.9" fill="none" stroke={c.white || c.queen ? '#00000033' : '#ffffff30'} strokeWidth="0.35" />
            </g>
          ))}
          {/* striker */}
          <circle cx={striker.x} cy={striker.y} r="3.6" fill="#f8fafc" stroke="#334155" strokeWidth="0.6" />
          <circle cx={striker.x} cy={striker.y} r="1.6" fill="none" stroke="#94a3b8" strokeWidth="0.5" />
          {/* aim line */}
          <line
            x1={striker.x} y1={striker.y}
            x2={striker.x + Math.cos((aim * Math.PI) / 180) * 35}
            y2={striker.y + Math.sin((aim * Math.PI) / 180) * 35}
            stroke="var(--accent)" strokeWidth="0.8" strokeDasharray="2 1.5" opacity="0.85"
          />
          <circle cx={striker.x + Math.cos((aim * Math.PI) / 180) * 35} cy={striker.y + Math.sin((aim * Math.PI) / 180) * 35} r="1.2" fill="var(--accent)" />
        </svg>
      </div>
      <p className="sub text-center mt-3">{msg}</p>
      <div className="flex items-center gap-2 mt-3">
        <button type="button" className="btn btn-sm" onClick={() => setAim((a) => a - 8)} aria-label="Aim left"><ChevronLeft size={16} /></button>
        <div className="flex-1">
          <input type="range" className="slider" min={-160} max={-20} value={aim} onChange={(e) => setAim(Number(e.target.value))} aria-label="Aim angle" />
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setAim((a) => a + 8)} aria-label="Aim right"><ChevronRight size={16} /></button>
      </div>
      <button type="button" className="btn btn-primary btn-block mt-3" onClick={strike}>Flick maaro ({flicks})</button>
      <p className="tiny text-center mt-2">Board par finger drag karke striker ki position badlo. Demo physics hai.</p>
    </ToolScaffold>
  );
}
