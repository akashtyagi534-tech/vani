import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Check, ChevronDown, Copy, History, KeyRound, MessageSquarePlus, Mic, RotateCcw, Sparkles, Square, Trash2,
  TriangleAlert, Volume2, X,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Sheet } from '../ui/kit';
import { ModelPickerSheet } from '../ui/ModelPicker';
import { makeId, type ChatMessage, type ChatToolChip } from '../store/state';
import { PROVIDER_LABELS, resolveModel, type ProviderId } from '../lib/ai/catalog';
import type { ChatTurn } from '../lib/ai/client';
import { runChat } from '../lib/ai/agent';
import { missingKeyError, toAiError } from '../lib/ai/errors';
import {
  PERSONALITY_MODE_KEY,
  buildUnifiedCompanionPrompt,
  cleanPersonalityMode,
  getOfflineReply,
  getPersonalityModeMeta,
  resolveEffectiveProsody,
} from '../lib/personality/engine';
import {
  GF_MODE_ACTIVE_KEY,
  VOICE_MODE_BLOCKED_REPLY,
  isVoiceModeChangeBlocked,
} from '../lib/relationshipMode';
import { VOICE_NORMAL_PROFILE_KEY } from '../lib/voice/mayaVoices';
import { getDeviceBridge, getActiveToolsWithPlugins, nowPromptBlock, runTool, type ToolContext } from '../lib/tools';
import { buildSkillIndexPrompt } from '../lib/skills/engine';
import { LoaderCircle } from 'lucide-react';
import {
  SentenceStreamBuffer, enqueueSpeechChunk, finishSpeechQueue, idleTimeoutMs, resolveVoiceLang,
  runOfflineCommand, speakText, stopSpeaking as stopTtsPlayback, subscribeTts, useDictation, useTts,
  type Dictation,
} from '../lib/voice';

const SUGGESTIONS = [
  'Aaj ka plan banao',
  'Ek chhoti si kahani sunao',
  'Mujhe ek idea do',
  'Delhi ka mausam batao',
];

/** History sent to the model: real user turns and completed assistant answers only. */
function toTurns(messages: ChatMessage[]): ChatTurn[] {
  return messages
    .filter((m) => m.text.trim().length > 0 && !(m.role === 'vani' && (m.error || m.pending)))
    .map((m) => ({ role: m.role, text: m.text }));
}

