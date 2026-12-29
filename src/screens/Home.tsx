import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot, Brain, Check, Crown, Home, KeyRound, Maximize2, Mic, Minimize2, MoreHorizontal,
  PictureInPicture2, Play, Puzzle, Radio, Send, Settings, Sparkles, Square, Trash2, TriangleAlert, Wifi,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Orb } from '../ui/Orb';
import { Avatar3D } from '../ui/Avatar3D';
import { Waveform } from '../ui/Waveform';
import { AppDrawer } from '../ui/AppDrawer';
import { consumePendingMicToggle, emitMicListening } from '../ui/BottomNav';
import { Sheet } from '../ui/kit';
import { ORB_STATE_LABEL, type OrbState } from '../lib/orbs';
import { MOODS, getMood, type MoodId } from '../lib/moods';
import { styleToneHint } from '../lib/stylePresets';
import { makeId, type ChatToolChip } from '../store/state';
import { PINNED_GEMINI_MODEL, PROVIDER_LABELS, resolveModel } from '../lib/ai/catalog';
import { runChat } from '../lib/ai/agent';
import { buildFallbackChain } from '../lib/ai/fallback';
import { buildSystemPrompt } from '../lib/ai/providers';
import { missingKeyError, toAiError } from '../lib/ai/errors';
import { getDeviceBridge, getActiveToolsWithPlugins, nowPromptBlock, runTool, type ToolContext } from '../lib/tools';
import { buildSkillIndexPrompt } from '../lib/skills/engine';
import { VaniAudioEngine, VaniAutomation, isNativeAndroid } from '../lib/native';
import { getMayaVoiceById, loadSelectedMayaVoiceId } from '../lib/voice/mayaVoices';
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

const EXPRESSION_BTNS: { id: MoodId; emoji: string; label: string }[] = [
  { id: 'happy', emoji: '😊', label: 'Happy' },
  { id: 'chill', emoji: '🤔', label: 'Thinking' },
  { id: 'dramatic', emoji: '😲', label: 'Surprised' },
  { id: 'sulky', emoji: '😢', label: 'Sad' },
];

