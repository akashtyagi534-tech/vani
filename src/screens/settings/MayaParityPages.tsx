import { useEffect, useState } from 'react';
import {
  BatteryCharging, Bluetooth, Check, ChevronRight, Eye, Fingerprint, Globe, Image as ImageIcon,
  Keyboard, LifeBuoy, MapPin, Mic, Palette, Search, Share2, ShieldCheck, Smartphone, Sparkles,
  Terminal, Timer, UserCheck, Volume2, Zap,
} from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Section, Segmented, SliderRow, ToggleRow } from '../../ui/kit';
import { SettingsPageShell } from './Page';
import { loadOptionalSecret, saveOptionalSecret, type OptionalSecretId } from '../../lib/secrets';
import { VaniAutomation, isNativeAndroid } from '../../lib/native';

/* ─────────────────────────── Advanced Hub ─────────────────────────── */

export function AdvancedHubPage() {
  const { navigate } = useApp();

  const lookItems = [
    { id: 'appearance', icon: Palette, title: 'Theme & Appearance', sub: 'Frost, Cyber, colours, text size aur 3D character' },
    { id: 'behaviour', icon: Smartphone, title: 'Behaviour', sub: 'Floating island/orb, echo guard, boot pe start' },
    { id: 'persona', icon: Sparkles, title: 'Persona & Typing', sub: 'Avatar, dance mode aur jawab ka andaaz' },
  ];

  const safetyItems = [
    { id: 'models', icon: Mic, title: 'Voice Guardian', sub: 'Sirf tumhari awaaz ka jawab de' },
    { id: 'ultra', icon: UserCheck, title: 'Chehre', sub: 'Face detection (BlazeFace) aur Biometric fallback' },
    { id: 'sos', icon: LifeBuoy, title: 'Emergency SOS', sub: 'Contacts, siren aur kya bheja jaata hai' },
    { id: 'screenlock', icon: Fingerprint, title: 'Touch Guard & Screen Lock', sub: 'Phone jagana aur doosron se bachao' },
    { id: 'study', icon: Timer, title: 'Study Mode', sub: 'Padhte waqt calls aur timer focus' },
    { id: 'permissions', icon: ShieldCheck, title: 'Permissions', sub: 'Vani ke features ke liye zaroori access' },
  ];

  const systemItems = [
    { id: 'triggers', icon: Zap, title: 'Event triggers', sub: 'Wo khud se kya batati hai' },
    { id: 'battery', icon: BatteryCharging, title: 'Battery saver', sub: 'Low power controls aur background limits' },
    { id: 'status', icon: Bluetooth, title: 'System Status', sub: 'Native models, runtimes aur permissions report' },
  ];

  const renderGroup = (title: string, items: typeof lookItems) => (
    <Section title={title}>
      <div className="list">
        {items.map((it) => {
          const Icon = it.icon;
          return (
            <button key={it.id} type="button" className="list-row" onClick={() => navigate(`settings/${it.id}`)}>
              <span className="row-icon"><Icon size={17} /></span>
              <span className="row-body">
                <span className="row-title">{it.title}</span>
                <span className="row-sub">{it.sub}</span>
              </span>
              <ChevronRight size={17} className="muted" />
            </button>
          );
        })}
      </div>
    </Section>
  );

  return (
    <SettingsPageShell title="Advanced">
      {renderGroup('LOOK AUR FEEL', lookItems)}
      {renderGroup('SAFETY AUR ACCESS', safetyItems)}
      {renderGroup('SYSTEM', systemItems)}
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Optional Integrations ─────────────────────────── */

export function OptionalIntegrationsPage() {
  const { data, setValue } = useApp();
  const [savedMap, setSavedMap] = useState<Partial<Record<OptionalSecretId, boolean>>>({});
  const [placesKey, setPlacesKey] = useState('');
  const [tavilyKey, setTavilyKey] = useState('');
  const [braveKey, setBraveKey] = useState('');
  const [openaiImgKey, setOpenaiImgKey] = useState('');
  const [togetherImgKey, setTogetherImgKey] = useState('');
  const [notice, setNotice] = useState<Record<string, string>>({});

  const imgOrder = typeof data.values['optional.imageOrder'] === 'string'
    ? data.values['optional.imageOrder']
    : 'gemini';

  useEffect(() => {
    let alive = true;
    const ids: OptionalSecretId[] = ['googlePlaces', 'tavily', 'brave', 'imageOpenai', 'imageTogether'];
    void Promise.all(ids.map(async (id) => [id, Boolean(await loadOptionalSecret(id).catch(() => ''))] as const)).then(
      (pairs) => {
        if (!alive) return;
        const map: Partial<Record<OptionalSecretId, boolean>> = {};
        for (const [id, ok] of pairs) map[id] = ok;
        setSavedMap(map);
      },
    );
    return () => { alive = false; };
  }, []);

  const persistKey = async (id: OptionalSecretId, val: string, clear: () => void, group: string) => {
    try {
      await saveOptionalSecret(id, val);
      const present = Boolean(val.trim());
      setSavedMap((m) => ({ ...m, [id]: present }));
      clear();
      setNotice((n) => ({ ...n, [group]: present ? 'Encrypted Keystore me save ho gayi.' : 'Key hata di gayi.' }));
    } catch (err) {
      setNotice((n) => ({ ...n, [group]: err instanceof Error ? err.message : 'Save fail hua.' }));
    }
  };

  return (
    <SettingsPageShell title="Optional">
      <div className="card">
        <div className="flex items-start gap-3">
          <span className="row-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <MapPin size={17} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[1rem]">Maps / Places API</div>
            <p className="tiny mt-0.5">Jagah dhoondhne aur raasta batane ke liye (optional)</p>
          </div>
          {savedMap.googlePlaces && <span className="pill pill-ok"><Check size={12} /> Saved</span>}
        </div>
        <p className="tiny mt-3 leading-relaxed">
          Optional. Google Places API key daalo taaki aas-paas ki jagah aur raasta accurate mil sake. Key encrypted Keystore me rehti hai.
        </p>
        <input
          className="input mt-3"
          type="password"
          autoComplete="off"
          value={placesKey}
          onChange={(e) => setPlacesKey(e.target.value)}
          placeholder="Places API key"
          aria-label="Places API key"
        />
        <div className="flex gap-2 mt-3">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => void persistKey('googlePlaces', placesKey, () => setPlacesKey(''), 'places')}
          >
            Save karo
          </button>
          {savedMap.googlePlaces && (
            <button type="button" className="btn btn-danger" onClick={() => void persistKey('googlePlaces', '', () => setPlacesKey(''), 'places')}>
              Clear
            </button>
          )}
        </div>
        {notice.places && <p className="tiny mt-2 accent">{notice.places}</p>}
      </div>

      <div className="card mt-3.5">
        <div className="flex items-start gap-3">
          <span className="row-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <Search size={17} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[1rem]">Web search</div>
            <p className="tiny mt-0.5">Apni search keys — sirf backup (optional)</p>
          </div>
        </div>
        <p className="tiny mt-3 leading-relaxed">
          Vani pehle Wikipedia + DuckDuckGo free search se dhoondhti hai — koi key nahi chahiye. Agar Tavily ya Brave Search key save karoge to live web_search pehle unhe use karega aur fail hone par free fallback pe aa jayega.
        </p>
        <div className="grid gap-2.5 mt-3">
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={tavilyKey}
            onChange={(e) => setTavilyKey(e.target.value)}
            placeholder={savedMap.tavily ? 'Tavily API key (saved — replace karne ke liye type karo)' : 'Tavily API key — research ke liye best'}
            aria-label="Tavily API key"
          />
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={braveKey}
            onChange={(e) => setBraveKey(e.target.value)}
            placeholder={savedMap.brave ? 'Brave Search API key (saved — replace karne ke liye type karo)' : 'Brave Search API key'}
            aria-label="Brave Search API key"
          />
        </div>
        <div className="flex flex-wrap gap-2 mt-2">
          {savedMap.tavily && <span className="pill pill-ok"><Check size={11} /> Tavily saved</span>}
          {savedMap.brave && <span className="pill pill-ok"><Check size={11} /> Brave saved</span>}
        </div>
        <button
          type="button"
          className="btn btn-primary btn-block mt-3"
          onClick={async () => {
            if (tavilyKey.trim()) await persistKey('tavily', tavilyKey, () => setTavilyKey(''), 'search');
            if (braveKey.trim()) await persistKey('brave', braveKey, () => setBraveKey(''), 'search');
            if (!tavilyKey.trim() && !braveKey.trim()) {
              setNotice((n) => ({ ...n, search: 'Save karne ke liye kam se kam ek key daalo.' }));
            }
          }}
        >
          Save karo
        </button>
        {notice.search && <p className="tiny mt-2 accent">{notice.search}</p>}
      </div>

      <div className="card mt-3.5">
        <div className="flex items-start gap-3">
          <span className="row-icon" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
            <ImageIcon size={17} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-[1rem]">Image generation</div>
            <p className="tiny mt-0.5">OpenAI, Gemini ya Together provider chuno (optional)</p>
          </div>
        </div>
        <p className="tiny mt-3 leading-relaxed">
          Gemini ke liye Brain & Providers me saved key hi use hogi. OpenAI ya Together backup key yahan Keystore me save kar sakte ho.
        </p>
        <div className="mt-3">
          <Segmented<'gemini' | 'openai' | 'together'>
            options={[
              { id: 'gemini', label: 'Gemini' },
              { id: 'openai', label: 'OpenAI' },
              { id: 'together', label: 'Together' },
            ]}
            value={(imgOrder === 'openai' || imgOrder === 'together' ? imgOrder : 'gemini')}
            onChange={(v) => setValue('optional.imageOrder', v)}
          />
        </div>
        <div className="grid gap-2.5 mt-3">
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={openaiImgKey}
            onChange={(e) => setOpenaiImgKey(e.target.value)}
            placeholder={savedMap.imageOpenai ? 'OpenAI key (saved)' : 'OpenAI API key (optional)'}
            aria-label="OpenAI image API key"
          />
          <input
            className="input"
            type="password"
            autoComplete="off"
            value={togetherImgKey}
            onChange={(e) => setTogetherImgKey(e.target.value)}
            placeholder={savedMap.imageTogether ? 'Together key (saved)' : 'Together API key (optional)'}
            aria-label="Together image API key"
          />
        </div>
        <button
          type="button"
          className="btn btn-primary btn-block mt-3"
          onClick={async () => {
            if (openaiImgKey.trim()) await persistKey('imageOpenai', openaiImgKey, () => setOpenaiImgKey(''), 'img');
            if (togetherImgKey.trim()) await persistKey('imageTogether', togetherImgKey, () => setTogetherImgKey(''), 'img');
            if (!openaiImgKey.trim() && !togetherImgKey.trim()) {
              setNotice((n) => ({ ...n, img: 'Provider preference save ho gaya.' }));
            }
          }}
        >
          Save karo
        </button>
        {notice.img && <p className="tiny mt-2 accent">{notice.img}</p>}
      </div>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Behaviour ─────────────────────────── */

export function BehaviourPage() {
  const { data, setFlag, setSetting, setValue } = useApp();
  const { flags, settings, values } = data;
  const overlayStyle = values['appearance.overlayStyle'] === 'orb' ? 'orb' : 'island';
  const [bootStatus, setBootStatus] = useState('');
  const [bubbleStatus, setBubbleStatus] = useState('');

  const handleToggleBubble = async (next: boolean) => {
    setFlag('appearance.floatingOrb', next);
    if (!isNativeAndroid()) {
      setBubbleStatus(next ? 'Preview mode: Android phone par system overlay bubble chalega.' : '');
      return;
    }
    try {
      if (!next) {
        await VaniAutomation.stopFloatingBubble();
        setBubbleStatus('Floating bubble band ho gaya.');
        return;
      }
      const perm = await VaniAutomation.getPermissionStatus();
      if (!perm.overlay) {
        await VaniAutomation.openSystemSettings({ target: 'overlay' });
        setBubbleStatus('Pehle "Display over other apps" allow karo, phir switch ON karo.');
        return;
      }
      await VaniAutomation.startFloatingBubble({ style: overlayStyle });
      setBubbleStatus(`Floating ${overlayStyle === 'orb' ? 'Gol orb' : 'Island'} start ho gaya!`);
    } catch (err) {
      setBubbleStatus(err instanceof Error ? err.message : 'Floating bubble start fail hua.');
    }
  };

  const handleOverlayStyle = async (style: 'island' | 'orb') => {
    setValue('appearance.overlayStyle', style);
    if (isNativeAndroid() && flags['appearance.floatingOrb']) {
      try {
        await VaniAutomation.startFloatingBubble({ style });
      } catch {
        /* ignore if permission missing */
      }
    }
  };

  const handleAutoBoot = async (on: boolean) => {
    setFlag('beh.bootStart', on);
    if (isNativeAndroid()) {
      try {
        await VaniAutomation.setAutoStartOnBoot({ enabled: on });
        setBootStatus(on ? 'Boot pe start ON (native saved).' : 'Boot pe start OFF.');
      } catch (err) {
        setBootStatus(err instanceof Error ? err.message : 'Native boot toggle fail.');
      }
    }
  };

  return (
    <SettingsPageShell title="Behaviour">
      <Section title="Screen pe" hint="Dusre apps chalate waqt Vani kahan dikhe">
        <div className="card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="font-bold text-[0.98rem]">Dusre apps ke upar Vani</div>
              <p className="tiny mt-1 leading-relaxed">
                Background mode chalu hone par compact status pill ya orb indicator dikhane ka style chuno.
              </p>
            </div>
            <button
              type="button"
              className="toggle"
              role="switch"
              aria-checked={Boolean(flags['appearance.floatingOrb'])}
              data-on={Boolean(flags['appearance.floatingOrb'])}
              aria-label="Dusre apps ke upar Vani"
              onClick={() => void handleToggleBubble(!flags['appearance.floatingOrb'])}
            />
          </div>

          <div className="grid gap-2 mt-3.5">
            {([
              { id: 'island', label: 'Island (camera ke paas)' },
              { id: 'orb', label: 'Gol orb' },
            ] as const).map((opt) => {
              const active = overlayStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={active ? 'radio-card-active' : 'radio-card'}
                  onClick={() => void handleOverlayStyle(opt.id)}
                  aria-pressed={active}
                >
                  <span className="font-bold text-[0.94rem]">{opt.label}</span>
                  <span className="radio-dot" aria-hidden="true">{active && <Check size={13} />}</span>
                </button>
              );
            })}
          </div>
          {bubbleStatus && <p className="tiny mt-2.5 accent">{bubbleStatus}</p>}
        </div>

        <div className="list mt-3">
          <ToggleRow
            icon={<Eye size={17} />}
            title="Aankh se pata chale: jaagi hai ya soyi"
            sub="Idle me aankh band, active me khuli + blink"
            on={flags['appearance.eyeStatus'] !== false}
            onChange={(v) => setFlag('appearance.eyeStatus', v)}
          />
          <ToggleRow
            icon={<Sparkles size={17} />}
            title="Edge glow"
            sub="Live mode me screen ke kinaron par chamakta frame"
            on={Boolean(flags['appearance.edgeGlow'])}
            onChange={(v) => setFlag('appearance.edgeGlow', v)}
          />
        </div>
      </Section>

      <Section title="Audio" hint="Uski awaaz kaise chale aur suni jaaye">
        <div className="list">
          <ToggleRow
            icon={<Volume2 size={17} />}
            title="Media mode"
            sub="Screen recorder ya call ke saath smooth audio routing"
            on={Boolean(flags['beh.mediaMode'])}
            onChange={(v) => setFlag('beh.mediaMode', v)}
          />
          <ToggleRow
            icon={<Mic size={17} />}
            title="Sirf naam lene pe suno (Alexa jaisa)"
            sub="ON karne par sirf 'Hey Vani' bolne par active hogi"
            on={settings.wakeEnabled}
            onChange={(v) => setSetting('wakeEnabled', v)}
          />
          <SliderRow
            title="Voice idle timeout"
            value={Number(values['beh.voiceIdle'] ?? 15)}
            min={5}
            max={60}
            step={5}
            format={(v) => `${v}s`}
            onChange={(v) => setValue('beh.voiceIdle', v)}
          />
        </div>
      </Section>

      <Section title="Startup">
        <div className="list">
          <ToggleRow
            icon={<Globe size={17} />}
            title="Boot pe start"
            sub="Phone restart ke baad Vani background service ready rakhe"
            on={Boolean(flags['beh.bootStart'])}
            onChange={(v) => void handleAutoBoot(v)}
          />
        </div>
        {bootStatus && <p className="tiny mt-2 px-1 accent">{bootStatus}</p>}
      </Section>

      <Section title="Terminal & Typing">
        <div className="list">
          <ToggleRow
            icon={<Terminal size={17} />}
            title="Terminal page"
            sub="Vani ki Termux commands drawer me dikhao"
            on={flags['beh.showTerminal'] !== false}
            onChange={(v) => setFlag('beh.showTerminal', v)}
          />
          <ToggleRow
            icon={<Keyboard size={17} />}
            title="Human typing speed"
            sub="Streaming replies me smooth readable pacing"
            on={flags['beh.humanTyping'] !== false}
            onChange={(v) => setFlag('beh.humanTyping', v)}
          />
          <ToggleRow
            icon={<Share2 size={17} />}
            title="Phone se phone file"
            sub="Share sheet ke zariye direct file accept prompt"
            on={Boolean(flags['beh.p2pFiles'])}
            onChange={(v) => setFlag('beh.p2pFiles', v)}
          />
        </div>
      </Section>
    </SettingsPageShell>
  );
}
