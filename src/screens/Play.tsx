import { useState } from 'react';
import {
  BookOpen, Bot, Braces, BrainCircuit, Camera, ChessKnight, CircleDot, Code2, Dices, ExternalLink, FileText, Gamepad2, Globe,
  GraduationCap, Grid3x3, Image as ImageIcon, Languages, LineChart, MonitorSmartphone, Paintbrush, Search, Target, Terminal, TrendingUp, Worm,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Section, Segmented, TopBar } from '../ui/kit';

type Tab = 'games' | 'tools';

const GAMES = [
  { id: 'chess', name: 'Chess', blurb: 'Two-player demo board with legal moves', icon: ChessKnight, tint: 'var(--accent)' },
  { id: 'snake', name: 'Snake', blurb: 'Classic snake, fully playable', icon: Worm, tint: 'var(--ok)' },
  { id: 'ludo', name: 'Ludo', blurb: '4-player dice race, demo tokens', icon: Dices, tint: 'var(--warn)' },
  { id: 'carrom', name: 'Carrom', blurb: 'Board + striker, flick to scatter', icon: CircleDot, tint: 'var(--danger)' },
];

const TOOLS = [
  { id: 'terminal', name: 'Terminal', blurb: 'Local shell-style playground for Vani commands', icon: Terminal },
  { id: 'market', name: 'Market Watch', blurb: 'Mock indices, gold and crypto tickers', icon: LineChart },
  { id: 'browser', name: 'Browser', blurb: 'In-app reader with a simulated web search', icon: Globe },
  { id: 'study', name: 'Study', blurb: 'Flip flashcards and track revision streaks', icon: GraduationCap },
  { id: 'images', name: 'Images', blurb: 'Procedural art studio (no network needed)', icon: ImageIcon },
  { id: 'code', name: 'Code Lab', blurb: 'Tiny JS scratchpad for quick experiments', icon: Code2 },
  { id: 'relay', name: 'PC Relay', blurb: 'Pair-code handshake mock for desktop bridge', icon: MonitorSmartphone },
  { id: 'rag', name: 'RAG Knowledge', blurb: 'Local docs, citations aur offline semantic search', icon: BookOpen },
  { id: 'translate', name: 'Translate', blurb: 'Hindi, Hinglish aur English translator + phrasebook', icon: Languages },
  { id: 'ocr', name: 'Camera & OCR', blurb: 'Photo se text extract (BYOK vision) → RAG save', icon: Camera },
  { id: 'files', name: 'Files & Notes', blurb: 'Offline markdown notes + one-tap RAG index', icon: FileText },
  { id: 'whiteboard', name: 'Whiteboard', blurb: 'Draw, erase, notes me SVG save ya RAG me index karo', icon: Paintbrush },
  { id: 'reports', name: 'Group Reports', blurb: 'WhatsApp group templates — placeholders, live preview, confirm before send', icon: FileText },
];

export function PlayHub() {
  const { data, navigate } = useApp();
  const [tab, setTab] = useState<Tab>('games');
  const enabledAgents = Object.values(data.agents).filter(Boolean).length;

  return (
    <div className="screen screen-with-nav">
      <header className="topbar">
        <div className="icon-btn" style={{ pointerEvents: 'none' }}>
          <Gamepad2 size={18} className="accent" />
        </div>
        <div className="topbar-title">
          <div className="text-[1.05rem] font-bold leading-tight">Play &amp; Tools</div>
          <div className="tiny font-normal">{GAMES.length} games · {TOOLS.length} tools · {enabledAgents} agents on</div>
        </div>
        <button type="button" className="icon-btn" onClick={() => navigate('settings/agents')} aria-label="Sub-agents">
          <BrainCircuit size={18} />
        </button>
      </header>

      <Segmented<Tab>
        options={[{ id: 'games', label: 'Games' }, { id: 'tools', label: 'Tools' }]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'games' ? (
        <>
          <Section title="Aaj kya khelna hai?" hint="Sab kuch local chalta hai — internet ki zarurat nahi">
            <div className="grid grid-cols-2 gap-3">
              {GAMES.map((g) => {
                const Icon = g.icon;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className="card text-left flex flex-col gap-2 active:scale-[0.98] transition-transform"
                    onClick={() => navigate(`play/${g.id}`)}
                    style={{ cursor: 'pointer' }}
                  >
                    <span className="w-11 h-11 rounded-2xl grid place-items-center" style={{ background: 'var(--accent-soft)', color: g.tint }}>
                      <Icon size={22} />
                    </span>
                    <span>
                      <span className="block font-bold text-[0.98rem]">{g.name}</span>
                      <span className="block tiny mt-0.5 leading-snug">{g.blurb}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </Section>
          <Section title="Vani ke saath khelo" hint="Phase 4 me Vani bolkar chaal batayegi">
            <div className="card flex items-start gap-3">
              <span className="row-icon"><Bot size={18} /></span>
              <div className="min-w-0">
                <div className="font-semibold text-[0.92rem]">Bolke khelo</div>
                <p className="sub mt-1">“Vani, chess me ghoda e4 pe le jao.” Voice se game control Phase 4 me aayega — tab tak tap karke khelo.</p>
              </div>
            </div>
          </Section>
        </>
      ) : (
        <>
          <Section title="Kaam ke tools" hint="UI-first phase: sab interactive but local/demo">
            <div className="list">
              {TOOLS.map((t) => {
                const Icon = t.icon;
                return (
                  <button key={t.id} type="button" className="list-row" onClick={() => navigate(`tools/${t.id}`)}>
                    <span className="row-icon"><Icon size={18} /></span>
                    <span className="row-body">
                      <span className="row-title">{t.name}</span>
                      <span className="row-sub">{t.blurb}</span>
                    </span>
                    <ExternalLink size={15} className="muted" />
                  </button>
                );
              })}
            </div>
          </Section>
          <Section title="Smart agents">
            <button type="button" className="card flex items-center gap-3 w-full text-left" onClick={() => navigate('settings/agents')} style={{ cursor: 'pointer' }}>
              <span className="row-icon"><Target size={18} /></span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-[0.92rem]">Sub-agents manage karo</span>
                <span className="block tiny mt-0.5">{enabledAgents} of {Object.keys(data.agents).length} enabled · {Object.keys(data.agents).length} specialist agents</span>
              </span>
              <ExternalLink size={15} className="muted" />
            </button>
          </Section>
        </>
      )}
    </div>
  );
}

export function ToolScaffold({
  title,
  icon,
  children,
  right,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="screen flex flex-col">
      <TopBar
        title={title}
        right={right ?? <span className="icon-btn" style={{ pointerEvents: 'none' }}>{icon}</span>}
      />
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </div>
  );
}

export const GAME_ICONS = { Search, TrendingUp, Grid3x3, Braces, Camera };
