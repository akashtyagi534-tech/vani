import { useEffect, useRef, useState } from 'react';
import {
  Bell, BookOpen, Check, CloudSun, GraduationCap, KeyRound, Lock, Menu, Music, Paperclip,
  PictureInPicture2, Play, Radio, Send, Sparkles, Square, Trash2, TriangleAlert, Zap,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { Orb } from '../ui/Orb';
import { Avatar3D } from '../ui/Avatar3D';
import { HeaderAvatar } from '../ui/HeaderAvatar';
import { Waveform } from '../ui/Waveform';
import { AppDrawer } from '../ui/AppDrawer';
import { consumePendingMicToggle, emitMicListening } from '../ui/BottomNav';
import { Sheet } from '../ui/kit';
import { ORB_STATE_LABEL, type OrbState } from '../lib/orbs';
import { MOODS, getMood, type MoodId } from '../lib/moods';
import {
  PERSONALITY_MODES,
  PERSONALITY_MODE_KEY,
  PERSONALITY_NICKNAME_KEY,
  buildUnifiedCompanionPrompt,
  cleanNickname,
  cleanPersonalityMode,
  detectConversationEmotion,
  getGreetingLine,
  getInputPlaceholder,
  getOfflineReply,
  getPersonalityModeMeta,
  getReplayFallback,
  getStopReply,
  resolveEffectiveProsody,
  resolveUserName,
  type PersonalityModeId,
} from '../lib/personality/engine';
import { makeId, type ChatToolChip } from '../store/state';
import { PINNED_GEMINI_MODEL, PROVIDER_LABELS, resolveModel } from '../lib/ai/catalog';
import { runChat } from '../lib/ai/agent';
import { buildFallbackChain } from '../lib/ai/fallback';
import { missingKeyError, toAiError } from '../lib/ai/errors';
import { getDeviceBridge, getActiveToolsWithPlugins, nowPromptBlock, runTool, type ToolContext } from '../lib/tools';
import { fetchWeather } from '../lib/tools/weather';
import { buildSkillIndexPrompt } from '../lib/skills/engine';
import { VaniAudioEngine, VaniAutomation, isNativeAndroid } from '../lib/native';
import {
  VOICE_NORMAL_PROFILE_KEY,
  getMayaVoiceById,
  loadSelectedMayaVoiceId,
} from '../lib/voice/mayaVoices';
import {
  GF_MODE_ACTIVE_KEY,
  GF_MODE_PENDING_KEY,
  VOICE_MODE_BLOCKED_REPLY,
  isVoiceModeChangeBlocked,
} from '../lib/relationshipMode';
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
  { label: 'Gaane', icon: Music, action: 'route:vibes' },
  { label: 'Padhai', icon: GraduationCap, action: 'route:settings/study' },
  { label: 'Journal', icon: BookOpen, action: 'route:tools/files' },
];

