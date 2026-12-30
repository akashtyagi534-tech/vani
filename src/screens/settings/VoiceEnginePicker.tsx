import { useEffect, useRef, useState } from 'react';
import { Check, Cpu, Heart, Play, Square, Users, Zap } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import {
  EXTRA_PERSONA_PROFILES,
  MAYA_VOICE_PRESETS,
  VOICE_CHARACTER_TABS,
  VOICE_ENGINE_TAB_KEY,
  VOICE_NORMAL_PROFILES,
  VOICE_NORMAL_PROFILE_KEY,
  getVoiceNormalProfile,
  loadSelectedMayaVoiceId,
  saveSelectedMayaVoiceId,
  type MayaPersonaGroup,
  type VoiceCharacterTab,
  type VoiceEngineTabId,
  type VoiceNormalProfileId,
} from '../../lib/voice/mayaVoices';
import { speakText, stopSpeaking } from '../../lib/voice';
import { CartesiaVoiceCard } from './CartesiaVoiceCard';

export function VoiceEnginePicker() {
  const { data, setSetting, setValue, setFlag } = useApp();
  const engineTab: VoiceEngineTabId = data.values[VOICE_ENGINE_TAB_KEY] === 'agentic' ? 'agentic' : 'normal';
  const normalProfile = getVoiceNormalProfile(data.values[VOICE_NORMAL_PROFILE_KEY]);

  const [selectedId, setSelectedId] = useState<string>(() => {
    const saved = typeof data.values['voice.personaId'] === 'string' ? data.values['voice.personaId'] : '';
    return saved || loadSelectedMayaVoiceId();
  });
  const [charTab, setCharTab] = useState<VoiceCharacterTab>(() => {
    if (selectedId.startsWith('friday_')) return 'friday';
    if (selectedId.startsWith('venom_')) return 'venom';
    if (selectedId.startsWith('jarvis_')) return 'jarvis';
    if (selectedId.startsWith('asur_')) return 'asur';
    if (selectedId.startsWith('kaal_')) return 'kaal';
    return 'maya';
  });
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playErr, setPlayErr] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      stopSpeaking();
    };
  }, []);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    stopSpeaking();
    setPlayingId(null);
  };

  const selectNormalProfile = (id: VoiceNormalProfileId) => {
    const meta = getVoiceNormalProfile(id);
    setValue(VOICE_ENGINE_TAB_KEY, 'normal');
    setValue(VOICE_NORMAL_PROFILE_KEY, id);
    if (data.settings.provider === 'gemini') {
      setSetting('models', { ...data.settings.models, gemini: meta.geminiModel });
    }
  };

  const selectEngineTab = (tab: VoiceEngineTabId) => {
    setValue(VOICE_ENGINE_TAB_KEY, tab);
    if (tab === 'agentic') {
      setFlag('tools.enabled', true);
    }
  };

  const chooseMayaVoice = (id: string) => {
    const preset = saveSelectedMayaVoiceId(id);
    setSelectedId(preset.id);
    setValue('voice.personaId', preset.id);
    setValue('voice.geminiVoice', preset.voiceName);
    setSetting('pitch', preset.pitch);
    setSetting('ttsRate', preset.rate);
  };

  const chooseExtraVoice = (id: string, pitch: number, rate: number) => {
    setSelectedId(id);
    setValue('voice.personaId', id);
    setSetting('pitch', pitch);
    setSetting('ttsRate', rate);
  };

  const togglePlayMaya = (id: string, url: string) => {
    setPlayErr('');
    if (playingId === id) {
      stopPreview();
      return;
    }
    stopPreview();
    try {
      const audio = new Audio(url);
      audioRef.current = audio;
      setPlayingId(id);
      audio.onended = () => setPlayingId((cur) => (cur === id ? null : cur));
      audio.onerror = () => {
        setPlayingId((cur) => (cur === id ? null : cur));
        setPlayErr('Preview audio load nahi hua — device TTS fallback use hoga.');
      };
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          setPlayingId((cur) => (cur === id ? null : cur));
          setPlayErr('Audio preview browser policy se ruk gaya — dubara tap karo.');
        });
      }
    } catch {
      setPlayingId(null);
      setPlayErr('Audio preview is browser me available nahi hai.');
    }
  };

  const togglePlayExtra = (id: string, label: string, pitch: number, rate: number) => {
    setPlayErr('');
    if (playingId === id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingId(id);
    void speakText({
      text: `Namaste dost, main ${label} profile me bol raha hoon.`,
      id: `preview-${id}`,
      lang: 'hi-IN',
      pitch,
      rate,
    }).finally(() => {
      setPlayingId((cur) => (cur === id ? null : cur));
    });
  };

  const isMayaGroup = charTab === 'maya' || charTab === 'friday' || charTab === 'venom';
  const mayaList = isMayaGroup
    ? MAYA_VOICE_PRESETS.filter((v) => v.group === (charTab as MayaPersonaGroup))
    : [];
  const extraList = !isMayaGroup
    ? EXTRA_PERSONA_PROFILES.filter((v) => v.group === charTab)
    : [];

  const applyCuteGirlVoice = () => {
    const preset = saveSelectedMayaVoiceId('maya_Despina');
    setSelectedId(preset.id);
    setCharTab('maya');
    setValue('voice.personaId', preset.id);
    setValue('voice.geminiVoice', preset.voiceName);
    setValue('voice.ttsVoice', '');
    setValue('personality.mode', 'girlfriend');
    setValue('secret.gfMode', 'romantic');
    setValue('secret.gfModePending', 'romantic');
    setSetting('mood', 'loving');
    setSetting('pitch', 1.14);
    setSetting('ttsRate', 0.94);
    setSetting('autoSpeak', true);
    setPlayErr('');
    stopPreview();
    setPlayingId(preset.id);
    void speakText({
      text: 'Haan babu, kaise ho aap? Main Vani hoon… batao na shona, aaj kya baat karni hai?',
      id: 'preview-girl-gf',
      lang: 'hi-IN',
      pitch: 1.14,
      rate: 0.94,
    }).finally(() => setPlayingId((cur) => (cur === preset.id ? null : cur)));
  };

  return (
    <div className="grid gap-3.5 mb-4">
      {/* One-Tap Cute Girl Voice + Babu-Shona-Jaanu Mode */}
      <button
        type="button"
        className="gf-radio gf-radio-active"
        style={{ alignItems: 'center', padding: '14px 16px' }}
        onClick={applyCuteGirlVoice}
        data-testid="cute-girl-preset"
      >
        <div className="min-w-0 flex-1">
          <div className="font-extrabold text-[0.98rem] flex items-center gap-1.5">
            <Heart size={16} fill="currentColor" /> Cute Girl Voice (Babu · Shona · Jaanu)
          </div>
          <p className="tiny mt-0.5" style={{ color: 'rgba(255,255,255,0.92)' }}>
            Ek tap me soft female voice (pitch 1.14, rate 0.96, Mulaayam) + Romantic girlfriend style set karo & preview suno.
          </p>
        </div>
        <Play size={16} className="shrink-0" />
      </button>

      {/* Mode Switcher: Normal vs Advanced Agentic */}
      <div className="card" style={{ borderRadius: 24, padding: 14 }}>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            className={engineTab === 'normal' ? 'gf-radio gf-radio-active' : 'gf-radio'}
            style={{ padding: '12px 13px', alignItems: 'center' }}
            onClick={() => selectEngineTab('normal')}
            aria-pressed={engineTab === 'normal'}
          >
            <div className="min-w-0">
              <Heart size={18} className="mb-1" />
              <div className="font-extrabold text-[0.94rem]">Normal</div>
            </div>
            <span className="radio-dot shrink-0">{engineTab === 'normal' && <Check size={12} />}</span>
          </button>

          <button
            type="button"
            className={engineTab === 'agentic' ? 'gf-radio gf-radio-active' : 'gf-radio'}
            style={{ padding: '12px 13px', alignItems: 'center' }}
            onClick={() => selectEngineTab('agentic')}
            aria-pressed={engineTab === 'agentic'}
          >
            <div className="min-w-0">
              <Zap size={18} className="mb-1" />
              <div className="font-extrabold text-[0.86rem] leading-tight">Advanced Agentic</div>
            </div>
            <span className="radio-dot shrink-0">{engineTab === 'agentic' && <Check size={12} />}</span>
          </button>
        </div>
        <p className="tiny mt-2.5 px-1">
          {engineTab === 'agentic'
            ? 'Tool-calling ON hai — Vani phone controls, reminders, skills aur web search khud chala sakti hai.'
            : 'BYOK Gemini / Groq / OpenRouter se seedhi aur tez voice baat-cheet.'}
        </p>
      </div>

      {/* Normal Mode Profiles: Swift / Soul / Mind */}
      {engineTab === 'normal' && (
        <div className="card" style={{ borderRadius: 24, padding: 16 }}>
          <div className="flex items-center gap-2.5 mb-3">
            <span className="w-8 h-8 rounded-[12px] grid place-items-center" style={{ background: 'linear-gradient(135deg, var(--accent-2), var(--accent))', color: '#fff' }}>
              <Heart size={15} />
            </span>
            <span className="font-extrabold text-[1rem]">Normal mode</span>
          </div>

          <div className="grid gap-2.5">
            {VOICE_NORMAL_PROFILES.map((p) => {
              const active = normalProfile.id === p.id;
              const Icon = p.id === 'swift' ? Zap : p.id === 'soul' ? Heart : Cpu;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={active ? 'radio-card-active' : 'radio-card'}
                  onClick={() => selectNormalProfile(p.id)}
                  aria-pressed={active}
                  data-voice-profile={p.id}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon size={17} className={active ? '' : 'accent'} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-[0.95rem]">{p.title}</span>
                        {p.badge && <span className="amber-pill">{p.badge}</span>}
                      </div>
                      <div className="tiny mt-0.5" style={{ color: active ? 'rgba(255,255,255,0.88)' : undefined }}>
                        {p.subtitle} · {p.geminiModel}
                      </div>
                    </div>
                  </div>
                  <span className="radio-dot shrink-0">{active && <Check size={13} />}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Awaaz Character Tabs & Real OGG Preview List */}
      <div className="card" style={{ borderRadius: 24, padding: 16 }}>
        <div className="flex items-start gap-2.5 mb-3">
          <span className="w-8 h-8 rounded-[12px] grid place-items-center shrink-0" style={{ background: 'linear-gradient(135deg, var(--accent-2), var(--accent))', color: '#fff' }}>
            <Users size={15} />
          </span>
          <div>
            <div className="font-extrabold text-[1rem]">Awaaz</div>
            <p className="tiny mt-0.5">Tap karke suno, phir chuno</p>
          </div>
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1 mb-3" role="tablist" aria-label="Voice character tabs">
          {VOICE_CHARACTER_TABS.map((tab) => {
            const active = charTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className="chip shrink-0"
                data-active={active}
                style={{ padding: '6px 12px', fontSize: '0.78rem', fontWeight: 700 }}
                onClick={() => setCharTab(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid gap-2 max-h-[340px] overflow-y-auto pr-0.5">
          {isMayaGroup
            ? mayaList.map((v) => {
                const active = selectedId === v.id;
                const playing = playingId === v.id;
                return (
                  <div
                    key={v.id}
                    className={active ? 'voice-row voice-row-active' : 'voice-row'}
                    onClick={() => chooseMayaVoice(v.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        chooseMayaVoice(v.id);
                      }
                    }}
                    aria-pressed={active}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[0.94rem] truncate">{v.styleLabel}</div>
                      <div className="tiny font-mono mt-0.5">{v.voiceName}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {playing && (
                        <span className="voice-eq" aria-hidden="true">
                          <span /><span /><span />
                        </span>
                      )}
                      {active && (
                        <span className="w-5 h-5 rounded-full grid place-items-center" style={{ background: 'var(--accent)', color: '#fff' }}>
                          <Check size={12} />
                        </span>
                      )}
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        style={{ width: 32, height: 32 }}
                        aria-label={playing ? `Stop ${v.voiceName} preview` : `Play ${v.voiceName} preview`}
                        onClick={(e) => {
                          e.stopPropagation();
                          chooseMayaVoice(v.id);
                          togglePlayMaya(v.id, v.url);
                        }}
                      >
                        {playing ? <Square size={12} fill="currentColor" /> : <Play size={13} />}
                      </button>
                    </div>
                  </div>
                );
              })
            : extraList.map((v) => {
                const active = selectedId === v.id;
                const playing = playingId === v.id;
                return (
                  <div
                    key={v.id}
                    className={active ? 'voice-row voice-row-active' : 'voice-row'}
                    onClick={() => chooseExtraVoice(v.id, v.pitch, v.rate)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        chooseExtraVoice(v.id, v.pitch, v.rate);
                      }
                    }}
                    aria-pressed={active}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[0.94rem] truncate">{v.styleLabel}</div>
                      <div className="tiny mt-0.5">{v.voiceName} · TTS profile</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {playing && (
                        <span className="voice-eq" aria-hidden="true">
                          <span /><span /><span />
                        </span>
                      )}
                      {active && (
                        <span className="w-5 h-5 rounded-full grid place-items-center" style={{ background: 'var(--accent)', color: '#fff' }}>
                          <Check size={12} />
                        </span>
                      )}
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm"
                        style={{ width: 32, height: 32 }}
                        aria-label={playing ? `Stop ${v.voiceName} preview` : `Preview ${v.voiceName} TTS`}
                        onClick={(e) => {
                          e.stopPropagation();
                          chooseExtraVoice(v.id, v.pitch, v.rate);
                          togglePlayExtra(v.id, v.voiceName, v.pitch, v.rate);
                        }}
                      >
                        {playing ? <Square size={12} fill="currentColor" /> : <Play size={13} />}
                      </button>
                    </div>
                  </div>
                );
              })}
        </div>

        {playErr && <p className="tiny danger mt-2">{playErr}</p>}

        <div className="gf-note mt-3 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full shrink-0" style={{ background: '#22c55e' }} />
          <span className="tiny font-semibold">
            {isMayaGroup
              ? '43 bundled Maya/Friday/Venom .ogg previews — prosody (pitch/rate) + Gemini voice preference turant sync hoti hai.'
              : 'Clean-room Android/Piper TTS pitch & rate preset (alag .ogg sample bundled nahi hai).'}
          </span>
        </div>
      </div>

      <CartesiaVoiceCard />
    </div>
  );
}
