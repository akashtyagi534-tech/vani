import { useState, type ReactNode } from 'react';
import { Check, ListFilter, PencilLine, Settings2, TriangleAlert } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { Section, Sheet, SliderRow, ToggleRow } from '../../ui/kit';
import { VaniAutomation, isNativeAndroid } from '../../lib/native';
import { GENERIC_PAGES, PAGES, PAGE_ROWS, type SimpleRowSpec } from './registry';
import { SettingsPageShell } from './Page';

type ListRow = Extract<SimpleRowSpec, { kind: 'toggle' | 'slider' | 'select' | 'text' }>;

function isListRow(r: SimpleRowSpec): r is ListRow {
  return r.kind === 'toggle' || r.kind === 'slider' || r.kind === 'select' || r.kind === 'text';
}

type Block = { kind: 'list'; rows: ListRow[] } | { kind: 'single'; row: Exclude<SimpleRowSpec, ListRow> };

function toBlocks(rows: SimpleRowSpec[]): Block[] {
  const blocks: Block[] = [];
  let current: ListRow[] = [];
  const flush = () => {
    if (current.length) {
      blocks.push({ kind: 'list', rows: current });
      current = [];
    }
  };
  for (const r of rows) {
    if (isListRow(r)) {
      current.push(r);
    } else {
      flush();
      blocks.push({ kind: 'single', row: r });
    }
  }
  flush();
  return blocks;
}

