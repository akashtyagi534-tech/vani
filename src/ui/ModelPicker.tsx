import { Check, ChevronRight, KeyRound } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { MODEL_CATALOG, PROVIDER_IDS, PROVIDER_LABELS, defaultModel, resolveModel, type ProviderId } from '../lib/ai/catalog';
import { maskKey } from '../store/state';
import { Sheet } from './kit';

/** Bottom sheet for switching provider & model right from Chat. Mirrors Settings → Brain. */
export function ModelPickerSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, setSetting, navigate } = useApp();
  const { settings, secrets } = data;
  const provider = settings.provider;
  const resolved = resolveModel(settings.models, provider);
  const key = (secrets[provider] ?? '').trim();
  const options = MODEL_CATALOG[provider];
  const custom = settings.models[provider] ?? '';

  const setModel = (value: string) => setSetting('models', { ...settings.models, [provider]: value.slice(0, 160) });
  const pickProvider = (id: ProviderId) => setSetting('provider', id);

  return (
    <Sheet open={open} onClose={onClose} title="Dimaag chuno">
      <div className="eyebrow mb-2">Provider</div>
      <div className="grid grid-cols-3 gap-2">
        {PROVIDER_IDS.map((id) => {
          const active = id === provider;
          const hasKey = Boolean((secrets[id] ?? '').trim());
          return (
            <button
              key={id}
              type="button"
              onClick={() => pickProvider(id)}
              aria-pressed={active}
              className="card card-tight text-center"
              style={{
                cursor: 'pointer',
                padding: '10px 6px',
                borderColor: active ? 'var(--accent)' : 'var(--border)',
                background: active ? 'var(--accent-soft)' : undefined,
              }}
            >
              <div className="text-[0.82rem] font-semibold leading-tight">{PROVIDER_LABELS[id].replace('Google ', '')}</div>
              <div className="tiny mt-1 flex items-center justify-center gap-1" style={{ color: hasKey ? 'var(--ok)' : 'var(--faint)' }}>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: hasKey ? 'var(--ok)' : 'var(--faint)' }} />
                {hasKey ? 'Key saved' : 'No key'}
              </div>
            </button>
          );
        })}
      </div>

      {key ? (
        <div className="flex items-center gap-2 mt-3 rounded-xl px-3 py-2" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
          <Check size={15} className="ok" />
          <span className="tiny flex-1 min-w-0 truncate">Key secure storage me hai</span>
          <span className="font-mono text-[0.72rem] muted">{maskKey(key)}</span>
        </div>
      ) : (
        <button
          type="button"
          className="card card-tight mt-3 w-full flex items-center gap-3 text-left"
          style={{ cursor: 'pointer', borderColor: 'color-mix(in srgb, var(--accent) 45%, var(--border))' }}
          onClick={() => {
            onClose();
            navigate('settings/brain');
          }}
        >
          <KeyRound size={17} className="accent shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-[0.86rem] font-semibold">{PROVIDER_LABELS[provider]} key nahi hai</span>
            <span className="block tiny mt-0.5">Replies ke liye Brain me apni key daalo — sirf is phone me rehti hai.</span>
          </span>
          <ChevronRight size={16} className="muted shrink-0" />
        </button>
      )}

      <div className="eyebrow mt-5 mb-2">Models · {PROVIDER_LABELS[provider]}</div>
      <div className="grid gap-2">
        {options.map((m) => {
          const selected = resolved === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setModel(m.id)}
              aria-pressed={selected}
              className="card card-tight flex items-center gap-3 text-left"
              style={{
                cursor: 'pointer',
                borderColor: selected ? 'var(--accent)' : 'var(--border)',
                background: selected ? 'var(--accent-soft)' : undefined,
              }}
            >
              <span className="flex-1 min-w-0">
                <span className="block text-[0.9rem] font-semibold">{m.label}</span>
                <span className="block font-mono text-[0.72rem] muted truncate mt-0.5">{m.id}</span>
              </span>
              {m.note && <span className="tiny shrink-0">{m.note}</span>}
              {selected && <Check size={16} className="accent shrink-0" />}
            </button>
          );
        })}
      </div>

      <div className="mt-4">
        <label htmlFor="chat-custom-model" className="text-[0.88rem] font-semibold block">Custom model ID</label>
        <p className="tiny mt-0.5 leading-snug">
          List me nahi mila? Provider ka koi bhi model ID yahan daalo. Khali chhodne par default <span className="font-mono">{defaultModel(provider)}</span> chalega.
        </p>
        <div className="flex gap-2 mt-2.5">
          <input
            id="chat-custom-model"
            className="input flex-1 font-mono text-[0.8rem]"
            value={custom}
            onChange={(e) => setModel(e.target.value)}
            placeholder={defaultModel(provider)}
            autoComplete="off"
            spellCheck={false}
          />
          {custom.trim() && (
            <button type="button" className="btn btn-sm" onClick={() => setModel('')}>
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 mt-5">
        <button
          type="button"
          className="btn flex-1"
          onClick={() => {
            onClose();
            navigate('settings/brain');
          }}
        >
          Brain settings
        </button>
        <button type="button" className="btn btn-primary flex-1" onClick={onClose}>
          Ho gaya
        </button>
      </div>
    </Sheet>
  );
}
