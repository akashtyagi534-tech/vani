import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Copy, History, MessageSquarePlus, RotateCcw, Sparkles, Square, Trash2, Volume2, X,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Sheet } from '../ui/kit';
import { dummyReply, makeId } from '../store/state';

const SUGGESTIONS = [
  'Aaj ka plan banao',
  'Ek chhoti si kahani sunao',
  'Mujhe yaad dilao',
  'Mausam kaisa hai?',
];

export function ChatScreen() {
  const { data, dispatch, navigate } = useApp();
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingReply, setPendingReply] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const active = useMemo(
    () => data.conversations.find((c) => c.id === data.activeConversationId) ?? data.conversations[0] ?? null,
    [data.conversations, data.activeConversationId],
  );
  const messages = active?.messages ?? [];
  const last = messages[messages.length - 1];
  const waiting = last?.role === 'user';
  const activeId = active?.id ?? null;
  const lastId = last?.id ?? null;
  const lastRole = last?.role ?? null;
  const lastText = last?.text ?? '';

  // Local dummy reply: when the newest message is from the user, answer after a short pause.
  useEffect(() => {
    if (!activeId || lastRole !== 'user' || !lastId) {
      setPendingReply(false);
      return;
    }
    setPendingReply(true);
    const convId = activeId;
    const timer = window.setTimeout(() => {
      setPendingReply(false);
      dispatch({
        type: 'ADD_MESSAGE',
        conversationId: convId,
        message: { id: makeId('msg'), role: 'vani', text: dummyReply(lastText), ts: Date.now() },
      });
    }, 950);
    return () => window.clearTimeout(timer);
  }, [activeId, lastId, lastRole, lastText, dispatch]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, pendingReply]);

  useEffect(() => {
    return () => {
      if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
    };
  }, []);

  const ensureConversation = (): string => {
    if (active) return active.id;
    const id = makeId('conv');
    dispatch({ type: 'NEW_CONVERSATION', id, now: Date.now() });
    return id;
  };

  const send = (text?: string) => {
    const value = (text ?? draft).trim();
    if (!value || waiting) return;
    const convId = ensureConversation();
    dispatch({
      type: 'ADD_MESSAGE',
      conversationId: convId,
      message: { id: makeId('msg'), role: 'user', text: value, ts: Date.now() },
    });
    setDraft('');
  };

  const newChat = () => {
    const id = makeId('conv');
    dispatch({ type: 'NEW_CONVERSATION', id, now: Date.now() });
    setHistoryOpen(false);
    setDraft('');
  };

  const speak = (id: string, text: string) => {
    if (typeof speechSynthesis === 'undefined') return;
    if (speakingId === id) {
      speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'hi-IN';
    u.rate = data.settings.ttsRate;
    u.pitch = data.settings.pitch;
    u.onend = () => setSpeakingId((cur) => (cur === id ? null : cur));
    u.onerror = () => setSpeakingId((cur) => (cur === id ? null : cur));
    speechSynthesis.speak(u);
    setSpeakingId(id);
  };

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1400);
    } catch {
      /* clipboard unavailable */
    }
  };

  const regenerate = () => {
    if (!active) return;
    const kept = [...active.messages];
    while (kept.length && kept[kept.length - 1].role === 'vani') kept.pop();
    const lastUser = [...kept].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    // Remove the last exchange; the reply effect will generate a fresh local answer.
    const withoutLastUser = kept.slice(0, -1);
    const convId = active.id;
    dispatch({ type: 'CLEAR_CONVERSATION', id: convId });
    for (const m of withoutLastUser) dispatch({ type: 'ADD_MESSAGE', conversationId: convId, message: m });
    dispatch({
      type: 'ADD_MESSAGE',
      conversationId: convId,
      message: { ...lastUser, id: `${lastUser.id}-r${Date.now().toString(36)}`, ts: Date.now() },
    });
  };

  const composerDisabled = waiting || pendingReply;

  return (
    <div className="screen screen-with-nav flex flex-col" style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-bottom) + 92px)' }}>
      <header className="topbar">
        <div className="icon-btn" style={{ pointerEvents: 'none' }}>
          <MessageSquarePlus size={18} className="accent" />
        </div>
        <div className="topbar-title">
          <div className="text-[1.05rem] font-bold leading-tight">Baat-cheet</div>
          <div className="tiny font-normal">{active ? `${messages.length} messages` : 'Nayi baat'}</div>
        </div>
        <button type="button" className="icon-btn" onClick={() => setHistoryOpen(true)} aria-label="Chat history">
          <History size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={newChat} aria-label="New chat">
          <MessageSquarePlus size={18} />
        </button>
        {messages.length > 0 && (
          <button type="button" className="icon-btn" onClick={() => setClearOpen(true)} aria-label="Clear chat">
            <Trash2 size={17} />
          </button>
        )}
      </header>

      {messages.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-10">
          <div className="w-16 h-16 rounded-2xl grid place-items-center mb-4" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Sparkles size={28} />
          </div>
          <h2 className="h2">Kya poochna hai?</h2>
          <p className="sub mt-1.5 max-w-[30ch]">Likho ya bol do. Filhaal demo replies chal rahe hain — Settings → Brain me key daal do to asli jawab aayenge.</p>
          <div className="flex flex-wrap justify-center gap-2 mt-5">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-1 flex-1">
          {messages.map((m) => {
            const isUser = m.role === 'user';
            return (
              <div key={m.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className="max-w-[84%] px-3.5 py-2.5 text-[0.92rem] leading-relaxed"
                  style={
                    isUser
                      ? { background: 'var(--accent)', color: 'var(--accent-ink)', borderRadius: '18px 18px 6px 18px', fontWeight: 500 }
                      : { background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: '18px 18px 18px 6px' }
                  }
                >
                  {!isUser && (
                    <div className="mono-label mb-1" style={{ color: 'var(--accent)' }}>VANI</div>
                  )}
                  <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</span>
                </div>
                {!isUser && (
                  <div className="flex items-center gap-1 mt-1.5 pl-1">
                    <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 9px' }} onClick={() => copy(m.id, m.text)}>
                      <Copy size={13} /> {copiedId === m.id ? 'Copied' : 'Copy'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 9px' }} onClick={() => speak(m.id, m.text)}>
                      {speakingId === m.id ? <Square size={12} /> : <Volume2 size={13} />} {speakingId === m.id ? 'Stop' : 'Suno'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {waiting && (
            <div className="flex flex-col items-start">
              <div className="px-4 py-3 flex items-center gap-1.5" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '18px 18px 18px 6px' }}>
                <span className="mono-label mr-1" style={{ color: 'var(--accent)' }}>VANI</span>
                {[0, 1, 2].map((i) => (
                  <span key={i} className="w-1.5 h-1.5 rounded-full pulse" style={{ background: 'var(--accent)', animationDelay: `${i * 0.18}s` }} />
                ))}
              </div>
            </div>
          )}

          {!waiting && last?.role === 'vani' && (
            <div className="flex items-center gap-1 pl-1">
              <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 9px' }} onClick={regenerate}>
                <RotateCcw size={13} /> Dobara bolo
              </button>
            </div>
          )}

          {!waiting && last?.role === 'vani' && (
            <div className="flex flex-wrap gap-2 mt-1">
              {SUGGESTIONS.slice(0, 3).map((s) => (
                <button key={s} type="button" className="chip" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      {/* composer pinned above bottom nav */}
      <form
        className="fixed left-0 right-0 z-20 flex justify-center px-3 pointer-events-none"
        style={{ bottom: 'calc(var(--nav-h) + var(--safe-bottom) + 18px)' }}
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        <div className="w-full max-w-[560px] px-[18px] pointer-events-auto">
          <div className="flex items-center gap-2 card" style={{ padding: 6, borderRadius: 18 }}>
            <input
              className="flex-1 bg-transparent outline-none px-2.5 text-[0.94rem] min-w-0"
              style={{ color: 'var(--text)', height: 40, border: 0 }}
              placeholder={waiting ? 'Vani likh rahi hai…' : 'Message likho…'}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Message"
              enterKeyHint="send"
            />
            <button
              type="submit"
              disabled={!draft.trim() || composerDisabled}
              className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
              style={{
                background: draft.trim() && !composerDisabled ? 'var(--accent)' : 'var(--surface-3)',
                color: draft.trim() && !composerDisabled ? 'var(--accent-ink)' : 'var(--faint)',
                border: 0, cursor: 'pointer',
              }}
              aria-label="Send"
            >
              <ArrowUp size={19} />
            </button>
          </div>
        </div>
      </form>

      {/* history sheet */}
      <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title="Purani baatein">
        {data.conversations.length === 0 ? (
          <p className="sub">Abhi koi chat nahi hai.</p>
        ) : (
          <div className="grid gap-2">
            {data.conversations.map((c) => (
              <div
                key={c.id}
                className="card card-tight flex items-center gap-3"
                style={{ borderColor: c.id === data.activeConversationId ? 'var(--accent)' : undefined, cursor: 'pointer' }}
                onClick={() => { dispatch({ type: 'SELECT_CONVERSATION', id: c.id }); setHistoryOpen(false); }}
              >
                <div className="flex-1 min-w-0">
                  <div className="text-[0.9rem] font-semibold truncate">{c.title || 'Nayi baat'}</div>
                  <div className="tiny">{c.messages.length} messages · {new Date(c.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 34, height: 34 }}
                  aria-label="Delete chat"
                  onClick={(e) => { e.stopPropagation(); dispatch({ type: 'DELETE_CONVERSATION', id: c.id }); }}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
        <button type="button" className="btn btn-primary btn-block mt-4" onClick={newChat}>
          <MessageSquarePlus size={17} /> Nayi baat shuru karo
        </button>
        <button type="button" className="btn btn-ghost btn-block mt-2" onClick={() => { setHistoryOpen(false); navigate('settings/brain'); }}>
          API key setup karo → Settings → Brain
        </button>
      </Sheet>

      <Sheet open={clearOpen} onClose={() => setClearOpen(false)} title="Chat clear karni hai?">
        <p className="sub">Is chat ke saare messages hat jayenge. Doosri chats waisi hi rahengi.</p>
        <div className="flex gap-2 mt-4">
          <button type="button" className="btn flex-1" onClick={() => setClearOpen(false)}>Rehne do</button>
          <button
            type="button"
            className="btn btn-danger flex-1"
            onClick={() => {
              if (active) dispatch({ type: 'CLEAR_CONVERSATION', id: active.id });
              setClearOpen(false);
            }}
          >
            <Trash2 size={16} /> Clear karo
          </button>
        </div>
      </Sheet>
    </div>
  );
}
