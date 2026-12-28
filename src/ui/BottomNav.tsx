import { Gamepad2, House, MessageCircle, Settings2 } from 'lucide-react';
import { useApp, type TabId } from '../store/AppStore';

const TABS: { id: TabId; label: string; icon: typeof House; path: string }[] = [
  { id: 'home', label: 'Home', icon: House, path: 'home' },
  { id: 'chat', label: 'Chat', icon: MessageCircle, path: 'chat' },
  { id: 'play', label: 'Play', icon: Gamepad2, path: 'play' },
  { id: 'settings', label: 'Settings', icon: Settings2, path: 'settings' },
];

export function BottomNav() {
  const { tab, navigate } = useApp();
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {TABS.map((t) => {
        const Icon = t.icon;
        const active = tab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            className="nav-item"
            data-active={active}
            aria-current={active ? 'page' : undefined}
            onClick={() => { if (!active) navigate(t.path); }}
          >
            <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
            <span>{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
