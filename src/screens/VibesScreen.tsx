import { useEffect, useMemo, useState } from 'react';
import {
  Copy, ExternalLink, MessageCircle, Music2, Pause, Play, SkipBack, SkipForward, Sparkles,
} from 'lucide-react';
import { useApp } from '../store/AppStore';
import { TopBar } from '../ui/kit';
import { VaniTools, isNativeAndroid } from '../lib/native';
import { getMood } from '../lib/moods';
import { VIBES, getVibe, vibeMusicSearchUrl, vibePrompt } from '../lib/vibes';

export function VibesScreen() {
  const { data, setSetting, setValue, navigate, back } = useApp();
  const native = isNativeAndroid();
  const current = getVibe(String(data.values['vibes.current'] ?? ''));
  const [notice, setNotice] = useState('');
  const [musicOpen, setMusicOpen] = useState(false);

  // Keep Vani's mood aligned with the saved vibe on first open (e.g. after backup restore).
  useEffect(() => {
    if (!data.values['vibes.current']) {
      setValue('vibes.current', current.id);
      setSetting('mood', current.mood);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const prompt = useMemo(() => vibePrompt(current), [current]);
  const moodMeta = getMood(current.mood);

  const choose = (vibeId: string) => {
    const vibe = getVibe(vibeId);
    setValue('vibes.current', vibe.id);
    setSetting('mood', vibe.mood);
    setNotice(`${vibe.name} vibe set — Vani ka mood ab ${getMood(vibe.mood).name} hai.`);
  };

  const media = async (action: 'previous' | 'play' | 'pause' | 'next') => {
    if (!native) {
      setNotice('Music controls Android app me chalte hain — yahan prompt copy karke apna music app kholo.');
      return;
    }
    try {
      await VaniTools.mediaControl({ action });
      setNotice(`Music: ${action === 'play' ? 'Play' : action === 'pause' ? 'Pause' : action === 'next' ? 'Next' : 'Previous'} bheja gaya.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Music control nahi hua.');
    }
  };

  const openMusicApp = async () => {
    if (!native) {
      setNotice('App open sirf Android par hota hai — niche link se search kholo.');
      return;
    }
    try {
      await VaniTools.openApp({ name: 'spotify' });
      setNotice('Spotify khul gaya.');
    } catch {
      setMusicOpen(true);
      setNotice('Spotify install nahi hai — YouTube Music search kholo.');
    }
  };

  const openSearch = async () => {
    const url = vibeMusicSearchUrl(current);
    if (native) {
      try {
        await VaniTools.openUrl({ url });
        return;
      } catch {
        /* fall through to browser tab */
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const copyPrompt = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(prompt);
        setNotice('Prompt copy ho gaya — Chat me paste karke Vani se bolo.');
        return;
      }
    } catch {
      /* fall through */
    }
    setNotice('Copy is device par nahi hua — prompt ko select karke copy karo.');
  };

  return (
    <div className="screen">
      <TopBar title="Vibes" onBack={back} />

      <div
        className="card mb-3"
        style={{
          background: `linear-gradient(140deg, ${current.accent}33, ${current.accent2}22 55%, transparent 100%)`,
          borderColor: `color-mix(in srgb, ${current.accent} 45%, var(--border))`,
        }}
      >
        <div className="eyebrow flex items-center gap-1.5"><Music2 size={13} /> Aaj ka vibe?</div>
        <div className="flex items-end justify-between gap-3 mt-1.5">
          <div className="min-w-0">
            <h2 className="h1">{current.name}</h2>
            <p className="sub mt-0.5">{current.tagline}</p>
          </div>
          <span className="pill pill-accent shrink-0">Mood: {moodMeta.name}</span>
        </div>
        <p className="sub mt-2">{current.blurb}</p>
        <div className="flex gap-2 flex-wrap mt-3">
          <button type="button" className="btn btn-sm" onClick={() => void media('previous')} aria-label="Previous track"><SkipBack size={15} /></button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void media('play')}><Play size={15} /> Play</button>
          <button type="button" className="btn btn-sm" onClick={() => void media('pause')} aria-label="Pause track"><Pause size={15} /></button>
          <button type="button" className="btn btn-sm" onClick={() => void media('next')} aria-label="Next track"><SkipForward size={15} /></button>
        </div>
      </div>

      {notice && (
        <div className="card card-tight mb-3 tiny" role="status">{notice}</div>
      )}

      <div className="grid grid-cols-2 gap-3 mb-3">
        {VIBES.map((vibe) => {
          const active = vibe.id === current.id;
          return (
            <button
              key={vibe.id}
              type="button"
              className="card text-left flex flex-col gap-1.5"
              data-active={active}
              aria-pressed={active}
              onClick={() => choose(vibe.id)}
              style={{
                cursor: 'pointer',
                borderColor: active ? vibe.accent : undefined,
                background: active ? `linear-gradient(150deg, ${vibe.accent}2b, transparent 80%)` : undefined,
              }}
            >
              <span
                className="w-10 h-10 rounded-2xl grid place-items-center"
                style={{ background: `linear-gradient(135deg, ${vibe.accent}, ${vibe.accent2})`, color: '#fff' }}
              >
                <Music2 size={19} />
              </span>
              <span className="block font-bold text-[0.98rem]">{vibe.name}</span>
              <span className="block tiny leading-snug">{vibe.tagline}</span>
              <span className="block text-[0.68rem] muted">Vani mood: {getMood(vibe.mood).name}</span>
            </button>
          );
        })}
      </div>

      <div className="card mb-3">
        <div className="eyebrow">Is vibe ke liye gaane</div>
        <div className="list mt-2">
          {current.tracks.map((track, index) => (
            <div key={track} className="list-row">
              <span className="row-icon"><Music2 size={16} /></span>
              <span className="row-body">
                <span className="row-title">{track}</span>
                <span className="row-sub">Search suggestion #{index + 1}</span>
              </span>
            </div>
          ))}
        </div>
        <p className="tiny muted mt-2">
          Vani gaane khud play nahi karti — wo tumhare music app ko control karti hai. Neeche se search kholo ya app open karo.
        </p>
        <div className="flex gap-2 flex-wrap mt-2.5">
          <button type="button" className="btn btn-sm" onClick={() => void openSearch()}>
            <ExternalLink size={14} /> YouTube Music search
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void openMusicApp()}>
            <Music2 size={14} /> Music app kholo
          </button>
        </div>
        {musicOpen && (
          <div className="tiny muted mt-2">
            Spotify install nahi hai? <a href={vibeMusicSearchUrl(current)} target="_blank" rel="noopener noreferrer" className="accent">Browser me search kholo</a>.
          </div>
        )}
      </div>

      <div className="card">
        <div className="eyebrow flex items-center gap-1.5"><Sparkles size={13} /> Vani ko vibe batao</div>
        <p className="sub mt-1">Ye prompt Chat me paste karo — Vani is mood ke hisaab se jawab degi.</p>
        <textarea
          className="input mt-2"
          readOnly
          rows={2}
          value={prompt}
          aria-label="Vibe prompt"
          style={{ fontSize: '0.82rem' }}
        />
        <div className="flex gap-2 flex-wrap mt-2.5">
          <button type="button" className="btn btn-sm" onClick={() => void copyPrompt()}>
            <Copy size={14} /> Prompt copy karo
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('chat')}>
            <MessageCircle size={14} /> Chat kholo
          </button>
        </div>
      </div>
    </div>
  );
}