export function GenericSettingsPage({ pageId }: { pageId: string }) {
  const { data, setFlag, setValue, dispatch } = useApp();
  const [confirm, setConfirm] = useState<Extract<SimpleRowSpec, { kind: 'action' }> | null>(null);
  const [toast, setToast] = useState('');

  const meta = PAGES.find((p) => p.id === pageId);
  const PageIcon = meta?.icon ?? Settings2;
  const rows = PAGE_ROWS[pageId] ?? [];
  const intro = GENERIC_PAGES[pageId];
  const blocks = toBlocks(rows);

  const infoBlock = (row: Extract<SimpleRowSpec, { kind: 'info' }>, i: number) => {
    const toneColor = row.tone === 'danger' ? 'var(--danger)' : row.tone === 'warn' ? 'var(--warn)' : row.tone === 'ok' ? 'var(--ok)' : 'var(--accent)';
    return (
      <div key={`info-${i}`} className="card mt-4 flex items-start gap-3">
        <span
          className="w-8 h-8 rounded-xl grid place-items-center shrink-0"
          style={{ background: `color-mix(in srgb, ${toneColor} 14%, transparent)`, color: toneColor }}
        >
          {row.tone === 'warn' || row.tone === 'danger' ? <TriangleAlert size={15} /> : <Check size={15} />}
        </span>
        <div className="min-w-0">
          <div className="font-semibold text-[0.92rem]">{row.title}</div>
          <p className="tiny mt-1 leading-relaxed" style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{row.body}</p>
        </div>
      </div>
    );
  };

  const renderListRow = (row: ListRow): ReactNode => {
    if (row.kind === 'toggle') {
      return (
        <ToggleRow
          key={row.id}
          icon={<PageIcon size={17} />}
          title={row.title}
          sub={row.sub}
          on={Boolean(data.flags[row.id] ?? row.def ?? false)}
          onChange={(v) => {
            setFlag(row.id, v);
            if (isNativeAndroid()) {
              const map: Record<string, string> = {
                'trg.charging': 'chargerConnected',
                'trg.chargingDisconnect': 'chargerDisconnected',
                'trg.batteryLow20': 'batteryLow',
                'trg.lowBattery': 'batteryCritical',
                'trg.batteryFull': 'batteryFull',
                'trg.headphonesIn': 'headphonesIn',
                'trg.headphonesOut': 'headphonesOut',
                'trg.btConnect': 'btConnect',
                'trg.btDisconnect': 'btDisconnect',
              };
              const nativeKey = map[row.id];
              if (nativeKey) {
                void VaniAutomation.setSystemEventPrefs({ [nativeKey]: v }).catch(() => {});
              }
            }
          }}
        />
      );
    }
    if (row.kind === 'slider') {
      return (
        <SliderRow
          key={row.id}
          title={row.title}
          sub={row.sub}
          value={Number(data.values[row.id] ?? row.def)}
          min={row.min}
          max={row.max}
          step={row.step ?? 1}
          onChange={(v) => setValue(row.id, v)}
          format={(v) => `${v}${row.unit ? ` ${row.unit}` : ''}`}
        />
      );
    }
    if (row.kind === 'select') {
      const value = String(data.values[row.id] ?? row.def);
      return (
        <div key={row.id} className="px-4 py-3">
          <label htmlFor={`sel-${row.id}`} className="text-[0.94rem] font-semibold block">
            <span className="inline-flex items-center gap-2"><ListFilter size={15} className="accent" /> {row.title}</span>
          </label>
          {row.sub && <p className="text-[0.76rem] muted mt-0.5 leading-snug">{row.sub}</p>}
          <select
            id={`sel-${row.id}`}
            className="input mt-2.5"
            style={{ appearance: 'auto' }}
            value={value}
            onChange={(e) => setValue(row.id, e.target.value)}
          >
            {row.options.map((o) => (
              <option key={o.value} value={o.value} style={{ background: 'var(--surface)', color: 'var(--text)' }}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      );
    }
    // text
    const value = String(data.values[row.id] ?? row.def ?? '');
    const secret = /pin|pass|code/i.test(row.id);
    return (
      <div key={row.id} className="px-4 py-3">
        <label htmlFor={`txt-${row.id}`} className="text-[0.94rem] font-semibold block">
          <span className="inline-flex items-center gap-2"><PencilLine size={15} className="accent" /> {row.title}</span>
        </label>
        {row.sub && <p className="text-[0.76rem] muted mt-0.5 leading-snug">{row.sub}</p>}
        <input
          id={`txt-${row.id}`}
          className="input mt-2.5"
          type={secret ? 'password' : 'text'}
          inputMode={secret ? 'numeric' : undefined}
          value={value}
          placeholder={row.placeholder}
          onChange={(e) => setValue(row.id, e.target.value)}
          autoComplete="off"
        />
      </div>
    );
  };

  const runAction = (row: Extract<SimpleRowSpec, { kind: 'action' }>) => {
    if (row.id === 'clear-chats') {
      dispatch({ type: 'CLEAR_ALL_CHATS' });
      setToast('Saari chats delete ho gayi.');
    } else if (row.id === 'clear-memory') {
      dispatch({ type: 'CLEAR_MEMORY' });
      setToast('Saari yaadein delete ho gayi.');
    }
    setConfirm(null);
  };

  return (
    <SettingsPageShell title={meta?.title ?? 'Settings'}>
      {intro && (
        <div className="card flex items-start gap-3" style={{ background: 'linear-gradient(150deg, var(--accent-soft), transparent 75%)' }}>
          <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <PageIcon size={19} />
          </span>
          <p className="sub" style={{ color: 'var(--text)' }}>{intro}</p>
        </div>
      )}

      {blocks.map((b, i) => {
        if (b.kind === 'list') {
          return (
            <Section key={`block-${i}`} title={i === 0 && intro ? 'Options' : undefined}>
              <div className="list">{b.rows.map(renderListRow)}</div>
            </Section>
          );
        }
        const row = b.row;
        if (row.kind === 'info') return infoBlock(row, i);
        // action
        return (
          <div key={`action-${row.id}`} className="card mt-4 flex items-center gap-3" style={{ borderColor: row.tone === 'danger' ? 'color-mix(in srgb, var(--danger) 35%, var(--border))' : undefined }}>
            <span
              className="w-10 h-10 rounded-xl grid place-items-center shrink-0"
              style={{
                background: row.tone === 'danger' ? 'color-mix(in srgb, var(--danger) 14%, transparent)' : 'var(--surface-2)',
                color: row.tone === 'danger' ? 'var(--danger)' : 'var(--accent)',
              }}
            >
              <TriangleAlert size={18} />
            </span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[0.93rem]">{row.title}</div>
              {row.sub && <p className="tiny mt-0.5 leading-snug">{row.sub}</p>}
            </div>
            <button type="button" className={`btn btn-sm ${row.tone === 'danger' ? 'btn-danger' : ''}`} onClick={() => setConfirm(row)}>
              Karo
            </button>
          </div>
        );
      })}

      {toast && (
        <div className="card mt-4 flex items-center gap-2.5" style={{ borderColor: 'color-mix(in srgb, var(--ok) 40%, var(--border))' }}>
          <Check size={16} className="ok" />
          <span className="text-[0.86rem]">{toast}</span>
          <button type="button" className="btn btn-ghost btn-sm ml-auto" style={{ height: 28 }} onClick={() => setToast('')}>Theek</button>
        </div>
      )}

      <Sheet open={Boolean(confirm)} onClose={() => setConfirm(null)} title={confirm?.title}>
        <p className="sub">
          {confirm?.id === 'clear-chats'
            ? 'Saari chat history hat jayegi. Yaadein aur settings waisi hi rahengi.'
            : 'Vani ki saari yaadein hat jayengi. Baaki data waisa hi rahega.'}
        </p>
        <div className="flex gap-2 mt-4">
          <button type="button" className="btn flex-1" onClick={() => setConfirm(null)}>Rehne do</button>
          <button type="button" className="btn btn-danger flex-1" onClick={() => confirm && runAction(confirm)}>
            Haan, delete karo
          </button>
        </div>
      </Sheet>
    </SettingsPageShell>
  );
}