const SPECIAL_FEATURES = [
  'Natural Hindi + English Voice',
  '3D Animated Avatar',
  'Smart AI Companion',
  'Voice & Chat Assistant',
  'Tools & Plugins',
  'Emotions & Expressions',
  'Offline Support',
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
  const [fullScreen, setFullScreen] = useState(false);
  const [showOrbMode, setShowOrbMode] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const liveRetryRef = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    const onNet = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
    };
  }, []);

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
    // Give Android AudioRecord / TextToSpeech hardware time to release before reopening SpeechRecognizer.
    window.setTimeout(() => {
      if (liveActiveRef.current && !liveAbortRef.current) {
        void dictation.start();
      }
    }, 360);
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
      const byeId = makeId('bye');
      setLiveUserText(trimmed);
      setLiveReplyText('Theek hai, sunna band kar diya.');
      stopLiveSession();
      void enqueueSpeechChunk({
        sessionId: byeId,
        text: 'Theek hai, sunna band kar diya.',
        lang: voiceLang,
        rate: settings.ttsRate,
        pitch: settings.pitch,
        voice: savedVoice || undefined,
      }).catch(() => {});
      finishSpeechQueue(byeId);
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
      liveRetryRef.current = 0;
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
          window.setTimeout(() => {
            if (liveActiveRef.current && !liveAbortRef.current && !tts.speaking) {
              void dictation.start();
            }
          }, 360);
          return;
        }
        if (reason === 'error' && liveActiveRef.current && !liveAbortRef.current && liveRetryRef.current < 1) {
          liveRetryRef.current += 1;
          window.setTimeout(() => {
            if (liveActiveRef.current && !liveAbortRef.current && !tts.speaking) {
              void dictation.start();
            }
          }, 420);
          return;
        }
        if (reason === 'error' || reason === 'cancelled') {
          liveRetryRef.current = 0;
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
  const useAvatar3d = flags['ui.avatar3d'] === true;
  const providerLabel = PROVIDER_LABELS[settings.provider];
  const activeModel = resolveModel(settings.models, settings.provider);
  const mayaVoice = getMayaVoiceById(loadSelectedMayaVoiceId());

  const replayLastReply = () => {
    const text = liveReplyText.trim() || `Hello ${displayName}! Main VANI hoon. Bolo, aaj kya madad karun?`;
    const id = makeId('replay');
    void enqueueSpeechChunk({
      sessionId: id,
      text,
      lang: voiceLang,
      rate: settings.ttsRate || mayaVoice.rate,
      pitch: settings.pitch || mayaVoice.pitch,
      voice: savedVoice || undefined,
    }).catch(() => {});
    finishSpeechQueue(id);
  };

  const clearLiveOverlay = () => {
    setLiveUserText('');
    setLiveReplyText('');
    setLiveChips([]);
    setLiveError(null);
    setDraft('');
  };

  const clockStr = nowTick.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const dateStr = nowTick.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const isGeminiPinned = settings.provider === 'gemini' && activeModel === PINNED_GEMINI_MODEL;

  return (
    <div className="cyber-home">
      {/* Full-bleed neon companion portrait background */}
      <div className="cyber-hero-bg" data-state={orbState} aria-hidden="true">
        {!showOrbMode ? (
          <img src="./vani-hero.webp" alt="" className={`cyber-hero-img ${dancing ? 'orb-dance' : ''}`} />
        ) : useAvatar3d ? (
          <Avatar3D
            styleId={settings.orbStyle}
            state={orbState}
            mood={settings.mood}
            rms={dictation.listening ? dictation.rms : null}
            size={280}
            reduceMotion={settings.reduceMotion}
          />
        ) : (
          <Orb state={orbState} styleId={settings.orbStyle} size={260} />
        )}
        <div className="cyber-hero-vignette" />
      </div>

      {/* Top HUD bar */}
      <header className="cyber-top">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            className="cyber-logo-badge"
            onClick={() => setShowOrbMode((v) => !v)}
            aria-label="Toggle portrait or orb mode"
            title="Switch Portrait / Orb"
          >
            V
          </button>
          <div className="min-w-0">
            <div className="font-extrabold text-[1.1rem] tracking-wide leading-none flex items-center gap-1.5">
              <span>VANI</span>
              <button
                type="button"
                onClick={() => setFlag('voice.liveMode', !liveMode)}
                className="pill"
                aria-pressed={liveMode}
                style={{
                  height: 18, padding: '0 6px', fontSize: '0.58rem', cursor: 'pointer',
                  border: '1px solid rgba(56,189,248,0.55)',
                  background: liveMode ? 'rgba(56,189,248,0.28)' : 'rgba(15,23,42,0.55)',
                  color: '#e0f2fe',
                }}
              >
                <Radio size={9} /> {liveMode ? 'Live' : '1-Turn'}
              </button>
            </div>
            <div className="text-[0.66rem] leading-tight" style={{ color: '#bae6fd' }}>
              Your AI Companion
            </div>
            <div className="text-[0.6rem] italic opacity-85">Always with you…</div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className="cyber-status-pill cyber-glass">
            <span
              className="w-2 h-2 rounded-full"
              style={{ background: online ? '#22c55e' : '#f59e0b', boxShadow: online ? '0 0 8px #22c55e' : 'none' }}
            />
            <span>{online ? 'Online' : 'Offline'}</span>
            <Wifi size={12} style={{ color: online ? '#4ade80' : '#fbbf24' }} />
          </div>
          <div className="text-right leading-tight">
            <div className="font-bold text-[0.76rem] tabular-nums">{clockStr}</div>
            <div className="text-[0.58rem]" style={{ color: '#cbd5e1' }}>{dateStr}</div>
          </div>
        </div>
      </header>

      {/* Main Stage: Left Rail + Right Overlay Glass Panels */}
      {!fullScreen ? (
        <div className="cyber-stage">
          <nav className="cyber-rail" aria-label="Quick module rail">
            <button type="button" className="cyber-rail-btn cyber-glass" data-active="true" onClick={() => navigate('home')}>
              <Home size={16} />
              <span>Home</span>
            </button>
            <button type="button" className="cyber-rail-btn cyber-glass" onClick={() => navigate('settings/skills')}>
              <Bot size={16} />
              <span>Skills</span>
            </button>
            <button type="button" className="cyber-rail-btn cyber-glass" onClick={() => navigate('settings/plugins')}>
              <Puzzle size={16} />
              <span>Plugins</span>
            </button>
            <button type="button" className="cyber-rail-btn cyber-glass" onClick={() => navigate('tools/rag')}>
              <Brain size={16} />
              <span>Memory</span>
            </button>
            <button type="button" className="cyber-rail-btn cyber-glass" onClick={() => navigate('settings')}>
              <Settings size={16} />
              <span>Settings</span>
            </button>
            <button type="button" className="cyber-rail-btn cyber-glass" onClick={() => navigate('voice-studio')}>
              <Crown size={16} style={{ color: '#fbbf24' }} />
              <span>Voices</span>
            </button>
          </nav>

          <div className="cyber-overlay-col">
            {/* Greeting + Live Status / Model Lock */}
            <div className="flex flex-col items-end gap-1.5 w-full">
              <div className="flex items-start gap-1.5 justify-end w-full">
                <img src="./vani-avatar.webp" alt="Vani" className="cyber-mini-avatar" />
                <div className="cyber-bubble cyber-glass">
                  <div className="font-bold">Hello {displayName}! ♥</div>
                  <div style={{ color: '#dbeafe' }}>I am VANI. How can I help you today?</div>
                </div>
              </div>

              {/* Compact Gemini 2.5 Flash Pin + Wake toggle */}
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <button
                  type="button"
                  className="cyber-glass px-2 py-0.5 rounded-full text-[0.58rem] font-bold flex items-center gap-1"
                  style={{ color: isGeminiPinned ? '#7dd3fc' : '#fde68a', cursor: 'pointer' }}
                  onClick={() => {
                    if (isGeminiPinned) navigate('settings/brain');
                    else {
                      setSetting('provider', 'gemini');
                      setSetting('models', { ...settings.models, gemini: PINNED_GEMINI_MODEL });
                    }
                  }}
                >
                  <Sparkles size={9} />
                  {isGeminiPinned ? 'Gemini 2.5 Flash ✓' : `Pin ${PINNED_GEMINI_MODEL}`}
                </button>
                <button
                  type="button"
                  className="cyber-glass px-2 py-0.5 rounded-full text-[0.58rem] font-bold flex items-center gap-1"
                  aria-label={settings.wakeEnabled ? 'Wake word band karo' : 'Wake word on karo'}
                  aria-pressed={settings.wakeEnabled}
                  style={{ color: wakeDot ? '#4ade80' : '#cbd5e1', cursor: 'pointer' }}
                  onClick={() => setSetting('wakeEnabled', !settings.wakeEnabled)}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${wakeDot ? 'pulse' : ''}`} style={{ background: wakeDot ? '#4ade80' : '#64748b' }} />
                  {wakeLabel}
                </button>
              </div>

              {/* Live Voice / Transcript / Reply Bubbles */}
              {dictation.listening && showTranscript && dictation.partial && (
                <div className="cyber-bubble cyber-bubble-user" aria-live="polite" data-testid="home-partial">
                  “{dictation.partial}”
                </div>
              )}

              {(liveUserText || liveReplyText || liveError) && (
                <div className="w-full flex flex-col items-end gap-1.5" data-testid="home-live-card" style={{ maxHeight: 195, overflowY: 'auto' }}>
                  {liveUserText && (
                    <div className="cyber-bubble cyber-bubble-user">{liveUserText}</div>
                  )}
                  {liveReplyText && (
                    <div className="flex items-start gap-1.5 justify-end w-full">
                      <img src="./vani-avatar.webp" alt="Vani" className="cyber-mini-avatar" />
                      <div className="cyber-bubble cyber-glass" style={{ whiteSpace: 'pre-wrap' }}>
                        {liveReplyText}
                      </div>
                    </div>
                  )}
                  {liveChips.length > 0 && (
                    <div className="flex gap-1 flex-wrap justify-end">
                      {liveChips.map((c, i) => (
                        <span key={`${c.name}-${i}`} className="cyber-glass px-2 py-0.5 rounded-full text-[0.58rem]">
                          {c.label}
                        </span>
                      ))}
                    </div>
                  )}
                  {liveError && !liveReplyText.includes(liveError.message) && (
                    <div className="cyber-bubble cyber-glass flex items-center gap-2" role="alert" style={{ borderColor: '#f43f5e', color: '#fecdd3' }}>
                      <span>{liveError.message}</span>
                      {liveError.code === 'no_key' && (
                        <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={() => navigate('settings/brain')}>
                          <KeyRound size={11} /> Key
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {settings.wakeEnabled && wake.error && (
                <div className="cyber-bubble cyber-glass flex items-start gap-1.5" role="alert" style={{ borderColor: '#f43f5e' }}>
                  <TriangleAlert size={12} className="shrink-0 mt-0.5" style={{ color: '#fb7185' }} />
                  <span>{wake.error}</span>
                </div>
              )}

              {speakNotice && !dictation.listening && !liveError && (
                <div className="cyber-bubble cyber-glass" role="alert" style={{ color: '#fde68a' }}>
                  {commandMode ? 'Wake word ke baad kuch sunai nahi diya — dobara bolo.' : speakNotice}
                </div>
              )}
            </div>

            {/* Bottom-right: Special Features (when idle) + Waveform + 4 Expression Mood Buttons */}
            <div className="flex flex-col items-end gap-1.5 w-full">
              {!liveReplyText && !liveUserText && !dictation.listening && (
                <div className="cyber-glass rounded-2xl px-2.5 py-2 text-[0.62rem] max-w-[205px] w-full">
                  <div className="font-bold text-[0.68rem] mb-1 flex items-center gap-1" style={{ color: '#fde047' }}>
                    ★ My Special Features:
                  </div>
                  <div className="grid gap-0.5">
                    {SPECIAL_FEATURES.map((feat) => (
                      <div key={feat} className="flex items-center gap-1.5 leading-tight" style={{ color: '#e2e8f0' }}>
                        <span className="text-[0.62rem]" style={{ color: '#4ade80' }}>✔</span>
                        <span className="truncate">{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 w-full">
                <span className="cyber-script-accent text-[0.72rem]">Always with you… ♥</span>
              </div>

              <div className="w-[155px] h-5">
                <Waveform active={dictation.listening || tts.speaking} level={dictation.listening ? dictation.rms : null} height={20} />
              </div>

              <div className="text-[0.65rem] font-bold" style={{ color: orbState === 'error' ? '#fb7185' : '#bae6fd' }}>
                {orbState === 'idle' ? `Ready, ${displayName}` : ORB_STATE_LABEL[orbState]} · {orbHint}
              </div>

              <div className="cyber-mood-row" role="group" aria-label="Vani mood expressions">
                {EXPRESSION_BTNS.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    className="cyber-mood-btn cyber-glass"
                    data-active={settings.mood === ex.id}
                    onClick={() => setSetting('mood', ex.id)}
                  >
                    <span className="text-[1rem] leading-none">{ex.emoji}</span>
                    <span>{ex.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Compact glass message bar */}
      {!fullScreen && (
        <form
          className="cyber-input-bar cyber-glass"
          onSubmit={(e) => { e.preventDefault(); pushToChatAndNavigate(draft); }}
        >
          <input
            placeholder={dictation.listening ? 'Sun rahi hoon… bol do' : `${providerLabel} (${activeModel}) se kuch bhi poochho…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Message Vani"
            enterKeyHint="send"
          />
          <button
            type="button"
            className="text-[0.62rem] font-bold px-2 py-1 rounded-full"
            style={{ background: 'rgba(56,189,248,0.18)', color: '#bae6fd', border: 0, cursor: 'pointer' }}
            onClick={() => navigate('chat')}
          >
            Chat
          </button>
          <button
            type="submit"
            className="grid place-items-center rounded-full"
            style={{
              width: 30, height: 30, border: 0, cursor: 'pointer',
              background: draft.trim() ? 'linear-gradient(135deg, #38bdf8, #a855f7)' : 'rgba(255,255,255,0.12)',
              color: '#fff',
            }}
            aria-label="Send"
            disabled={!draft.trim()}
          >
            <Send size={13} />
          </button>
        </form>
      )}

      {/* Bottom Neon Glass Control Dock */}
      <footer className="cyber-dock cyber-glass" aria-label="Main voice dock">
        <button type="button" className="cyber-dock-btn" onClick={replayLastReply} aria-label="Play last reply">
          <span className="cyber-dock-icon"><Play size={15} /></span>
          <span>Play</span>
        </button>
        <button type="button" className="cyber-dock-btn" onClick={stopLiveSession} aria-label="Stop speaking or listening">
          <span className="cyber-dock-icon"><Square size={14} fill="currentColor" /></span>
          <span>Stop</span>
        </button>
        <button type="button" className="cyber-dock-btn" onClick={clearLiveOverlay} aria-label="Clear reply">
          <span className="cyber-dock-icon"><Trash2 size={15} /></span>
          <span>Clear</span>
        </button>

        <div className="cyber-mic-wrap">
          <button
            type="button"
            className="cyber-mic-fab nav-mic-fab"
            data-live={dictation.listening || liveActive}
            aria-label={dictation.listening || liveActive ? 'Stop listening' : 'Speak to Vani'}
            onClick={toggleVoice}
          >
            {dictation.listening || liveActive ? <Square size={22} fill="currentColor" /> : <Mic size={26} strokeWidth={2.2} />}
          </button>
          <span className="text-[0.6rem] font-bold mt-1" style={{ color: '#e0f2fe' }}>
            {dictation.listening ? 'Listening…' : liveActive ? 'Live ON' : 'Tap to Speak'}
          </span>
        </div>

        <button
          type="button"
          className="cyber-dock-btn"
          onClick={() => void toggleBackgroundService()}
          aria-label="Toggle background voice mode"
          aria-pressed={bgRunning}
        >
          <span
            className="cyber-dock-icon"
            style={{ borderColor: bgRunning ? '#4ade80' : undefined, color: bgRunning ? '#4ade80' : undefined }}
          >
            <PictureInPicture2 size={15} />
          </span>
          <span>{bgRunning ? 'BG ON' : 'Float'}</span>
        </button>
        <button type="button" className="cyber-dock-btn" onClick={() => setFullScreen((v) => !v)} aria-label="Toggle full screen">
          <span className="cyber-dock-icon">{fullScreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</span>
          <span>{fullScreen ? 'Exit' : 'Full'}</span>
        </button>
        <button type="button" className="cyber-dock-btn" onClick={() => setDrawerOpen(true)} aria-label="More modules">
          <span className="cyber-dock-icon"><MoreHorizontal size={16} /></span>
          <span>More</span>
        </button>
      </footer>

      {!hasKey && !fullScreen && (
        <div className="sr-only">{providerLabel} key not set</div>
      )}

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
