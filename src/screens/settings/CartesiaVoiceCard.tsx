import { useEffect, useState } from 'react';
import { Check, Play, RefreshCw, Sparkles, Square } from 'lucide-react';
import {
  fetchCartesiaVoices,
  loadCartesiaApiKey,
  loadCartesiaConfig,
  playCartesiaBlob,
  saveCartesiaApiKey,
  saveCartesiaConfig,
  stopCartesiaAudio,
  synthesizeCartesiaSpeech,
  type CartesiaVoice,
} from '../../lib/voice/cartesiaTts';
import { resetHybridTtsEngine, stopSpeaking } from '../../lib/voice';

export function CartesiaVoiceCard() {
  const [cfg, setCfg] = useState(() => loadCartesiaConfig());
  const [keyInput, setKeyInput] = useState('');
  const [keySaved, setKeySaved] = useState(false);
  const [voices, setVoices] = useState<CartesiaVoice[]>([]);
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    let alive = true;
    void loadCartesiaApiKey().then((k) => {
      if (alive) setKeySaved(Boolean(k));
    });
    return () => {
      alive = false;
      stopCartesiaAudio();
    };
  }, []);

  const persistKey = async (val: string) => {
    await saveCartesiaApiKey(val);
    resetHybridTtsEngine();
    const present = Boolean(val.trim());
    setKeySaved(present);
    setKeyInput('');
    setStatus(present ? 'Cartesia key encrypted Keystore me save ho gayi. Live voice enabled hone par yahi neural voice chalegi.' : 'Cartesia key hata di gayi.');
  };

  const loadVoices = async () => {
    setBusy(true);
    setStatus('');
    try {
      const key = keyInput.trim() || await loadCartesiaApiKey();
      const res = await fetchCartesiaVoices(key);
      if (!res.ok) {
        setStatus(res.error);
        return;
      }
      setVoices(res.voices);
      setStatus(`${res.voices.length} Cartesia voices load ho gayi.`);
      if (!cfg.voiceId && res.voices[0]?.id) {
        const nextId = res.voices[0].id;
        saveCartesiaConfig({ voiceId: nextId });
        setCfg((c) => ({ ...c, voiceId: nextId }));
      }
    } finally {
      setBusy(false);
    }
  };

  const testVoice = async () => {
    if (playing) {
      stopCartesiaAudio();
      setPlaying(false);
      return;
    }
    stopSpeaking();
    setBusy(true);
    setStatus('');
    try {
      const key = keyInput.trim() || await loadCartesiaApiKey();
      const res = await synthesizeCartesiaSpeech({
        text: 'Haan babu, kaise ho aap? Main Vani hoon… batao na shona, aaj kya baat karni hai?',
        apiKey: key,
        voiceId: cfg.voiceId,
        language: 'hi',
      });
      if (!res.ok) {
        setStatus(`${res.error} (Android/Piper TTS fallback active)`);
        return;
      }
      setPlaying(true);
      await playCartesiaBlob(res.blob);
    } finally {
      setPlaying(false);
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ borderRadius: 24, padding: 16 }} data-testid="cartesia-voice-card">
      <div className="flex items-start gap-2.5 mb-2">
        <span
          className="w-8 h-8 rounded-[12px] grid place-items-center shrink-0"
          style={{ background: 'linear-gradient(135deg, #9c27b0, #2196f3)', color: '#fff' }}
        >
          <Sparkles size={15} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-extrabold text-[0.98rem] flex items-center gap-2 flex-wrap">
            <span>Cartesia Sonic Neural Voice</span>
            {keySaved && <span className="pill pill-ok"><Check size={10} /> Key</span>}
          </div>
          <p className="tiny mt-0.5 leading-snug">
            Ultra-natural Hindi/English girl voice (BYOK — adapted from MIT Maya repo). Key nahi hai to Vani auto-female Android/Piper TTS use karegi.
          </p>
        </div>
        <button
          type="button"
          className="toggle shrink-0"
          role="switch"
          aria-checked={cfg.enabled}
          data-on={cfg.enabled}
          aria-label="Enable Cartesia neural voice"
          onClick={() => {
            const next = !cfg.enabled;
            saveCartesiaConfig({ enabled: next });
            setCfg((c) => ({ ...c, enabled: next }));
          }}
        />
      </div>

      <input
        className="input mt-2.5"
        type="password"
        autoComplete="off"
        value={keyInput}
        onChange={(e) => setKeyInput(e.target.value)}
        placeholder={keySaved ? 'Cartesia API key saved (replace karne ke liye type karo)' : 'Cartesia API key (BYOK)'}
        aria-label="Cartesia API key"
      />
      <div className="flex gap-2 mt-2">
        <button type="button" className="btn btn-primary btn-sm flex-1" onClick={() => void persistKey(keyInput)}>
          Save key
        </button>
        {keySaved && (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => void persistKey('')}>
            Clear
          </button>
        )}
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void loadVoices()}>
          <RefreshCw size={13} /> Voices
        </button>
      </div>

      <input
        className="input mt-2.5 font-mono text-[0.8rem]"
        value={cfg.voiceId}
        onChange={(e) => {
          const val = e.target.value;
          saveCartesiaConfig({ voiceId: val });
          setCfg((c) => ({ ...c, voiceId: val }));
        }}
        placeholder="Cartesia voice ID (Voices button se list lao)"
        aria-label="Cartesia voice ID"
      />

      {voices.length > 0 && (
        <select
          className="input mt-2"
          value={cfg.voiceId}
          aria-label="Select Cartesia voice"
          onChange={(e) => {
            const val = e.target.value;
            saveCartesiaConfig({ voiceId: val });
            setCfg((c) => ({ ...c, voiceId: val }));
          }}
        >
          {voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} ({v.language}{v.gender ? ` · ${v.gender}` : ''})
            </option>
          ))}
        </select>
      )}

      <button
        type="button"
        className="btn btn-block mt-2.5"
        disabled={busy || (!keySaved && !keyInput.trim()) || !cfg.voiceId.trim()}
        onClick={() => void testVoice()}
      >
        {playing ? <Square size={14} fill="currentColor" /> : <Play size={14} />}
        {playing ? 'Stop preview' : 'Cartesia Voice Test ("Haan babu…")'}
      </button>

      {status && <p className="tiny mt-2 accent">{status}</p>}
    </div>
  );
}
