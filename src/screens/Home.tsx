import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp, Bell, BookOpen, Check, CloudSun, GraduationCap, KeyRound, Menu, Music, Paperclip, Radio, Send,
  ShieldCheck, Sparkles, Square, TriangleAlert,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Orb } from '../ui/Orb';
import { Waveform } from '../ui/Waveform';
import { AppDrawer } from '../ui/AppDrawer';
import { consumePendingMicToggle, emitMicListening } from '../ui/BottomNav';
import { Sheet } from '../ui/kit';
import { ORB_STATE_LABEL, type OrbState } from '../lib/orbs';
import { MOODS, getMood, type MoodId } from '../lib/moods';
import { styleToneHint } from '../lib/stylePresets';
import { makeId, type ChatToolChip } from '../store/state';
import { PROVIDER_LABELS, resolveModel } from '../lib/ai/catalog';
import { runChat } from '../lib/ai/agent';
import { buildFallbackChain } from '../lib/ai/fallback';
import { buildSystemPrompt } from '../lib/ai/providers';
import { missingKeyError, toAiError } from '../lib/ai/errors';
import { getDeviceBridge, getActiveToolsWithPlugins, nowPromptBlock, runTool, type ToolContext } from '../lib/tools';
import { buildSkillIndexPrompt } from '../lib/skills/engine';
import { VaniAudioEngine, VaniAutomation, isNativeAndroid } from '../lib/native';
import {
  SentenceStreamBuffer,
  enqueueSpeechChunk,
  finishSpeechQueue,
  idleTimeoutMs,
  isVoiceStopCommand,
  playWakeBeep,
  resolveVoiceLang,
  runOfflineCommand,
  stopSpeaking,
  subscribeTts,
  useDictation,
  useTts,
  useWakeWord,
  type WakeController,
} from '../lib/voice';

const QUICK_PILLS = [
  { label: 'Gaane', icon: Music, action: 'chat:Ek badhiya mood playlist suggest karo' },
  { label: 'Padhai', icon: GraduationCap, action: 'route:tools/study' },
  { label: 'Journal', icon: BookOpen, action: 'route:tools/files' },
];

function greeting(hour: number): string {
  if (hour < 5) return 'Good night';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 22) return 'Good evening';
  return 'Good night';
}