export function HomeScreen() {
  const { data, navigate, setSetting, setFlag, setValue, dispatch } = useApp();
  const { settings, flags, values, secrets } = data;
  const [moodSheet, setMoodSheet] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dancing, setDancing] = useState(false);
  const [draft, setDraft] = useState('');
  const [commandMode, setCommandMode] = useState(false);
  const [weatherInfo, setWeatherInfo] = useState<{ temp: string; label: string; humidity: string } | null>(null);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [nowTick, setNowTick] = useState(() => new Date());
  const [isNetOffline, setIsNetOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );
  const liveRetryRef = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 30_000);
    const onOnline = () => setIsNetOffline(false);
    const onOffline = () => setIsNetOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshWeather = async () => {
    if (weatherBusy) return;
    setWeatherBusy(true);
    try {
      const city = typeof values['personal.city'] === 'string' && values['personal.city'].trim()
        ? values['personal.city'].trim()
        : 'Delhi';
      const w = await fetchWeather(city);
      setWeatherInfo({
        temp: `${Math.round(w.tempC)}°`,
        label: w.condition,
        humidity: w.humidity !== null ? `${Math.round(w.humidity)}%` : '—',
      });
    } catch {
      /* offline or unavailable — keep calm fallback */
    } finally {
      setWeatherBusy(false);
    }
  };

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
  const hour = nowTick.getHours();
  const displayName = resolveUserName(settings.userName);
  const personalityMode = cleanPersonalityMode(values[PERSONALITY_MODE_KEY], values[GF_MODE_ACTIVE_KEY]);
  const personalityMeta = getPersonalityModeMeta(personalityMode);
  const userNickname = cleanNickname(values[PERSONALITY_NICKNAME_KEY]);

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
      const curData = dataRef.current;
      const curMode = cleanPersonalityMode(curData.values[PERSONALITY_MODE_KEY], curData.values[GF_MODE_ACTIVE_KEY]);
      const curNick = cleanNickname(curData.values[PERSONALITY_NICKNAME_KEY]);
      const byeProsody = resolveEffectiveProsody({
        mode: curMode,
        userPitch: curData.settings.pitch,
        userRate: curData.settings.ttsRate,
        emotion: 'caring',
        profileId: curData.values[VOICE_NORMAL_PROFILE_KEY],
      });
      const byeText = getStopReply(curMode, curData.settings.userName, curNick);
      setLiveUserText(trimmed);
      setLiveReplyText(byeText);
      stopLiveSession();
      void enqueueSpeechChunk({
        sessionId: byeId,
        text: byeText,
        lang: voiceLang,
        rate: byeProsody.rate,
        pitch: byeProsody.pitch,
        voice: savedVoice || undefined,
      }).catch(() => {});
      finishSpeechQueue(byeId);
      return;
    }

    if (isVoiceModeChangeBlocked(trimmed)) {
      const guardId = makeId('guard');
      setLiveUserText(trimmed);
      setLiveReplyText(VOICE_MODE_BLOCKED_REPLY);
      setLiveChips([{ name: 'secret_mode_guard', label: 'Protected · Settings only', ok: false }]);
      void enqueueSpeechChunk({
        sessionId: guardId,
        text: VOICE_MODE_BLOCKED_REPLY,
        lang: voiceLang,
        rate: dataRef.current.settings.ttsRate,
        pitch: dataRef.current.settings.pitch,
        voice: savedVoice || undefined,
      }).catch(() => {});
      finishSpeechQueue(guardId);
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
      memories: cur.memories.map((m) => m.text),
    };

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    // Vani Ultra 4.0: ALWAYS try deterministic local Class 1 / Class 2 execution FIRST,
    // even when internet is ON and a cloud AI key is configured (zero wasted cloud calls).
    setLiveThinking(true);
    void runOfflineCommand(trimmed, toolCtx, { allowSkillFallback: !key || isOffline }).then((off) => {
      if (off.handled && off.intent && off.outcome) {
        setLiveThinking(false);
        const reply = off.outcome.summary;
        const modeTag = off.executionClass === 'local-knowledge' ? 'Local Knowledge' : 'Local';
        setLiveReplyText(reply);
        setLiveChips([
          { name: off.intent.tool, label: `${off.intent.label} · ${modeTag}`, ok: off.outcome.ok && !off.outcome.blocked },
        ]);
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
          patch: {
            pending: false,
            tools: [{ name: off.intent.tool, label: off.intent.label, ok: off.outcome.ok && !off.outcome.blocked }],
          },
        });
        dispatch({
          type: 'LOG_DECISION',
          entry: {
            id: makeId('log'),
            ts: Date.now(),
            kind: off.outcome.blocked ? 'blocked' : off.outcome.ok ? 'action' : 'info',
            title: `${off.intent.label} (${modeTag.toLowerCase()})`,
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

      if (!key || isOffline) {
        setLiveThinking(false);
        const curMode = cleanPersonalityMode(cur.values[PERSONALITY_MODE_KEY], cur.values[GF_MODE_ACTIVE_KEY]);
        const err = !key
          ? missingKeyError(PROVIDER_LABELS[provider])
          : { code: 'offline', message: getOfflineReply(curMode) };
        dispatch({
          type: 'END_REPLY',
          conversationId: convId,
          messageId: assistantId,
          patch: { pending: false, errorCode: err.code, error: err.message },
        });
        setLiveError({ code: err.code, message: err.message });
        liveActiveRef.current = false;
        setLiveActive(false);
        return;
      }

      startOnlineTurn();
    });

    const startOnlineTurn = () => {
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
    const companion = buildUnifiedCompanionPrompt({
      userName: cur.settings.userName,
      latestUserText: trimmed,
      memories: cur.memories.map((m) => m.text),
      moodId: cur.settings.mood,
      values: cur.values,
      flags: cur.flags,
      historyTexts: history.map((t) => t.text),
      nowLine: nowPromptBlock(Date.now()),
      toolsEnabled: toolsOn,
      toolHints: activeTools.map((t) => `${t.name}: ${t.description}`),
      skillsPrompt: buildSkillIndexPrompt(cur.installedSkills),
    });
    const system = companion.system;
    const turnProsody = resolveEffectiveProsody({
      mode: companion.mode,
      userPitch: cur.settings.pitch,
      userRate: cur.settings.ttsRate,
      emotion: companion.emotion,
      profileId: cur.values[VOICE_NORMAL_PROFILE_KEY],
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
          rate: turnProsody.rate,
          pitch: turnProsody.pitch,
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

  // Listen to native battery/charging/headset/Bluetooth system events while foregrounded.
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let alive = true;
    let handle: { remove: () => Promise<void> } | null = null;
    void VaniAutomation.addListener('systemEvent', (ev) => {
      if (!alive || !ev?.message) return;
      setLiveReplyText(ev.message);
      setLiveChips([{ name: ev.type, label: ev.title || 'System Event', ok: true }]);
      dispatch({
        type: 'LOG_DECISION',
        entry: {
          id: makeId('log'),
          ts: ev.ts || Date.now(),
          kind: 'info',
          title: ev.title || 'System Event',
          why: ev.message,
          tool: ev.type,
        },
      });
      if (ev.shouldSpeak && !dictation.listening) {
        const sid = makeId('sys');
        void enqueueSpeechChunk({
          sessionId: sid,
          text: ev.message,
          lang: voiceLang,
          rate: dataRef.current.settings.ttsRate,
          pitch: dataRef.current.settings.pitch,
          voice: savedVoice || undefined,
        }).catch(() => {});
        finishSpeechQueue(sid);
      }
    }).then((h) => {
      if (alive) handle = h;
      else void h.remove();
    }).catch(() => {});
    return () => {
      alive = false;
      void handle?.remove().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    const onVisibility = () => {
      if (document.hidden && !bgRunning) {
        liveActiveRef.current = false;
        setLiveActive(false);
        liveAbortRef.current?.abort();
        liveAbortRef.current = null;
        awaitingLiveTtsRef.current = false;
        stopBargeMonitor();
        stopSpeaking();
        dictation.cancel();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      emitMicListening(false);
      liveActiveRef.current = false;
      liveAbortRef.current?.abort();
      stopBargeMonitor();
      setCommandMode(false);
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgRunning]);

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
    const text = liveReplyText.trim() || getReplayFallback(personalityMode, settings.userName, userNickname);
    const prosody = resolveEffectiveProsody({
      mode: personalityMode,
      userPitch: settings.pitch || mayaVoice.pitch,
      userRate: settings.ttsRate || mayaVoice.rate,
      emotion: detectConversationEmotion(text, settings.mood),
      profileId: values[VOICE_NORMAL_PROFILE_KEY],
    });
    const id = makeId('replay');
    void enqueueSpeechChunk({
      sessionId: id,
      text,
      lang: voiceLang,
      rate: prosody.rate,
      pitch: prosody.pitch,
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

  const dayNum = nowTick.getDate();
  const daySub = nowTick.toLocaleDateString('en-GB', { weekday: 'short', month: 'short' });
  const isGeminiPinned = settings.provider === 'gemini' && activeModel === PINNED_GEMINI_MODEL;
  const batterySaverOn = Boolean(flags['battery.lowPowerMode']);
  const allow3d = !batterySaverOn || flags['battery.keep3d'] !== false;
  const characterMode = typeof values['appearance.characterMode'] === 'string'
    ? values['appearance.characterMode']
    : 'portrait';
  const showPortrait = characterMode === 'portrait';
  const show3d = !showPortrait && useAvatar3d && allow3d;

  const statusLine =
    orbState === 'listening'
      ? 'Sun rahi hoon…'
      : orbState === 'thinking'
        ? 'Soch rahi hoon…'
        : orbState === 'speaking'
          ? 'Bol rahi hai…'
          : orbState === 'error'
            ? 'Awaaz ya jawab me dikkat aayi'
            : wakeDot
              ? wakeLabel
              : `Ready · ${orbHint}`;

  const runQuickPill = (action: string) => {
    if (action.startsWith('route:')) {
      navigate(action.slice(6));
      return;
    }
    if (action.startsWith('chat:')) {
      pushToChatAndNavigate(action.slice(5));
    }
  };

  return (
    <div className="screen screen-with-nav flex flex-col">
      {/* Live animated rainbow Edge Glow frame */}
      {flags['appearance.edgeGlow'] !== false && (dictation.listening || tts.speaking || liveActive || liveThinking) && (
        <div className="vani-edge-glow" aria-hidden="true" data-testid="vani-edge-glow" />
      )}
      {/* Top Header — exact Frost neumorphic layout */}
      <header className="flex items-center justify-between gap-2.5 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            className="icon-btn shrink-0"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
          >
            <Menu size={19} />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-[1.45rem] font-extrabold leading-none" style={{ letterSpacing: '-0.03em' }}>
                Vani
              </h1>
              <button
                type="button"
                onClick={() => setFlag('voice.liveMode', !liveMode)}
                className="pill"
                aria-pressed={liveMode}
                style={{
                  height: 22,
                  padding: '0 8px',
                  fontSize: '0.64rem',
                  cursor: 'pointer',
                  background: liveMode ? 'var(--accent-soft)' : 'var(--surface)',
                  color: liveMode ? 'var(--accent)' : 'var(--muted)',
                  borderColor: liveMode ? 'var(--accent)' : 'var(--border)',
                }}
              >
                <Radio size={10} /> {liveMode ? 'Live' : '1-Turn'}
              </button>
            </div>
            <button
              type="button"
              className="tiny flex items-center gap-1 mt-0.5 truncate"
              style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
              aria-label={settings.wakeEnabled ? 'Wake word band karo' : 'Wake word on karo'}
              aria-pressed={settings.wakeEnabled}
              onClick={() => setSetting('wakeEnabled', !settings.wakeEnabled)}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${wakeDot ? 'pulse' : ''}`}
                style={{ background: wakeDot ? '#22c55e' : 'var(--muted)' }}
              />
              <span className="truncate">{wakeLabel}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            className="icon-btn icon-btn-sm"
            onClick={() => void toggleBackgroundService()}
            aria-label="Toggle background voice mode"
            aria-pressed={bgRunning}
            title={bgRunning ? 'Background ON' : 'Start background mode'}
            style={{
              width: 34,
              height: 34,
              color: bgRunning ? '#16a34a' : undefined,
              borderColor: bgRunning ? '#86efac' : undefined,
            }}
          >
            <PictureInPicture2 size={15} />
          </button>
          <div className="flex items-center relative">
            <button
              type="button"
              className="icon-btn"
              onClick={() => navigate('notifications')}
              aria-label="Notifications"
              style={{ width: 38, height: 38, marginRight: -10, zIndex: 1 }}
            >
              <Bell size={16} />
            </button>
            <HeaderAvatar size={48} />
          </div>
        </div>
      </header>

      {/* Tinted BYOK / Model Status Banner (zero fake paywall) */}
      <div className="home-banner-pill mb-3">
        <Lock size={15} className="accent shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-[0.76rem] font-extrabold leading-tight truncate">
            {isNetOffline
              ? 'Offline Mode · Local commands ON'
              : hasKey
                ? `Online · ${providerLabel} BYOK`
                : `Online · Local commands free`}
          </div>
          <div className="tiny truncate">
            {isNetOffline
              ? 'Torch, battery, volume, media & skills bina internet'
              : isGeminiPinned
                ? 'Gemini 2.5 Flash ✓ · Local-first router active'
                : `${activeModel} · Local-first router active`}
          </div>
        </div>
        <button
          type="button"
          className="chip shrink-0"
          data-active="true"
          style={{ padding: '6px 11px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
          onClick={() => {
            if (hasKey && !isGeminiPinned && settings.provider === 'gemini') {
              setSetting('models', { ...settings.models, gemini: PINNED_GEMINI_MODEL });
            } else {
              navigate('settings/brain');
            }
          }}
        >
          {hasKey ? 'Brain' : 'Key daalo'}
        </button>
      </div>

      {/* Greeting + GF Mode + Mood/Energy Pill */}
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <div className="text-[1.06rem] font-semibold muted leading-tight">
            {getGreetingLine(personalityMode, hour, displayName)}
          </div>
          <div className="text-[1.68rem] font-extrabold leading-tight truncate" style={{ letterSpacing: '-0.03em' }}>
            {displayName}
          </div>
          <div className="tiny mt-0.5 flex items-center gap-1.5" style={{ color: orbState === 'error' ? 'var(--danger)' : 'var(--accent)' }}>
            <span className="font-semibold">{statusLine}</span>
            {batterySaverOn && <span className="pill" style={{ padding: '1px 6px', fontSize: '0.6rem' }}>Saver</span>}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <button
            type="button"
            className="chip flex items-center gap-1.5"
            style={{ padding: '6px 11px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
            onClick={() => setMoodSheet(true)}
            aria-label="Mood aur energy badlo"
          >
            <Zap size={12} className="accent" />
            <span>{mood.name}</span>
          </button>
          <button
            type="button"
            className="chip flex items-center gap-1"
            style={{
              padding: '4px 9px',
              fontSize: '0.66rem',
              fontWeight: 700,
              cursor: 'pointer',
              background: personalityMode === 'professional' ? 'var(--surface)' : personalityMode === 'cute-maya' ? 'rgba(99, 102, 241, 0.14)' : 'rgba(244, 114, 182, 0.16)',
              borderColor: personalityMode === 'professional' ? 'var(--border)' : personalityMode === 'cute-maya' ? '#818cf8' : '#f472b6',
              color: personalityMode === 'professional' ? 'var(--muted)' : personalityMode === 'cute-maya' ? '#4f46e5' : '#db2777',
            }}
            onClick={() => setMoodSheet(true)}
            aria-label="Personality mode badlo"
          >
            <span>{data.values[GF_MODE_ACTIVE_KEY] === 'intense' && personalityMode === 'girlfriend' ? '🔥 18+ GF' : personalityMode === 'girlfriend' ? '💖 GF Mode' : personalityMeta.badgeText}</span>
          </button>
        </div>
      </div>

      {/* Live Speech / Reply Overlay Card when active */}
      {(dictation.listening && showTranscript && dictation.partial) || liveUserText || liveReplyText || liveError || (settings.wakeEnabled && wake.error) || (speakNotice && !dictation.listening && !liveError) ? (
        <div className="card card-tight mt-2.5 grid gap-1.5" data-testid="home-live-card" style={{ borderRadius: 18 }}>
          {dictation.listening && showTranscript && dictation.partial && (
            <div className="text-[0.84rem] font-semibold accent" aria-live="polite" data-testid="home-partial">
              “{dictation.partial}”
            </div>
          )}
          {liveUserText && <div className="tiny font-semibold">Tum: {liveUserText}</div>}
          {liveReplyText && (
            <div className="text-[0.86rem] leading-snug" style={{ whiteSpace: 'pre-wrap' }}>
              {liveReplyText}
            </div>
          )}
          {liveChips.length > 0 && (
            <div className="flex gap-1 flex-wrap">
              {liveChips.map((c, i) => (
                <span key={`${c.name}-${i}`} className="pill" style={{ padding: '2px 7px', fontSize: '0.62rem' }}>
                  {c.label}
                </span>
              ))}
            </div>
          )}
          {liveError && !liveReplyText.includes(liveError.message) && (
            <div className="flex items-center gap-2 text-[0.78rem]" role="alert" style={{ color: 'var(--danger)' }}>
              <span className="flex-1">{liveError.message}</span>
              {liveError.code === 'no_key' && (
                <button type="button" className="btn btn-sm btn-primary shrink-0" onClick={() => navigate('settings/brain')}>
                  <KeyRound size={11} /> Key
                </button>
              )}
            </div>
          )}
          {settings.wakeEnabled && wake.error && (
            <div className="flex items-start gap-1.5 text-[0.76rem]" role="alert" style={{ color: 'var(--danger)' }}>
              <TriangleAlert size={13} className="shrink-0 mt-0.5" />
              <span>{wake.error}</span>
            </div>
          )}
          {speakNotice && !dictation.listening && !liveError && (
            <div className="tiny" role="alert" style={{ color: 'var(--warn)' }}>
              {commandMode ? 'Wake word ke baad kuch sunai nahi diya — dobara bolo.' : speakNotice}
            </div>
          )}
          <div className="flex items-center justify-end gap-1.5 pt-0.5">
            <button type="button" className="chip" style={{ padding: '4px 9px', fontSize: '0.68rem' }} onClick={replayLastReply} aria-label="Play last reply">
              <Play size={11} /> Play
            </button>
            <button type="button" className="chip" style={{ padding: '4px 9px', fontSize: '0.68rem' }} onClick={stopLiveSession} aria-label="Stop speaking or listening">
              <Square size={10} fill="currentColor" /> Stop
            </button>
            <button type="button" className="chip" style={{ padding: '4px 9px', fontSize: '0.68rem' }} onClick={clearLiveOverlay} aria-label="Clear reply">
              <Trash2 size={11} /> Clear
            </button>
          </div>
        </div>
      ) : null}

      {/* Center Avatar Stage — Vani portrait / Orb / 3D */}
      <div className="home-frost-stage flex-1">
        <div className="home-frost-glow" aria-hidden="true" />
        <button
          type="button"
          onClick={toggleVoice}
          aria-label={dictation.listening || liveActive ? 'Stop listening' : 'Speak to Vani'}
          style={{ background: 'transparent', border: 0, padding: 0, cursor: 'pointer', position: 'relative' }}
        >
          {showPortrait ? (
            <img
              src="./vani-hero.webp"
              alt="Vani companion"
              className={`home-frost-portrait ${dancing ? 'orb-dance' : ''}`}
            />
          ) : show3d ? (
            <Avatar3D
              styleId={settings.orbStyle}
              state={orbState}
              mood={settings.mood}
              rms={dictation.listening ? dictation.rms : null}
              size={224}
              reduceMotion={settings.reduceMotion}
            />
          ) : (
            <Orb styleId={settings.orbStyle} state={orbState} size={212} intensity={1.08} />
          )}
        </button>

        {(dictation.listening || tts.speaking) && (
          <div className="w-[150px] h-5 mt-2">
            <Waveform active={dictation.listening || tts.speaking} level={dictation.listening ? dictation.rms : null} height={20} />
          </div>
        )}
      </div>

      {/* 3 Quick Pills: Gaane · Padhai · Journal */}
      <div className="flex justify-center gap-2 mb-1">
        {QUICK_PILLS.map((pill) => {
          const Icon = pill.icon;
          return (
            <button
              key={pill.label}
              type="button"
              className="chip"
              style={{ padding: '7px 14px', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
              onClick={() => runQuickPill(pill.action)}
            >
              <Icon size={14} className="accent" />
              <span>{pill.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3 Mini Info Cards: Mausam · Aaj · Mood */}
      <div className="home-mini-grid">
        <button type="button" className="home-mini-card" onClick={() => void refreshWeather()}>
          <div className="tiny flex items-center gap-1 font-semibold">
            <CloudSun size={12} className="accent" /> Mausam
          </div>
          <div className="text-[1.18rem] font-extrabold leading-tight mt-1">
            {weatherInfo ? weatherInfo.temp : weatherBusy ? '…' : 'Tap'}
          </div>
          <div className="tiny truncate">
            {weatherInfo ? `${weatherInfo.label} · ${weatherInfo.humidity}` : 'Weather load karo'}
          </div>
        </button>

        <button type="button" className="home-mini-card" onClick={() => navigate('automation')}>
          <div className="tiny flex items-center gap-1 font-semibold">
            <Sparkles size={12} className="accent" /> Aaj
          </div>
          <div className="text-[1.18rem] font-extrabold leading-tight mt-1">{dayNum}</div>
          <div className="tiny truncate">{daySub}</div>
        </button>

        <button type="button" className="home-mini-card" onClick={() => setMoodSheet(true)}>
          <div className="tiny flex items-center gap-1 font-semibold">
            <Zap size={12} className="accent" /> Mood
          </div>
          <div className="text-[0.98rem] font-extrabold leading-tight mt-1 truncate">{mood.name}</div>
          <div className="tiny truncate">{mood.hint}</div>
        </button>
      </div>

      {/* Capsule Composer */}
      <form
        className="card card-tight flex items-center gap-2 mb-1"
        style={{ borderRadius: 999, padding: '6px 8px 6px 12px' }}
        onSubmit={(e) => {
          e.preventDefault();
          const msg = draft.trim();
          if (!msg) return;
          setDraft('');
          // Reply inline right on Home (speaking aloud + live card) instead of jumping away to Chat.
          runLiveVoiceTurn(msg);
        }}
      >
        <button
          type="button"
          className="icon-btn icon-btn-sm shrink-0"
          style={{ width: 32, height: 32 }}
          aria-label="Scan or attach file"
          onClick={() => navigate('scan')}
        >
          <Paperclip size={15} />
        </button>
        <input
          className="flex-1 min-w-0"
          style={{ border: 0, background: 'transparent', outline: 'none', color: 'var(--text)', font: 'inherit', fontSize: '0.88rem' }}
          placeholder={getInputPlaceholder(personalityMode, dictation.listening)}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label="Message Vani"
          enterKeyHint="send"
        />
        <button
          type="submit"
          className="grid place-items-center rounded-full shrink-0"
          style={{
            width: 34,
            height: 34,
            border: 0,
            cursor: 'pointer',
            background: draft.trim() ? 'linear-gradient(135deg, var(--accent-2), var(--accent))' : 'var(--surface-2)',
            color: draft.trim() ? '#fff' : 'var(--muted)',
          }}
          aria-label="Send"
          disabled={!draft.trim()}
        >
          <Send size={15} />
        </button>
      </form>

      {/* Keep reference unused lint clean */}
      <span className="sr-only">{ORB_STATE_LABEL[orbState]} · {mayaVoice.voiceName}</span>

      <AppDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <Sheet open={moodSheet} onClose={() => setMoodSheet(false)} title="Personality & Mood">
        <div className="eyebrow mb-2">Personality Mode</div>
        <div className="grid gap-2 mb-4" data-testid="home-personality-picker">
          {PERSONALITY_MODES.map((pm) => {
            const active = personalityMode === pm.id;
            return (
              <button
                key={pm.id}
                type="button"
                className="card card-tight text-left"
                aria-pressed={active}
                data-personality-mode={pm.id}
                onClick={() => {
                  const id: PersonalityModeId = pm.id;
                  setValue(PERSONALITY_MODE_KEY, id);
                  if (id === 'girlfriend') {
                    if (values[GF_MODE_ACTIVE_KEY] !== 'intense') {
                      setValue(GF_MODE_ACTIVE_KEY, 'romantic');
                      setValue(GF_MODE_PENDING_KEY, 'romantic');
                    }
                  } else {
                    setValue(GF_MODE_ACTIVE_KEY, 'friendly');
                    setValue(GF_MODE_PENDING_KEY, 'friendly');
                  }
                  setSetting('pitch', pm.defaultPitch);
                  setSetting('ttsRate', pm.defaultRate);
                }}
                style={{
                  borderColor: active ? 'var(--accent)' : undefined,
                  background: active ? 'var(--accent-soft)' : undefined,
                  cursor: 'pointer',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[0.9rem]">{pm.badgeText} · {pm.title}</span>
                  {active && <Check size={16} className="accent shrink-0" />}
                </div>
                <p className="tiny mt-0.5">{pm.blurb}</p>
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between mb-2">
          <div className="eyebrow">Aaj ka mood</div>
          <button
            type="button"
            className="tiny accent font-semibold"
            style={{ background: 'transparent', border: 0, cursor: 'pointer' }}
            onClick={() => { setMoodSheet(false); navigate('settings/secret'); }}
          >
            Secret 18+ gate →
          </button>
        </div>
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
