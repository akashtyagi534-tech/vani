import { useEffect, useState } from 'react';
import { BookHeart, Home, MessageCircle, Mic, ScanLine, Square } from 'lucide-react';
import { useApp } from '../store/AppStore';

let pendingMicToggle = false;

/** Consumed by HomeScreen on mount when the center mic FAB was tapped from another tab. */
export function consumePendingMicToggle(): boolean {
  if (!pendingMicToggle) return false;
  pendingMicToggle = false;
  return true;
}

/** Keeps the persistent BottomNav mic FAB synced with live Home dictation state. */
export function emitMicListening(listening: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('vani:mic-state', { detail: listening }));
}

export function BottomNav({
  listening,
  onMicPress,
}: {
  listening?: boolean;
  onMicPress?: () => void;
}) {
  const { tab, navigate } = useApp();
  const [liveListening, setLiveListening] = useState(false);

  useEffect(() => {
    const onState = (ev: Event) => {
      setLiveListening(Boolean((ev as CustomEvent<boolean>).detail));
    };
    window.addEventListener('vani:mic-state', onState);
    return () => window.removeEventListener('vani:mic-state', onState);
  }, []);

  const activeListening = listening ?? liveListening;

  const handleMic = () => {
    if (onMicPress) {
      onMicPress();
      return;
    }
    if (tab === 'home') {
      window.dispatchEvent(new CustomEvent('vani:toggle-mic'));
      return;
    }
    pendingMicToggle = true;
    navigate('home');
  };

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      <button
        type="button"
        className="nav-item"
        data-active={tab === 'home'}
        aria-current={tab === 'home' ? 'page' : undefined}
        onClick={() => navigate('home')}
      >
        <Home size={20} strokeWidth={tab === 'home' ? 2.4 : 1.9} />
        <span>Home</span>
      </button>

      <button
        type="button"
        className="nav-item"
        data-active={tab === 'scan'}
        aria-current={tab === 'scan' ? 'page' : undefined}
        onClick={() => navigate('scan')}
      >
        <ScanLine size={20} strokeWidth={tab === 'scan' ? 2.4 : 1.9} />
        <span>Scan</span>
      </button>

      <div className="nav-mic-wrap">
        <button
          type="button"
          className="nav-mic-fab"
          data-live={activeListening}
          aria-label={activeListening ? 'Stop listening' : 'Speak to Vani'}
          onClick={handleMic}
        >
          {activeListening ? <Square size={20} fill="currentColor" /> : <Mic size={22} strokeWidth={2.2} />}
        </button>
      </div>

      <button
        type="button"
        className="nav-item"
        data-active={tab === 'yaadein'}
        aria-current={tab === 'yaadein' ? 'page' : undefined}
        onClick={() => navigate('yaadein')}
      >
        <BookHeart size={20} strokeWidth={tab === 'yaadein' ? 2.4 : 1.9} />
        <span>Yaadein</span>
      </button>

      <button
        type="button"
        className="nav-item"
        data-active={tab === 'chat'}
        aria-current={tab === 'chat' ? 'page' : undefined}
        onClick={() => navigate('chat')}
      >
        <MessageCircle size={20} strokeWidth={tab === 'chat' ? 2.4 : 1.9} />
        <span>Chat</span>
      </button>
    </nav>
  );
}