export function HomeScreen() {
  const { data, navigate, setSetting, setFlag, dispatch } = useApp();
  const { settings, flags, values, secrets } = data;
  const [moodSheet, setMoodSheet] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dancing, setDancing] = useState(false);
  const [draft, setDraft] = useState('');
  const [commandMode, setCommandMode] = useState(false);

  // Live hands-free Maya-style conversation state
  const liveMode = flags['voice.liveMode'] !== false;
  const [liveActive, setLiveActive] = useState(false);
  const [liveThinking, setLiveThinking] = useState(false);
  const [liveUserText, setLiveUserText] = useState('');
  const [liveReplyText, setLiveReplyText] = useState('');
  const [liveChips, setLiveChips] = useState<ChatToolChip[]>([]);
  const [liveError, setLiveError] = useState<{ code?: string; message: string } | null>(null);
  const [bgRunning, setBgRunning] = useState(false);
  const [dspActive, setDspActive] = useState(false);

  const liveActiveRef = useRef(false);
  liveActiveRef.current = liveActive;
  const liveAbortRef = useRef<AbortController | null>(null);
  const liveConvIdRef = useRef<string | null>(null);
  const awaitingLiveTtsRef = useRef(false);
  const bargeSubRef = useRef<{ remove: () => Promise<void> } | null>(null);
  const wakeRef = useRef<WakeController | null>(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  const mood = getMood(settings.mood);
  const nowDate = useMemo(() => new Date(), []);
  const hour = nowDate.getHours();
  const displayName = settings.userName || 'Dost';

  const voiceLang = resolveVoiceLang(values['voice.lang']);
  const preferOffline = Boolean(flags['voice.preferOfflineStt']);
  const showTranscript = flags['voice.showTranscript'] !== false;
  const savedVoice = typeof values['voice.ttsVoice'] === 'string' ? values['voice.ttsVoice'] : '';
  const tts = useTts();

  const stopBargeMonitor = () => {
    setDspActive(false);
    if (!isNativeAndroid()) return;
    void VaniAudioEngine.stop().catch(() => {});
  };

  const ensureConversation = (): string => {
    const cur = dataRef.current;
    const existing = liveConvIdRef.current ?? cur.activeConversationId;
    if (existing && cur.conversations.some((c) => c.id === existing)) {
      liveConvIdRef.current = existing;
      return existing;
    }
    const now = Date.now();
    const convId = makeId('conv', now);
    dispatch({ type: 'NEW_CONVERSATION', id: convId, now });
    liveConvIdRef.current = convId;
    return convId;
  };

  const pushToChatAndNavigate = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (/dance karo|nachho|naacho/i.test(trimmed)) {
      setDancing(true);
      window.setTimeout(() => setDancing(false), 5500);
    }
    const convId = ensureConversation();
    const now = Date.now();
    dispatch({
      type: 'ADD_MESSAGE',
      conversationId: convId,
      message: { id: makeId('msg', now), role: 'user', text: trimmed, ts: now },
    });
    setDraft('');
    navigate('chat');
  };

  const stopLiveSession = () => {
    liveActiveRef.current = false;
    setLiveActive(false);
    setLiveThinking(false);
    awaitingLiveTtsRef.current = false;
    liveAbortRef.current?.abort();
    liveAbortRef.current = null;
    stopBargeMonitor();
    stopSpeaking();
    dictation.cancel();
  };

  const startNextLiveTurn = () => {
    if (!liveActiveRef.current) return;
    stopBargeMonitor();
    wakeRef.current?.pause();
    window.setTimeout(() => {
      if (liveActiveRef.current && !liveAbortRef.current) {
        void dictation.start();
      }
    }, 80);
  };

  const runLiveVoiceTurn = (userText: string) => {
    const trimmed = userText.trim();
    if (!trimmed) {
      if (liveActiveRef.current) startNextLiveTurn();
      return;
    }
    if (/dance karo|nachho|naacho/i.test(trimmed)) {
      setDancing(true);
      window.setTimeout(() => setDancing(false), 5500);
    }
    if (isVoiceStopCommand(trimmed)) {
      setLiveUserText(trimmed);
      setLiveReplyText('Theek hai, sunna band kar diya.');
      stopLiveSession();
      void enqueueSpeechChunk({
        sessionId: makeId('bye'),
        text: 'Theek hai, sunna band kar diya.',
        lang: voiceLang,
        rate: settings.ttsRate,
        pitch: settings.pitch,
        voice: savedVoice || undefined,
      }).catch(() => {});
      finishSpeechQueue('bye');
      return;
    }

    stopBargeMonitor();
    const cur = dataRef.current;
    const provider = cur.settings.provider;
    const model = resolveModel(cur.settings.models, provider);
    const key = (cur.secrets[provider] ?? '').trim();
    const convId = ensureConversation();
    const now = Date.now();
    const userMsgId = makeId('msg', now);
    const assistantId = makeId('msg', now + 1);

    dispatch({
      type: 'ADD_MESSAGE',
      conversationId: convId,
      message: { id: userMsgId, role: 'user', text: trimmed, ts: now },
    });
    dispatch({
      type: 'BEGIN_REPLY',
      conversationId: convId,
      message: { id: assistantId, role: 'vani', text: '', ts: now + 1, provider, model, pending: true },
    });

    setLiveUserText(trimmed);
    setLiveReplyText('');
    setLiveChips([]);
    setLiveError(null);

    const toolCtx: ToolContext = {
      agentEnabled: (id: string) => cur.flags['tools.enabled'] !== false && cur.agents[id] !== false,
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
      installedSkills: cur.installedSkills,
      installedPlugins: cur.installedPlugins,
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!key || isOffline) {
      setLiveThinking(true);
      void runOfflineCommand(trimmed, toolCtx).then((off) => {
        setLiveThinking(false);
        if (off.handled && off.intent && off.outcome) {
          const reply = off.outcome.summary;
          setLiveReplyText(reply);
          setLiveChips([{ name: off.intent.tool, label: off.intent.label, ok: off.outcome.ok && !off.outcome.blocked }]);
          dispatch({
            type: 'APPEND_REPLY',
            conversationId: convId,
            messageId: assistantId,
            delta: reply,
          });
          dispatch({
            type: 'END_REPLY',
            conversationId: convId,
            messageId: assistantId,
            patch: { pending: false },
          });
          dispatch({
            type: 'LOG_DECISION',
            entry: {
              id: makeId('log'),
              ts: Date.now(),
              kind: off.outcome.blocked ? 'blocked' : off.outcome.ok ? 'action' : 'info',
              title: `${off.intent.label} (offline)`,
              why: reply,
              tool: off.intent.tool,
            },
          });
          if (liveActiveRef.current) awaitingLiveTtsRef.current = true;
          void enqueueSpeechChunk({
            sessionId: assistantId,
            text: reply,
            lang: voiceLang,
            rate: cur.settings.ttsRate,
            pitch: cur.settings.pitch,
            voice: savedVoice || undefined,
          }).catch(() => { awaitingLiveTtsRef.current = false; });
          finishSpeechQueue(assistantId);
          return;
        }
        const err = !key
          ? missingKeyError(PROVIDER_LABELS[provider])
          : { code: 'offline', message: 'Internet offline hai — offline commands (time, battery, torch, volume, open app, reminder) bina key ke chalte hain.' };
        dispatch({
          type: 'END_REPLY',
          conversationId: convId,
          messageId: assistantId,
          patch: { pending: false, errorCode: err.code, error: err.message },
        });
        setLiveError({ code: err.code, message: err.message });
        liveActiveRef.current = false;
        setLiveActive(false);
      });
      return;
    }

    const existingConv = cur.conversations.find((c) => c.id === convId);
    const history = [
      ...(existingConv?.messages ?? [])
        .filter((m) => m.text.trim().length > 0 && !(m.role === 'vani' && (m.error || m.pending)))
        .map((m) => ({ role: m.role, text: m.text })),
      { role: 'user' as const, text: trimmed },
    ];

    const controller = new AbortController();
    liveAbortRef.current = controller;
    setLiveThinking(true);

    const toolsOn = cur.flags['tools.enabled'] !== false;
    const activeTools = toolsOn ? getActiveToolsWithPlugins(cur.agents, cur.installedPlugins) : [];
    const system = buildSystemPrompt({
      userName: cur.settings.userName,
      memories: cur.memories.map((m) => m.text),
      moodHint: getMood(cur.settings.mood).hint,
      styleHint: styleToneHint(cur.values['style.preset']),
      nowLine: nowPromptBlock(Date.now()),
      toolsEnabled: toolsOn,
      toolHints: activeTools.map((t) => `${t.name}: ${t.description}`),
      skillsPrompt: buildSkillIndexPrompt(cur.installedSkills),
    });

    const speechBuf = new SentenceStreamBuffer();
    let queuedAnySpeech = false;
    let chips: ChatToolChip[] = [];
    let fullText = '';

    const pushSpeech = (sentences: string[]) => {
      if (controller.signal.aborted) return;
      for (const s of sentences) {
        if (!s.trim()) continue;
        if (!queuedAnySpeech && liveActiveRef.current) awaitingLiveTtsRef.current = true;
        queuedAnySpeech = true;
        void enqueueSpeechChunk({
          sessionId: assistantId,
          text: s,
          lang: voiceLang,
          rate: cur.settings.ttsRate,
          pitch: cur.settings.pitch,
          voice: savedVoice || undefined,
        }).catch(() => {
          awaitingLiveTtsRef.current = false;
        });
      }
    };

    void runChat({
      provider,
      key,
      model,
      messages: history,
      system,
      temperature: cur.settings.temperature,
      signal: controller.signal,
      tools: activeTools,
      maxRetries: 1,
      fallbackCandidates: buildFallbackChain(provider, cur.secrets).slice(1),
      runTool: (name, args) => runTool(name, args, toolCtx),
      onDelta: (delta) => {
        if (controller.signal.aborted) return;
        fullText += delta;
        setLiveReplyText(fullText);
        dispatch({ type: 'APPEND_REPLY', conversationId: convId, messageId: assistantId, delta });
        pushSpeech(speechBuf.push(delta));
      },
      onToolStart: (call, label) => {
        chips = [...chips, { name: call.name, label, ok: true, pending: true }];
        setLiveChips(chips);
        dispatch({ type: 'SET_REPLY_TOOLS', conversationId: convId, messageId: assistantId, tools: chips.map((c) => ({ ...c })) });
      },
      onToolEnd: (call, label, outcome) => {
        const idx = chips.findIndex((c) => c.name === call.name && c.pending);
        const ok = outcome.ok && !outcome.blocked;
        if (idx >= 0) chips = chips.map((c, i) => (i === idx ? { ...c, ok, pending: false } : c));
        else chips = [...chips, { name: call.name, label, ok, pending: false }];
        setLiveChips(chips);
        dispatch({ type: 'SET_REPLY_TOOLS', conversationId: convId, messageId: assistantId, tools: chips.map((c) => ({ ...c })) });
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
        if (liveAbortRef.current === controller) liveAbortRef.current = null;
        setLiveThinking(false);
        if (controller.signal.aborted) {
          stopSpeaking();
          dispatch({
            type: 'END_REPLY',
            conversationId: convId,
            messageId: assistantId,
            patch: { pending: false, stopped: true },
          });
          return;
        }
        if (text && text !== fullText) setLiveReplyText(text);
        dispatch({ type: 'END_REPLY', conversationId: convId, messageId: assistantId, patch: { pending: false } });
        if (text.trim()) {
          if (queuedAnySpeech) {
            pushSpeech(speechBuf.flush());
            finishSpeechQueue(assistantId);
          } else {
            if (liveActiveRef.current) awaitingLiveTtsRef.current = true;
            pushSpeech([text.trim()]);
            finishSpeechQueue(assistantId);
          }
        } else if (liveActiveRef.current) {
          startNextLiveTurn();
        }
      })
      .catch((err: unknown) => {
        if (liveAbortRef.current === controller) liveAbortRef.current = null;
        setLiveThinking(false);
        const aiErr = toAiError(err, PROVIDER_LABELS[provider]);
        if (aiErr.code === 'aborted') {
          dispatch({
            type: 'END_REPLY',
            conversationId: convId,
            messageId: assistantId,
            patch: { pending: false, stopped: true },
          });
          return;
        }
        awaitingLiveTtsRef.current = false;
        liveActiveRef.current = false;
        setLiveActive(false);
        setLiveError({ code: aiErr.code, message: aiErr.message });
        dispatch({
          type: 'END_REPLY',
          conversationId: convId,
          messageId: assistantId,
          patch: { pending: false, errorCode: aiErr.code, error: aiErr.message },
        });
      });
  };

  const dictation = useDictation({
    lang: voiceLang,
    preferOffline,
    idleTimeoutMs: idleTimeoutMs(values['beh.voiceIdle']),
    onFinal: (text) => {
      setCommandMode(false);
      if (liveActiveRef.current || liveMode) {
        if (!liveActiveRef.current) {
          liveActiveRef.current = true;
          setLiveActive(true);
        }
        runLiveVoiceTurn(text);
      } else {
        pushToChatAndNavigate(text);
      }
    },
    onEnd: (reason) => {
      if (reason === 'error' || reason === 'empty' || reason === 'cancelled') {
        setCommandMode(false);
        if (reason === 'empty' && liveActiveRef.current && !liveAbortRef.current) {
          // Gentle continuous retry on silence in Live Mode
          window.setTimeout(() => {
            if (liveActiveRef.current && !liveAbortRef.current && !tts.speaking) {
              void dictation.start();
            }
          }, 250);
          return;
        }
        if (reason === 'error' || reason === 'cancelled') {
          liveActiveRef.current = false;
          setLiveActive(false);
          wakeRef.current?.resume();
        }
      }
    },
  });

  const wake = useWakeWord({
    enabled: settings.wakeEnabled && !liveActive,
    phrase: settings.wakeWord,
    lang: voiceLang,
    preferOffline,
    onWake: (command) => {
      if (tts.speaking) {
        if (!settings.bargeIn) {
          wakeRef.current?.resume();
          return;
        }
        stopSpeaking();
      }
      if (flags['voice.wakeBeep'] !== false) playWakeBeep();
      const rest = command.trim();
      if (rest) {
        if (liveMode) {
          liveActiveRef.current = true;
          setLiveActive(true);
          runLiveVoiceTurn(rest);
        } else {
          pushToChatAndNavigate(rest);
        }
        return;
      }
      setCommandMode(true);
      if (liveMode) {
        liveActiveRef.current = true;
        setLiveActive(true);
      }
      void dictation.start();
    },
  });
  wakeRef.current = wake;

  // Real Android DTLN-AEC + Silero VAD barge-in monitoring ONLY while TTS speaks (SpeechRecognizer is closed!)
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let alive = true;
    void VaniAudioEngine.addListener('bargeIn', () => {
      if (!alive || !liveActiveRef.current || !settings.bargeIn) return;
      liveAbortRef.current?.abort();
      liveAbortRef.current = null;
      awaitingLiveTtsRef.current = false;
      stopBargeMonitor();
      stopSpeaking();
      setLiveThinking(false);
      startNextLiveTurn();
    }).then((h) => {
      if (alive) bargeSubRef.current = h;
      else void h.remove();
    }).catch(() => {});
    return () => {
      alive = false;
      void bargeSubRef.current?.remove().catch(() => {});
      bargeSubRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.bargeIn]);

  // Turn barge-in monitor ON during TTS speaking in Live Mode, OFF the moment speech finishes.
  useEffect(() => {
    if (tts.speaking && liveActive && settings.bargeIn && !dictation.listening && isNativeAndroid()) {
      setDspActive(true);
      void VaniAudioEngine.start({ useDtln: true, useVad: true, vadThreshold: 0.62, bargeInMonitor: true }).catch(() => {
        setDspActive(false);
      });
    } else if (!tts.speaking && dspActive) {
      stopBargeMonitor();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tts.speaking, liveActive, settings.bargeIn, dictation.listening]);

  // Seamless Maya loop: subscribe directly to TTS controller (never misses rapid true->false transitions batched by React 19).
  useEffect(() => {
    let sawSpeaking = false;
    return subscribeTts((snap) => {
      if (snap.speaking) {
        sawSpeaking = true;
        return;
      }
      if (!sawSpeaking) return;
      sawSpeaking = false;
      if (!awaitingLiveTtsRef.current) return;
      awaitingLiveTtsRef.current = false;
      stopBargeMonitor();
      if (snap.error) {
        liveActiveRef.current = false;
        setLiveActive(false);
        setLiveError({ message: snap.error });
      } else if (liveActiveRef.current) {
        startNextLiveTurn();
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Check real foreground service state on Android mount.
  useEffect(() => {
    if (!isNativeAndroid()) return;
    void VaniAutomation.getPermissionStatus()
      .then((s) => setBgRunning(s.foregroundService))
      .catch(() => {});
  }, []);

  const toggleBackgroundService = async () => {
    if (!isNativeAndroid()) {
      setLiveError({ message: 'Background voice service sirf Android phone par chalti hai.' });
      return;
    }
    try {
      if (bgRunning) {
        await VaniAutomation.stopForegroundVoice();
        setBgRunning(false);
      } else {
        await VaniAutomation.startForegroundVoice();
        setBgRunning(true);
      }
    } catch (err) {
      setLiveError({ message: err instanceof Error ? err.message : 'Background service toggle fail hua.' });
    }
  };

  const toggleVoice = () => {
    if (dictation.listening) {
      if (liveActiveRef.current) {
        stopLiveSession();
        return;
      }
      dictation.stop();
      return;
    }
    if (liveThinking || tts.speaking) {
      if (settings.bargeIn) {
        liveAbortRef.current?.abort();
        liveAbortRef.current = null;
        awaitingLiveTtsRef.current = false;
        stopBargeMonitor();
        stopSpeaking();
        setLiveThinking(false);
        if (liveActiveRef.current) {
          startNextLiveTurn();
          return;
        }
      } else {
        stopLiveSession();
        return;
      }
    }
    if (dictation.state === 'error') dictation.clearError();
    setLiveError(null);
    setCommandMode(false);
    wake.pause();
    if (liveMode) {
      liveActiveRef.current = true;
      setLiveActive(true);
    }
    void dictation.start().then((started) => {
      if (!started) {
        liveActiveRef.current = false;
        setLiveActive(false);
        if (wakeRef.current?.status === 'paused') wakeRef.current.resume();
      }
    });
  };

  // Sync live state with BottomNav's center circular mic/stop FAB.
  const toggleRef = useRef<() => void>(() => {});
  toggleRef.current = toggleVoice;
  useEffect(() => {
    const handler = () => toggleRef.current();
    window.addEventListener('vani:toggle-mic', handler);
    if (consumePendingMicToggle()) toggleRef.current();
    return () => window.removeEventListener('vani:toggle-mic', handler);
  }, []);

  const anyLiveActive = dictation.listening || liveThinking || tts.speaking || liveActive;
  useEffect(() => {
    emitMicListening(dictation.listening || liveActive);
  }, [dictation.listening, liveActive]);

  useEffect(() => {
    return () => {
      emitMicListening(false);
      liveActiveRef.current = false;
      liveAbortRef.current?.abort();
      stopBargeMonitor();
      setCommandMode(false);
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const orbState: OrbState = dictation.listening
    ? 'listening'
    : liveThinking
      ? 'thinking'
      : tts.speaking
        ? 'speaking'
        : dictation.state === 'error' || liveError
          ? 'error'
          : 'idle';

  const orbHint =
    orbState === 'listening'
      ? dictation.state === 'stopping'
        ? 'Ruk rahi hoon…'
        : liveActive
          ? 'Live mode — bol do, main sun rahi hoon'
          : 'Bol rahe ho… sun rahi hoon'
      : orbState === 'thinking'
        ? 'Soch rahi hoon…'
        : orbState === 'speaking'
          ? dspActive
            ? 'Bol rahi hoon… (DTLN+VAD barge-in on)'
            : 'Bol rahi hoon… tap to interrupt'
          : orbState === 'error'
            ? 'Awaaz ya jawab me dikkat aayi'
            : liveMode
              ? 'Orb pe tap karo — Live baat shuru'
              : 'Orb pe tap karo ya neeche likho';

  const wakeLabel = !settings.wakeEnabled
    ? 'Wake off'
    : liveActive
      ? 'Live voice active'
      : wake.status === 'listening' || wake.status === 'starting'
        ? `“${settings.wakeWord}” sun rahi hoon`
        : wake.status === 'paused'
          ? 'Wake paused'
          : wake.status === 'blocked'
            ? 'Wake: mic permission chahiye'
            : wake.status === 'unsupported'
              ? 'Wake yahan available nahi'
              : 'Wake on ho raha hai…';
  const wakeDot =
    liveActive || (settings.wakeEnabled && (wake.status === 'listening' || wake.status === 'starting'));

  const speakNotice = dictation.error ?? tts.error ?? '';
  const hasKey = Boolean((secrets[settings.provider] ?? '').trim());

  return (
    <div className="screen screen-with-nav flex flex-col">
      {/* Top bar matching reference UI */}
      <header className="flex items-center gap-2.5">
        <button type="button" className="icon-btn" onClick={() => setDrawerOpen(true)} aria-label="Menu">
          <Menu size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-extrabold text-[1.2rem] tracking-tight">Vani</span>
            <button
              type="button"
              onClick={() => setFlag('voice.liveMode', !liveMode)}
              className={`pill ${liveMode ? 'pill-accent' : ''}`}
              aria-pressed={liveMode}
              style={{ height: 22, padding: '0 8px', fontSize: '0.68rem', cursor: 'pointer', border: 0 }}
            >
              <Radio size={11} /> {liveMode ? 'Live' : '1-Turn'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSetting('wakeEnabled', !settings.wakeEnabled)}
            aria-label={settings.wakeEnabled ? 'Wake word band karo' : 'Wake word on karo'}
            aria-pressed={settings.wakeEnabled}
            className="tiny truncate flex items-center gap-1.5"
            style={{ color: wakeDot ? 'var(--accent)' : undefined, background: 'none', border: 0, padding: 0, cursor: 'pointer', maxWidth: '100%' }}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${wakeDot ? 'pulse' : ''}`}
              style={{ background: wakeDot ? 'var(--accent)' : 'var(--faint)' }}
            />
            <span className="truncate">{wakeLabel}</span>
          </button>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={() => void toggleBackgroundService()}
          aria-label={bgRunning ? 'Stop background voice service' : 'Start background voice service'}
          aria-pressed={bgRunning}
          title="Background Voice Service"
          style={{ color: bgRunning ? 'var(--ok)' : undefined }}
        >
          <ShieldCheck size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={() => navigate('notifications')} aria-label="Notifications">
          <Bell size={18} />
        </button>
      </header>

      {/* Free BYOK status banner */}
      <button
        type="button"
        className="card card-tight mt-2.5 flex items-center justify-between gap-2 w-full text-left"
        style={{ borderRadius: 18, padding: '9px 13px', cursor: 'pointer' }}
        onClick={() => navigate('settings/brain')}
      >
        <div className="min-w-0">
          <div className="text-[0.76rem] font-bold truncate">
            {hasKey ? `BYOK Live · ${settings.provider.toUpperCase()}` : `API key add karo · ${settings.provider.toUpperCase()}`}
          </div>
          <div className="tiny truncate">Bundled Silero VAD + DTLN-AEC · 22 skills · 8 plugins</div>
        </div>
        <span className="text-[0.74rem] font-bold accent shrink-0">{hasKey ? 'Brain →' : 'Setup →'}</span>
      </button>

      {settings.wakeEnabled && wake.error && (
        <div className="mt-2 flex items-start gap-2" role="alert">
          <TriangleAlert size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--danger)' }} />
          <p className="tiny" style={{ color: 'var(--text)' }}>
            {wake.error}
            {wake.status === 'blocked' && (
              <button type="button" className="btn btn-ghost btn-sm ml-1" style={{ height: 24, padding: '0 6px' }} onClick={() => wake.retry()}>
                Dobara try karo
              </button>
            )}
          </p>
        </div>
      )}

      {/* Greeting + Mood pill */}
      <div className="mt-3 flex items-start justify-between gap-3">
        <div>
          <h1 className="h1" style={{ fontSize: '1.45rem', fontWeight: 800 }}>
            {greeting(hour)}, {displayName}
          </h1>
          <button
            type="button"
            onClick={toggleVoice}
            className="tiny mt-0.5 text-left"
            style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', color: anyLiveActive ? 'var(--accent)' : 'var(--muted)' }}
          >
            {anyLiveActive ? 'Live session ON — rokne ke liye tap karo' : 'Mic mute hai — Live baat ke liye tap karo'}
          </button>
        </div>
        <button
          type="button"
          className="card card-tight shrink-0 text-center"
          onClick={() => setMoodSheet(true)}
          style={{ cursor: 'pointer', padding: '7px 11px', borderRadius: 15 }}
        >
          <div className="text-[0.72rem] font-bold accent flex items-center gap-1">
            <Sparkles size={11} /> {mood.emojiFree}
          </div>
          <div className="tiny font-semibold">{mood.name}</div>
        </button>
      </div>

      {/* Centerpiece Vani Orb stage */}
      <div className="relative flex-1 flex flex-col items-center justify-center min-h-[220px]">
        <button
          type="button"
          onClick={toggleVoice}
          className={`relative rounded-full outline-none active:scale-[0.97] transition-transform ${dancing ? 'orb-dance' : ''}`}
          aria-label={`Vani orb, ${orbState}. Tap to ${dictation.listening ? 'stop listening' : anyLiveActive ? 'interrupt or stop' : 'start listening'}`}
        >
          <Orb state={orbState} styleId={settings.orbStyle} size={210} />
        </button>
        <div className="text-center -mt-2 relative z-10 pointer-events-none px-4 max-w-[330px]">
          <div className="font-bold text-[0.9rem]">
            {orbState === 'idle' ? `Ready, ${displayName}` : ORB_STATE_LABEL[orbState]}
          </div>
          <div className="tiny">{orbHint}</div>
          {dictation.listening && showTranscript && dictation.partial && (
            <div className="mt-1 text-[0.86rem] leading-snug" style={{ color: 'var(--text)' }} aria-live="polite" data-testid="home-partial">
              “{dictation.partial}”
            </div>
          )}
        </div>
        <div className="w-[190px] mt-1 h-7">
          <Waveform active={dictation.listening || tts.speaking} level={dictation.listening ? dictation.rms : null} height={28} />
        </div>

        {/* Live Voice Conversation Card (stays right on Home!) */}
        {(liveUserText || liveReplyText || liveError) && (
          <div className="card card-tight w-full mt-2" data-testid="home-live-card" style={{ borderRadius: 18, padding: '10px 12px', maxHeight: 150, overflowY: 'auto' }}>
            {liveUserText && <div className="tiny font-semibold truncate" style={{ color: 'var(--muted)' }}>You: {liveUserText}</div>}
            {liveReplyText && (
              <div className="text-[0.84rem] leading-snug mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                {liveReplyText}
              </div>
            )}
            {liveChips.length > 0 && (
              <div className="flex gap-1 flex-wrap mt-1.5">
                {liveChips.map((c, i) => (
                  <span key={`${c.name}-${i}`} className={`pill ${c.ok ? 'pill-ok' : 'pill-warn'}`} style={{ fontSize: '0.66rem' }}>
                    {c.label}
                  </span>
                ))}
              </div>
            )}
            {liveError && !liveReplyText.includes(liveError.message) && (
              <div className="tiny mt-1 flex items-center justify-between gap-2" role="alert" style={{ color: 'var(--danger)' }}>
                <span>{liveError.message}</span>
                {liveError.code === 'no_key' && (
                  <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={() => navigate('settings/brain')}>
                    <KeyRound size={12} /> Key daalo
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 mt-1.5">
              <button type="button" className="tiny accent font-bold" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => navigate('chat')}>
                Chat me dekho →
              </button>
              {anyLiveActive && (
                <button type="button" className="btn btn-sm" style={{ height: 24, padding: '0 8px' }} onClick={stopLiveSession}>
                  <Square size={10} fill="currentColor" /> Stop Live
                </button>
              )}
            </div>
          </div>
        )}

        {speakNotice && !dictation.listening && !liveError && (
          <p className="tiny text-center mt-1" role="alert" style={{ color: dictation.error ? 'var(--danger)' : 'var(--muted)' }}>
            {commandMode ? 'Wake word ke baad kuch sunai nahi diya — dobara bolo.' : speakNotice}
          </p>
        )}
      </div>

      {/* 3 Quick pills */}
      <div className="grid grid-cols-3 gap-2">
        {QUICK_PILLS.map((q) => {
          const Icon = q.icon;
          return (
            <button
              key={q.label}
              type="button"
              className="chip justify-center"
              onClick={() => {
                if (q.action.startsWith('route:')) navigate(q.action.slice(6));
                else pushToChatAndNavigate(q.action.slice(5));
              }}
            >
              <Icon size={14} className="accent" /> {q.label}
            </button>
          );
        })}
      </div>

      {/* 3 Mini info cards */}
      <div className="grid grid-cols-3 gap-2.5 mt-2">
        <button
          type="button"
          className="card card-tight text-left"
          style={{ cursor: 'pointer', padding: '9px 10px' }}
          onClick={() => pushToChatAndNavigate('Aaj ka mausam batao')}
        >
          <div className="tiny flex items-center gap-1"><CloudSun size={12} className="accent" /> Mausam</div>
          <div className="font-bold text-[0.88rem] mt-0.5">Live</div>
        </button>
        <button
          type="button"
          className="card card-tight text-left"
          style={{ cursor: 'pointer', padding: '9px 10px' }}
          onClick={() => navigate('settings/skills')}
        >
          <div className="tiny">Aaj · {nowDate.toLocaleDateString('en-IN', { month: 'short' })}</div>
          <div className="font-extrabold text-[0.98rem] mt-0.5">{nowDate.getDate()}</div>
        </button>
        <button
          type="button"
          className="card card-tight text-left"
          style={{ cursor: 'pointer', padding: '9px 10px' }}
          onClick={() => navigate('settings/persona')}
        >
          <div className="tiny">Mood</div>
          <div className="font-bold text-[0.86rem] mt-0.5 truncate">{mood.name}</div>
        </button>
      </div>

      {/* Docked neumorphic input bar */}
      <form
        className="mt-2 flex items-center gap-2"
        onSubmit={(e) => { e.preventDefault(); pushToChatAndNavigate(draft); }}
      >
        <div className="relative flex-1 flex items-center">
          <button
            type="button"
            className="absolute left-2.5 grid place-items-center"
            style={{ width: 32, height: 32, border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}
            onClick={() => navigate('scan')}
            aria-label="Scan or attach image"
          >
            <Paperclip size={17} />
          </button>
          <input
            className="input"
            style={{ height: 44, borderRadius: 999, paddingLeft: 42, paddingRight: 48 }}
            placeholder={dictation.listening ? 'Sun rahi hoon… bol do' : 'Vani se kuch bhi poochho…'}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Message Vani"
            enterKeyHint="send"
          />
          <button
            type="submit"
            className="absolute right-1.5 grid place-items-center rounded-full"
            style={{
              width: 34, height: 34, border: 0, cursor: 'pointer',
              background: draft.trim() ? 'linear-gradient(135deg, var(--accent), var(--accent-2))' : 'var(--surface-3)',
              color: draft.trim() ? '#fff' : 'var(--faint)',
            }}
            aria-label="Send"
            disabled={!draft.trim()}
          >
            {draft.trim() ? <Send size={15} /> : <ArrowUp size={16} />}
          </button>
        </div>
      </form>

      <AppDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <Sheet open={moodSheet} onClose={() => setMoodSheet(false)} title="Aaj ka mood">
        <p className="sub mb-3">Mood se Vani ke replies ka tone badalta hai (system prompt me jaata hai).</p>
        <div className="grid grid-cols-2 gap-2.5">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              className="card card-tight text-left"
              onClick={() => { setSetting('mood', m.id as MoodId); setMoodSheet(false); }}
              style={{ borderColor: settings.mood === m.id ? 'var(--accent)' : undefined, cursor: 'pointer' }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[0.9rem]">{m.name}</span>
                {settings.mood === m.id && <Check size={16} className="accent" />}
              </div>
              <p className="tiny mt-1">{m.hint}</p>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
