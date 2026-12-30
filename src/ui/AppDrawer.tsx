import { useMemo, useState } from 'react';
import {
  Accessibility, Activity, Bell, BookOpen, Box, Camera, Clapperboard, Code2, Cpu, FileLock2, FileText, Gamepad2, Globe,
  GraduationCap, Home, Info, Layers, LineChart, MessageCircle, MessageSquare, MonitorSmartphone, Music2, Package, Paintbrush, Search,
  Settings2, ShieldAlert, Sparkles, Terminal, Volume2, Workflow, X,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Logo } from './kit';

type DrawerItem = {
  label: string;
  route: string;
  icon: typeof Home;
  group: 'ultra' | 'work' | 'system' | 'more';
};

const ITEMS: DrawerItem[] = [
  // 10 Unified Vani Ultra Destinations
  { label: 'Home', route: 'home', icon: Home, group: 'ultra' },
  { label: 'AI Chat', route: 'chat', icon: MessageCircle, group: 'ultra' },
  { label: 'Voice Studio', route: 'voice-studio', icon: Volume2, group: 'ultra' },
  { label: 'Maya Skills', route: 'settings/skills', icon: Layers, group: 'ultra' },
  { label: 'Plugin Marketplace', route: 'settings/plugins', icon: Package, group: 'ultra' },
  { label: 'Knowledge Brain', route: 'tools/rag', icon: BookOpen, group: 'ultra' },
  { label: 'Marketing Studio', route: 'marketing', icon: Clapperboard, group: 'ultra' },
  { label: 'Automation Center', route: 'automation', icon: Workflow, group: 'ultra' },
  { label: 'Avatar / HUD', route: 'avatar', icon: Box, group: 'ultra' },
  { label: 'Settings', route: 'settings', icon: Settings2, group: 'ultra' },

  { label: 'Persona', route: 'settings/persona', icon: Sparkles, group: 'work' },
  { label: 'Ultra Features', route: 'settings/ultra', icon: Cpu, group: 'work' },
  { label: 'Markets', route: 'tools/market', icon: LineChart, group: 'work' },
  { label: 'Meri photos (OCR)', route: 'scan', icon: Camera, group: 'work' },
  { label: 'Vibes — music mood', route: 'vibes', icon: Music2, group: 'work' },
  { label: 'Whiteboard', route: 'tools/whiteboard', icon: Paintbrush, group: 'work' },
  { label: 'Group Reports', route: 'tools/reports', icon: FileText, group: 'work' },
  { label: 'Study Mode', route: 'settings/study', icon: GraduationCap, group: 'work' },
  { label: 'Website / Coding', route: 'tools/code', icon: Code2, group: 'work' },
  { label: 'Terminal', route: 'tools/terminal', icon: Terminal, group: 'work' },
  { label: 'Games with Vani', route: 'play', icon: Gamepad2, group: 'work' },

  { label: 'Browser', route: 'tools/browser', icon: Globe, group: 'system' },
  { label: 'Hey Vani Studio', route: 'wakeword-studio', icon: Volume2, group: 'system' },
  { label: 'Accessibility & Macros', route: 'settings/macros', icon: Accessibility, group: 'system' },
  { label: 'Messages & Auto-Reply', route: 'settings/messages', icon: MessageSquare, group: 'system' },
  { label: 'Voice Models & DSP', route: 'settings/models', icon: Cpu, group: 'system' },
  { label: 'Vani ke rules', route: 'settings/security', icon: ShieldAlert, group: 'system' },
  { label: 'PC ↔ Phone', route: 'tools/relay', icon: MonitorSmartphone, group: 'system' },

  { label: 'System Status', route: 'settings/status', icon: Activity, group: 'more' },
  { label: 'Privacy Policy', route: 'settings/privacy', icon: FileLock2, group: 'more' },
  { label: 'About', route: 'settings/about', icon: Info, group: 'more' },
  { label: 'Notifications', route: 'notifications', icon: Bell, group: 'more' },
];

const GROUP_LABEL: Record<DrawerItem['group'], string> = {
  ultra: '',
  work: 'KAAM-KAAJ',
  system: 'SYSTEM',
  more: 'AUR',
};

export function AppDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { navigate } = useApp();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ITEMS.filter((it) => !q || it.label.toLowerCase().includes(q));
  }, [query]);

  if (!open) return null;

  const go = (route: string) => {
    onClose();
    navigate(route);
  };

  return (
    <div className="drawer-scrim" onClick={onClose} role="dialog" aria-modal="true" aria-label="Vani menu">
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="drawer-logo"><Logo size={30} /></span>
            <div className="min-w-0">
              <div className="drawer-name">Vani</div>
              <div className="tiny truncate">by akashtyagi534-tech</div>
            </div>
          </div>
          <button type="button" className="icon-btn icon-btn-sm drawer-close" onClick={onClose} aria-label="Close menu">
            <X size={16} />
          </button>
        </div>

        <div className="relative mb-3.5">
          <Search size={16} className="muted" style={{ position: 'absolute', left: 15, top: 14 }} />
          <input
            className="input drawer-search"
            style={{ paddingLeft: 40, height: 46, fontSize: '0.9rem' }}
            placeholder="Settings me dhundo"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {(['ultra', 'work', 'system', 'more'] as const).map((g) => {
          const rows = filtered.filter((it) => it.group === g);
          if (!rows.length) return null;
          return (
            <div key={g} className={g === 'ultra' ? 'mb-4' : 'mb-3'}>
              {GROUP_LABEL[g] && (
                <div className="drawer-group tiny font-bold px-2 mb-2" style={{ letterSpacing: '0.1em' }}>
                  {GROUP_LABEL[g]}
                </div>
              )}
              {rows.map((it) => {
                const Icon = it.icon;
                return (
                  <button key={it.route + it.label} type="button" className="drawer-item" onClick={() => go(it.route)}>
                    <Icon size={18} className="accent shrink-0" strokeWidth={2.1} />
                    <span className="truncate">{it.label}</span>
                  </button>
                );
              })}
            </div>
          );
        })}

        <div className="drawer-foot tiny text-center pt-2">v4.1.0 · Independent AI</div>
      </aside>
    </div>
  );
}
