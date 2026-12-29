import { useState } from 'react';
import { Check, Sparkles, Volume2 } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Section } from '../../ui/kit';
import { speakText } from '../../lib/voice';
import { getTheme } from '../../lib/themes';
import {
  STYLE_PRESET_KEY,
  STYLE_PRESETS,
  cleanStylePreset,
  stylePresetPatch,
  stylePreviewLine,
  type StylePresetId,
} from '../../lib/stylePresets';

/**
 * "Look & Voice Style" presets shown in Settings → Persona. One tap sets Vani's own voice
 * parameters, theme/orb/mood, avatar mode and reply tone — clean-room presets only.
 */
export function StylePresetSection() {
  const { data, setSetting, setFlag, setValue } = useApp();
  const active = cleanStylePreset(data.values[STYLE_PRESET_KEY]);
  const [notice, setNotice] = useState('');

  const apply = (id: StylePresetId, name: string) => {
    const patch = stylePresetPatch(id);
    setSetting('theme', patch.settings.theme);
    setSetting('orbStyle', patch.settings.orbStyle);
    setSetting('orbTint', patch.settings.orbTint);
    setSetting('font', patch.settings.font);
    setSetting('mood', patch.settings.mood);
    setSetting('ttsRate', patch.settings.ttsRate);
    setSetting('pitch', patch.settings.pitch);
    setSetting('autoSpeak', patch.settings.autoSpeak);
    setFlag('ui.avatar3d', patch.avatar3d);
    setValue('voice.lang', patch.voiceLang);
    setValue(STYLE_PRESET_KEY, id);
    setNotice(`“${name}” lag gaya — awaaz, theme, orb aur mood sab update ho gaye.`);
  };

  const preview = (id: StylePresetId) => {
    const patch = stylePresetPatch(id);
    void speakText({
      text: stylePreviewLine(id),
      id: `style-preview-${id}`,
      lang: patch.voiceLang,
      rate: patch.settings.ttsRate,
      pitch: patch.settings.pitch,
    }).catch(() => setNotice('Is device par TTS preview available nahi hai.'));
  };

  return (
    <Section
      title="Look & Voice Style"
      hint="Ek tap me Vani ki apni awaaz (rate/pitch/language), theme, orb, mood aur reply tone — sab clean-room Vani presets hain."
    >
      <div className="style-presets" data-testid="style-presets" role="list">
        {STYLE_PRESETS.map((preset) => {
          const isActive = preset.id === active;
          const orb = getTheme(preset.theme).orb;
          const thumb = `radial-gradient(circle at 34% 28%, #ffffff 0%, ${orb[2]} 22%, ${orb[0]} 58%, ${orb[1]} 100%)`;
          return (
            <div
              key={preset.id}
              role="listitem"
              className="style-preset-card card card-tight"
              data-preset={preset.id}
              data-active={isActive ? 'true' : 'false'}
            >
              <button
                type="button"
                className="style-preset-apply"
                aria-pressed={isActive}
                aria-label={`${preset.name} preset lagao`}
                onClick={() => apply(preset.id, preset.name)}
              >
                <span className="style-preset-thumb" style={{ background: thumb }}>
                  <i style={{ background: preset.orbTint ?? orb[0] }} />
                </span>
                <span className="style-preset-name">
                  {isActive && <Check size={13} style={{ color: 'var(--accent)', flex: 'none' }} />}
                  <span className="truncate">{preset.name}</span>
                </span>
                <span className="tiny muted style-preset-blurb">{preset.blurb}</span>
                <span className="style-preset-tags">
                  <span className="pill">{preset.theme}</span>
                  <span className="pill">{preset.orbStyle}</span>
                  <span className="pill">{preset.mood}</span>
                  {preset.avatar3d && <span className="pill">3D avatar</span>}
                </span>
              </button>
              <div className="style-preset-foot">
                <span className="tiny font-mono">{preset.ttsRate.toFixed(2)}x · {preset.pitch.toFixed(2)}</span>
                <button
                  type="button"
                  className="btn btn-sm shrink-0"
                  aria-label={`${preset.name} awaaz suno`}
                  onClick={() => preview(preset.id)}
                >
                  <Volume2 size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {notice && (
        <div className="card card-tight mt-2 tiny" role="status" data-testid="style-preset-notice">
          <Sparkles size={13} className="inline mr-1" /> {notice}
        </div>
      )}
      <p className="tiny muted mt-2">
        Awaaz device ke installed TTS voices se banti hai (rate, pitch aur language preference). Koi third-party voice file, avatar asset ya brand asset bundle nahi hota.
      </p>
    </Section>
  );
}