export function ChatScreen() {
  const { data, dispatch, navigate, secretsReady } = useApp();
  const { settings, secrets } = data;
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [ttsNotice, setTtsNotice] = useState('');
  const [streamingConvId, setStreamingConvId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamRef = useRef<{ convId: string; msgId: string } | null>(null);
  const attemptedRef = useRef<Set<string>>(new Set());
  const noticeTimer = useRef<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const tts = useTts();
  const dictRef = useRef<Dictation | null>(null);
  const continuousRef = useRef(false);
  const continuousConvRef = useRef<string | null>(null);
  const awaitingTtsRef = useRef(false);
  const manualStopRef = useRef(false);

  const active = useMemo(
    () => data.conversations.find((c) => c.id === data.activeConversationId) ?? data.conversations[0] ?? null,
    [data.conversations, data.activeConversationId],
  );
  const messages = active?.messages ?? [];
  const last = messages[messages.length - 1];
  const activeId = active?.id ?? null;
  const lastId = last?.id ?? null;
  const lastRole = last?.role ?? null;
  const waiting = last?.role === 'vani' && last.pending === true;
  const anyStreaming = streamingConvId !== null;
  const provider = settings.provider;
  const resolvedModel = resolveModel(settings.models, provider);
  const activeKey = (secrets[provider] ?? '').trim();
  const voiceLang = resolveVoiceLang(data.values['voice.lang']);
  const preferOffline = Boolean(data.flags['voice.preferOfflineStt']);
  const idleMs = idleTimeoutMs(data.values['beh.voiceIdle']);
  const savedVoice = typeof data.values['voice.ttsVoice'] === 'string' ? data.values['voice.ttsVoice'] : '';
  const personalityMode = cleanPersonalityMode(data.values[PERSONALITY_MODE_KEY], data.values[GF_MODE_ACTIVE_KEY]);
  const personalityMeta = getPersonalityModeMeta(personalityMode);

  const flashTtsNotice = (text: string) => {
    setTtsNotice(text);
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setTtsNotice(''), 3200);
  };

  const clearContinuous = () => {
    continuousRef.current = false;
    continuousConvRef.current = null;
    awaitingTtsRef.current = false;
  };

  const stopSpeaking = () => {
    awaitingTtsRef.current = false;
    stopTtsPlayback();
  };

  const speakStart = (id: string, text: string) => {
    const prosody = resolveEffectiveProsody({
      mode: personalityMode,
      userPitch: settings.pitch,
      userRate: settings.ttsRate,
      profileId: data.values[VOICE_NORMAL_PROFILE_KEY],
    });
    void speakText({
      text,
      id,
      lang: voiceLang,
      rate: prosody.rate,
      pitch: prosody.pitch,
      voice: savedVoice || undefined,
    }).catch((err: unknown) => {
      awaitingTtsRef.current = false;
      const message = err instanceof Error && err.message ? err.message : 'Awaaz is device par shuru nahi ho payi.';
      flashTtsNotice(message);
      // TTS could not even start: do not leave a continuous-listening loop armed.
      continuousRef.current = false;
      continuousConvRef.current = null;
    });
  };

  const speak = (id: string, text: string) => {
    if (tts.speakingId === id) {
      stopSpeaking();
      return;
    }
    speakStart(id, text);
  };

  /** Schedule the next continuous-mode dictation after the current turn fully settles. */
  const scheduleListen = () => {
    window.setTimeout(() => {
      if (continuousRef.current) void dictRef.current?.start();
    }, 0);
  };

  const ensureConversation = (): string => {
    if (active) return active.id;
    const id = makeId('conv');
    dispatch({ type: 'NEW_CONVERSATION', id, now: Date.now() });
    return id;
  };

  const send = (text?: string, opts?: { fromVoice?: boolean }): boolean => {
    const value = (text ?? draft).trim();
    if (!value || waiting || anyStreaming) return false;
    const fromVoice = Boolean(opts?.fromVoice);
    if (!fromVoice) clearContinuous();
    const convId = ensureConversation();
    if (fromVoice) {
      continuousRef.current = settings.continuous;
      continuousConvRef.current = settings.continuous ? convId : null;
    }
    const msgId = makeId('msg');
    dispatch({
      type: 'ADD_MESSAGE',
      conversationId: convId,
      message: { id: msgId, role: 'user', text: value, ts: Date.now() },
    });
    setDraft('');
    return true;
  };

  const dict = useDictation({
    lang: voiceLang,
    preferOffline,
    idleTimeoutMs: idleMs,
    onFinal: (text) => {
      const clean = text.trim();
      const manual = manualStopRef.current;
      manualStopRef.current = false;
      if (!clean) return;
      if (settings.continuous && !manual) {
        // Continuous mode: send right away; the reply flow re-opens the mic afterwards.
        if (!send(clean, { fromVoice: true })) clearContinuous();
      } else {
        // Manual stop (or continuous off): put the transcript in the composer for review.
        setDraft((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
      }
    },
    onError: () => {
      manualStopRef.current = false;
      clearContinuous();
    },
  });
  dictRef.current = dict;

  const toggleMic = () => {
    if (dict.listening) {
      manualStopRef.current = true;
      clearContinuous();
      dict.stop();
      return;
    }
    if (waiting || anyStreaming) return;
    if (tts.speaking) {
      if (!settings.bargeIn) {
        flashTtsNotice('Barge-in off hai — pehle Suno rok do.');
        return;
      }
      stopSpeaking();
    }
    if (dict.state === 'error') dict.clearError();
    manualStopRef.current = false;
    setTtsNotice('');
    void dict.start();
  };

  /**
   * Kick off one real AI reply for the latest user message. Tokens stream straight into the
   * reducer via APPEND_REPLY so the bubble fills in live and survives tab switches.
   */
  const startReply = (convId: string, history: ChatTurn[], userMsgId: string) => {
    attemptedRef.current.add(userMsgId);
    const model = resolveModel(settings.models, provider);
    const key = activeKey;
    const assistantId = makeId('msg');
    dispatch({
      type: 'BEGIN_REPLY',
      conversationId: convId,
      message: { id: assistantId, role: 'vani', text: '', ts: Date.now(), provider, model, pending: true },
    });

    const latestUserText = history[history.length - 1]?.text ?? '';
    const autoSpeak = settings.autoSpeak;
    const agentEnabled = (id: string) => data.flags['tools.enabled'] !== false && data.agents[id] !== false;
    const toolCtx: ToolContext = {
      agentEnabled,
      saveMemory: (text, tag) => {
        dispatch({ type: 'ADD_MEMORY', note: { id: makeId('mem'), text, tag, createdAt: Date.now() } });
      },
      addStudyCard: (question, answer) => {
        dispatch({
          type: 'ADD_STUDY_CARD',
          card: { id: makeId('card'), question, answer, known: false, createdAt: Date.now() },
        });
      },
      device: getDeviceBridge(),
      installedSkills: data.installedSkills,
      installedPlugins: data.installedPlugins,
      memories: data.memories.map((m) => m.text),
    };
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    const finishWithOffline = async (): Promise<boolean> => {
      const off = await runOfflineCommand(latestUserText, toolCtx, { allowSkillFallback: !key || isOffline });
      if (!off.handled || !off.intent || !off.outcome) return false;
      const modeTag = off.executionClass === 'local-knowledge' ? 'Local Knowledge' : 'Local';
      dispatch({
        type: 'APPEND_REPLY',
        conversationId: convId,
        messageId: assistantId,
        delta: off.outcome.summary,
      });
      dispatch({
        type: 'END_REPLY',
        conversationId: convId,
        messageId: assistantId,
        patch: {
          pending: false,
          tools: [{ name: off.intent.tool, label: `${off.intent.label} · ${modeTag}`, ok: off.outcome.ok && !off.outcome.blocked }],
        },
      });
      dispatch({
        type: 'LOG_DECISION',
        entry: {
          id: makeId('log'),
          ts: Date.now(),
          kind: off.outcome.blocked ? 'blocked' : off.outcome.ok ? 'action' : 'info',
          title: `${off.intent.label} (${modeTag.toLowerCase()})`,
          why: off.outcome.summary,
          tool: off.intent.tool,
        },
      });
      if (autoSpeak && off.outcome.summary.trim()) {
        if (continuousRef.current && continuousConvRef.current === convId) awaitingTtsRef.current = true;
        void enqueueSpeechChunk({
          sessionId: assistantId,
          text: off.outcome.summary,
          lang: voiceLang,
          rate: settings.ttsRate,
          pitch: settings.pitch,
          voice: savedVoice || undefined,
        }).catch(() => { awaitingTtsRef.current = false; });
        finishSpeechQueue(assistantId);
      }
      return true;
    };

    const runOnlineReply = () => {
    if (!key) {
      const err = missingKeyError(PROVIDER_LABELS[provider]);
      dispatch({
        type: 'END_REPLY',
        conversationId: convId,
        messageId: assistantId,
        patch: { pending: false, errorCode: err.code, error: err.message },
      });
      return;
    }

    if (isOffline) {
      dispatch({
        type: 'END_REPLY',
        conversationId: convId,
        messageId: assistantId,
        patch: {
          pending: false,
          errorCode: 'offline',
          error: getOfflineReply(personalityMode),
        },
      });
      return;
    }

    if (isVoiceModeChangeBlocked(latestUserText)) {
      dispatch({
        type: 'END_REPLY',
        conversationId: convId,
        messageId: assistantId,
        patch: { pending: false },
      });
      dispatch({
        type: 'APPEND_REPLY',
        conversationId: convId,
        messageId: assistantId,
        delta: VOICE_MODE_BLOCKED_REPLY,
      });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    streamRef.current = { convId, msgId: assistantId };
    setStreamingConvId(convId);
    const toolsOn = data.flags['tools.enabled'] !== false;
    const activeTools = toolsOn ? getActiveToolsWithPlugins(data.agents, data.installedPlugins) : [];
    const companion = buildUnifiedCompanionPrompt({
      userName: settings.userName,
      latestUserText,
      memories: data.memories.map((m) => m.text),
      moodId: settings.mood,
      values: data.values,
      flags: data.flags,
      historyTexts: history.map((t) => t.text),
      nowLine: nowPromptBlock(Date.now()),
      toolsEnabled: toolsOn,
      toolHints: activeTools.map((t) => `${t.name}: ${t.description}`),
      skillsPrompt: buildSkillIndexPrompt(data.installedSkills),
    });
    const system = companion.system;
    const turnProsody = resolveEffectiveProsody({
      mode: companion.mode,
      userPitch: settings.pitch,
      userRate: settings.ttsRate,
      emotion: companion.emotion,
      profileId: data.values[VOICE_NORMAL_PROFILE_KEY],
    });
    let chips: ChatToolChip[] = [];
    const speechBuf = new SentenceStreamBuffer();
    let queuedAnySpeech = false;
    const continueAtStart = () => continuousRef.current && continuousConvRef.current === convId && !controller.signal.aborted;
    const pushSpeech = (sentences: string[]) => {
      if (!autoSpeak || controller.signal.aborted) return;
      for (const s of sentences) {
        if (!s.trim()) continue;
        if (!queuedAnySpeech && continueAtStart()) awaitingTtsRef.current = true;
        queuedAnySpeech = true;
        void enqueueSpeechChunk({
          sessionId: assistantId,
          text: s,
          lang: voiceLang,
          rate: turnProsody.rate,
          pitch: turnProsody.pitch,
          voice: savedVoice || undefined,
        }).catch((err: unknown) => {
          awaitingTtsRef.current = false;
          const message = err instanceof Error && err.message ? err.message : 'Awaaz is device par shuru nahi ho payi.';
          flashTtsNotice(message);
          continuousRef.current = false;
          continuousConvRef.current = null;
        });
      }
    };
    const pushChips = () => {
      dispatch({ type: 'SET_REPLY_TOOLS', conversationId: convId, messageId: assistantId, tools: chips.map((c) => ({ ...c })) });
    };

    void runChat({
      provider,
      key,
      model,
      messages: history,
      system,
      temperature: settings.temperature,
      signal: controller.signal,
      tools: activeTools,
      runTool: (name, args) => runTool(name, args, toolCtx),
      onDelta: (delta) => {
        if (controller.signal.aborted) return;
        dispatch({ type: 'APPEND_REPLY', conversationId: convId, messageId: assistantId, delta });
        pushSpeech(speechBuf.push(delta));
      },
      onToolStart: (call, label) => {
        chips = [...chips, { name: call.name, label, ok: true, pending: true }];
        pushChips();
      },
      onToolEnd: (call, label, outcome) => {
        const idx = chips.findIndex((c) => c.name === call.name && c.pending);
        const ok = outcome.ok && !outcome.blocked;
        if (idx >= 0) chips = chips.map((c, i) => (i === idx ? { ...c, ok, pending: false } : c));
        else chips = [...chips, { name: call.name, label, ok, pending: false }];
        pushChips();
        dispatch({
          type: 'LOG_DECISION',
          entry: {
            id: makeId('log'),
            ts: Date.now(),
            kind: outcome.blocked ? 'blocked' : outcome.ok ? 'action' : 'info',
            title: label,
            why: outcome.summary,
            tool: call.name,
          },
        });
      },
    })
      .then(({ text }) => {
        if (abortRef.current === controller) abortRef.current = null;
        if (streamRef.current?.msgId === assistantId) {
          streamRef.current = null;
          setStreamingConvId((cur) => (cur === convId ? null : cur));
        }
        if (controller.signal.aborted) {
          stopTtsPlayback();
          dispatch({
            type: 'END_REPLY',
            conversationId: convId,
            messageId: assistantId,
            patch: { pending: false, stopped: true },
          });
          return;
        }
        dispatch({ type: 'END_REPLY', conversationId: convId, messageId: assistantId, patch: { pending: false } });
        const continueFlow = continueAtStart();
        if (autoSpeak && text.trim()) {
          if (queuedAnySpeech) {
            pushSpeech(speechBuf.flush());
            finishSpeechQueue(assistantId);
          } else {
            // Non-streaming / tool-only reply where no deltas arrived during generation.
            if (continueFlow) awaitingTtsRef.current = true;
            pushSpeech([text.trim()]);
            finishSpeechQueue(assistantId);
          }
        } else if (continueFlow) {
          scheduleListen();
        }
      })
      .catch((err: unknown) => {
        if (abortRef.current === controller) abortRef.current = null;
        if (streamRef.current?.msgId === assistantId) {
          streamRef.current = null;
          setStreamingConvId((cur) => (cur === convId ? null : cur));
        }
        const aiErr = toAiError(err, PROVIDER_LABELS[provider]);
        if (continuousConvRef.current === convId) clearContinuous();
        if (aiErr.code === 'aborted') {
          dispatch({
            type: 'END_REPLY',
            conversationId: convId,
            messageId: assistantId,
            patch: { pending: false, stopped: true },
          });
        } else {
          dispatch({
            type: 'END_REPLY',
            conversationId: convId,
            messageId: assistantId,
            patch: { pending: false, errorCode: aiErr.code, error: aiErr.message },
          });
        }
      });
    };

    // Vani Ultra 4.0: Run deterministic local Class 1 / Class 2 commands FIRST (even when online & key set).
    void finishWithOffline().then((handled) => {
      if (!handled) runOnlineReply();
    });
  };

  // Auto-answer when the newest message in the active chat is an unanswered user turn
  // (new send, quick prompt from Home, or a chat left half-done when the app closed).
  useEffect(() => {
    if (!secretsReady || anyStreaming) return;
    if (!active || !activeId || !lastId || lastRole !== 'user') return;
    if (attemptedRef.current.has(lastId)) return;
    if (streamRef.current) return;
    startReply(activeId, toTurns(active.messages), lastId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secretsReady, anyStreaming, activeId, lastId, lastRole]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, last?.text, waiting]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        clearContinuous();
        dictRef.current?.cancel();
        stopTtsPlayback();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      abortRef.current?.abort();
      clearContinuous();
      stopTtsPlayback();
      if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    };
  }, []);

  // Subscribe directly to TTS controller so React 19 batching never misses rapid true->false transitions.
  useEffect(() => {
    let sawSpeaking = false;
    return subscribeTts((snap) => {
      if (snap.speaking) {
        sawSpeaking = true;
        return;
      }
      if (!sawSpeaking) return;
      sawSpeaking = false;
      if (!awaitingTtsRef.current) return;
      awaitingTtsRef.current = false;
      if (snap.error) {
        clearContinuous();
      } else if (continuousRef.current) {
        scheduleListen();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = () => {
    abortRef.current?.abort();
    clearContinuous();
    dictRef.current?.cancel();
    stopSpeaking();
  };

  const newChat = () => {
    abortRef.current?.abort();
    clearContinuous();
    dictRef.current?.cancel();
    stopSpeaking();
    const id = makeId('conv');
    dispatch({ type: 'NEW_CONVERSATION', id, now: Date.now() });
    setHistoryOpen(false);
    setDraft('');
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

  /** Remove the trailing answer (or failed placeholder) and ask again for the last user turn. */
  const regenerate = () => {
    if (!active || !activeId || waiting || anyStreaming) return;
    const all = active.messages;
    let lastUserIdx = -1;
    for (let i = all.length - 1; i >= 0; i -= 1) {
      if (all[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
    if (lastUserIdx < 0) return;
    const kept = all.slice(0, lastUserIdx + 1);
    const lastUser = kept[kept.length - 1];
    clearContinuous();
    dictRef.current?.cancel();
    stopSpeaking();
    attemptedRef.current.delete(lastUser.id);
    dispatch({ type: 'TRUNCATE_AFTER_LAST_USER', conversationId: activeId });
    startReply(activeId, toTurns(kept), lastUser.id);
  };

  const clearActive = () => {
    if (!active) return;
    if (streamingConvId === active.id) abortRef.current?.abort();
    clearContinuous();
    dictRef.current?.cancel();
    stopSpeaking();
    dispatch({ type: 'CLEAR_CONVERSATION', id: active.id });
    setClearOpen(false);
  };

  return (
    <div className="screen screen-with-nav flex flex-col" style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-bottom) + 92px)' }}>
      <header className="topbar">
        <div className="icon-btn" style={{ pointerEvents: 'none' }}>
          <MessageSquarePlus size={18} className="accent" />
        </div>
        <div className="topbar-title">
          <div className="text-[1.05rem] font-bold leading-tight">Baat-cheet</div>
          <div className="tiny font-normal">{active ? `${messages.length} messages` : 'Nayi baat'} · {personalityMeta.shortLabel}</div>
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

      {/* active provider + model selector */}
      <button
        type="button"
        className="chip mb-2"
        style={{ display: 'flex', width: '100%', justifyContent: 'space-between', cursor: 'pointer', gap: 8 }}
        onClick={() => setModelOpen(true)}
        aria-label="Provider aur model chuno"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Sparkles size={14} className="accent shrink-0" />
          <span className="truncate font-semibold">{PROVIDER_LABELS[provider]}</span>
          <span className="truncate font-mono text-[0.7rem] muted">{resolvedModel}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {activeKey ? (
            <span className="pill pill-ok" style={{ padding: '1px 7px', fontSize: '0.62rem' }}>
              <Check size={11} /> Key
            </span>
          ) : (
            <span className="pill" style={{ padding: '1px 7px', fontSize: '0.62rem', color: 'var(--danger)' }}>
              <KeyRound size={11} /> No key
            </span>
          )}
          <ChevronDown size={15} className="muted" />
        </span>
      </button>

      {messages.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-10">
          <div className="w-16 h-16 rounded-2xl grid place-items-center mb-4" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Sparkles size={28} />
          </div>
          <h2 className="h2">Kya poochna hai?</h2>
          <p className="sub mt-1.5 max-w-[32ch]">
            Likho — jawab seedha tumhari {PROVIDER_LABELS[provider]} key se aayega. Key sirf is phone ki secure storage me rehti hai.
          </p>
          {!activeKey && (
            <button type="button" className="btn btn-primary mt-4" onClick={() => navigate('settings/brain')}>
              <KeyRound size={16} /> API key daalo
            </button>
          )}
          <div className="flex flex-wrap justify-center gap-2 mt-5">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" className="chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-1 flex-1">
          {messages.map((m) => {
            const isLast = m.id === lastId;
            if (m.role === 'user') {
              return (
                <div key={m.id} className="flex flex-col items-end">
                  <div
                    className="max-w-[84%] px-3.5 py-2.5 text-[0.92rem] leading-relaxed"
                    style={{ background: 'var(--accent)', color: 'var(--accent-ink)', borderRadius: '20px 20px 4px 20px', fontWeight: 500 }}
                  >
                    <span style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</span>
                  </div>
                </div>
              );
            }

            const pending = Boolean(m.pending);
            const hasText = m.text.length > 0;
            const failed = Boolean(m.error) && !hasText;
            const stoppedEmpty = !hasText && !m.error && Boolean(m.stopped);

            if (failed) {
              return (
                <div key={m.id} className="flex flex-col items-start">
                  <div
                    className="max-w-[88%] px-3.5 py-2.5 text-[0.88rem] leading-relaxed"
                    role="alert"
                    style={{
                      background: 'color-mix(in srgb, var(--danger) 9%, var(--surface))',
                      border: '1px solid color-mix(in srgb, var(--danger) 45%, var(--border))',
                      borderRadius: '18px 18px 18px 6px',
                    }}
                  >
                    <div className="flex items-start gap-2">
                      <TriangleAlert size={15} style={{ color: 'var(--danger)', flex: 'none', marginTop: 2 }} />
                      <div className="min-w-0">
                        <div className="font-semibold text-[0.86rem]">Jawab nahi aa paya</div>
                        <p className="mt-0.5" style={{ color: 'var(--text)' }}>{m.error}</p>
                      </div>
                    </div>
                    {isLast && !waiting && (
                      <div className="flex flex-wrap gap-2 mt-2.5">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={regenerate}
                          disabled={anyStreaming}
                        >
                          <RotateCcw size={13} /> Dobara koshish karo
                        </button>
                        {m.errorCode === 'missing_key' && (
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate('settings/brain')}>
                            <KeyRound size={13} /> API key daalo
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            if (stoppedEmpty) {
              return (
                <div key={m.id} className="flex flex-col items-start">
                  <div
                    className="max-w-[86%] px-3.5 py-2.5 text-[0.88rem]"
                    style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '18px 18px 18px 6px', color: 'var(--muted)' }}
                  >
                    Reply rok diya.
                    {isLast && (
                      <button type="button" className="btn btn-ghost btn-sm ml-2" style={{ height: 28, padding: '0 8px' }} onClick={regenerate} disabled={anyStreaming}>
                        <RotateCcw size={13} /> Dobara bolo
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={m.id} className="flex flex-col items-start">
                <div
                  className="max-w-[84%] px-3.5 py-2.5 text-[0.92rem] leading-relaxed"
                  style={{ background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: '20px 20px 20px 4px' }}
                >
                  <div className="mono-label mb-1" style={{ color: 'var(--accent)' }}>VANI</div>
                  {!hasText && pending ? (
                    <div className="thinking-dots" aria-label="Vani likh rahi hai">
                      <span /><span /><span />
                    </div>
                  ) : (
                    <span className={pending ? 'caret' : undefined} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.text}</span>
                  )}
                  {m.tools && m.tools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2" data-testid="tool-chips">
                      {m.tools.map((t, i) => (
                        <span
                          key={`${t.name}-${i}`}
                          className="pill"
                          style={{
                            padding: '2px 7px',
                            fontSize: '0.64rem',
                            color: t.pending ? 'var(--muted)' : t.ok ? 'var(--accent)' : 'var(--danger)',
                          }}
                        >
                          {t.pending ? (
                            <LoaderCircle size={11} className="spin-slow" />
                          ) : t.ok ? (
                            <Check size={11} />
                          ) : (
                            <TriangleAlert size={11} />
                          )}
                          {t.pending ? `${t.label} chal raha hai…` : t.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {!pending && hasText && (
                  <div className="flex items-center gap-1 mt-1.5 pl-1 flex-wrap">
                    <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 9px' }} onClick={() => copy(m.id, m.text)}>
                      <Copy size={13} /> {copiedId === m.id ? 'Copied' : 'Copy'}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 9px' }} onClick={() => speak(m.id, m.text)}>
                      {tts.speakingId === m.id ? <Square size={12} /> : <Volume2 size={13} />} {tts.speakingId === m.id ? 'Stop' : 'Suno'}
                    </button>
                    {m.stopped && <span className="tiny ml-1">Rok diya</span>}
                    {m.provider && (
                      <span className="tiny font-mono ml-auto" style={{ fontSize: '0.64rem' }}>{m.provider} · {m.model}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {!waiting && last?.role === 'vani' && !last.error && (
            <div className="flex items-center gap-1 pl-1">
              <button type="button" className="btn btn-ghost btn-sm" style={{ height: 30, padding: '0 9px' }} onClick={regenerate} disabled={anyStreaming}>
                <RotateCcw size={13} /> Dobara bolo
              </button>
            </div>
          )}

          {!waiting && last?.role === 'vani' && !last.error && (
            <div className="flex flex-wrap gap-2 mt-1">
              {SUGGESTIONS.slice(0, 3).map((s) => (
                <button key={s} type="button" className="chip" onClick={() => send(s)} disabled={anyStreaming}>{s}</button>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      )}

      {(dict.listening || dict.error || tts.error || ttsNotice) && (
        <div className="fixed left-0 right-0 z-30 flex justify-center px-4 pointer-events-none" style={{ bottom: 'calc(var(--nav-h) + var(--safe-bottom) + 78px)' }}>
          {dict.listening ? (
            <span className="pill text-center" data-testid="chat-partial" style={{ background: 'var(--surface-2)', maxWidth: '100%' }}>
              <Mic size={13} className="accent shrink-0" />
              <span className="truncate">
                {dict.partial
                  ? `“${dict.partial}”`
                  : dict.state === 'stopping'
                    ? 'Ruk rahi hoon…'
                    : dict.state === 'starting'
                      ? 'Mic khul raha hai…'
                      : 'Sun rahi hoon…'}
              </span>
            </span>
          ) : (
            <span
              className="pill text-center"
              role="alert"
              style={{ background: 'var(--surface-2)', color: dict.error ? 'var(--danger)' : undefined }}
            >
              {dict.error || tts.error || ttsNotice}
            </span>
          )}
        </div>
      )}

      {/* composer pinned above bottom nav */}
      <form
        className="fixed left-0 right-0 z-20 flex justify-center px-3 pointer-events-none"
        style={{ bottom: 'calc(var(--nav-h) + var(--safe-bottom) + 18px)' }}
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        <div className="w-full max-w-[560px] px-[18px] pointer-events-auto">
          <div className="flex items-center gap-1.5 card" style={{ padding: 6, borderRadius: 18 }}>
            <button
              type="button"
              onClick={toggleMic}
              disabled={!dict.listening && (waiting || anyStreaming)}
              className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
              style={{
                background: dict.listening ? 'var(--accent)' : 'var(--surface-3)',
                color: dict.listening ? 'var(--accent-ink)' : 'var(--text)',
                border: dict.listening ? '1px solid transparent' : '1px solid var(--border)',
                cursor: 'pointer',
                opacity: !dict.listening && (waiting || anyStreaming) ? 0.45 : 1,
              }}
              aria-label={dict.listening ? 'Stop listening' : 'Start talking'}
            >
              {dict.listening ? <Square size={14} fill="currentColor" /> : <Mic size={18} />}
            </button>
            <input
              className="flex-1 bg-transparent outline-none px-1.5 text-[0.94rem] min-w-0"
              style={{ color: 'var(--text)', height: 40, border: 0 }}
              placeholder={
                dict.listening
                  ? 'Sun rahi hoon… bol do'
                  : waiting
                    ? 'Vani likh rahi hai…'
                    : anyStreaming
                      ? 'Doosri chat me reply chal raha hai…'
                      : 'Message likho…'
              }
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-label="Message"
              enterKeyHint="send"
            />
            {waiting ? (
              <button
                type="button"
                onClick={stop}
                className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
                style={{ background: 'var(--surface-3)', color: 'var(--text)', border: '1px solid var(--border-strong)', cursor: 'pointer' }}
                aria-label="Reply rok do"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim() || anyStreaming}
                className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
                style={{
                  background: draft.trim() && !anyStreaming ? 'var(--accent)' : 'var(--surface-3)',
                  color: draft.trim() && !anyStreaming ? 'var(--accent-ink)' : 'var(--faint)',
                  border: 0, cursor: 'pointer',
                }}
                aria-label="Send"
              >
                <ArrowUp size={19} />
              </button>
            )}
          </div>
        </div>
      </form>

      <ModelPickerSheet open={modelOpen} onClose={() => setModelOpen(false)} />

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
                  <div className="tiny">
                    {c.messages.length} messages · {new Date(c.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                    {streamingConvId === c.id ? ' · likh rahi hai…' : ''}
                  </div>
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
          API key aur model setup karo → Settings → Brain
        </button>
      </Sheet>

      <Sheet open={clearOpen} onClose={() => setClearOpen(false)} title="Chat clear karni hai?">
        <p className="sub">Is chat ke saare messages hat jayenge. Doosri chats waisi hi rahengi.</p>
        <div className="flex gap-2 mt-4">
          <button type="button" className="btn flex-1" onClick={() => setClearOpen(false)}>Rehne do</button>
          <button type="button" className="btn btn-danger flex-1" onClick={clearActive}>
            <Trash2 size={16} /> Clear karo
          </button>
        </div>
      </Sheet>
    </div>
  );
}

export type { ProviderId };
