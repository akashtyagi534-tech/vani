import type { ReactNode } from 'react';
import { ArrowLeft, ChevronRight, X } from 'lucide-react';
import { useApp } from '../store/AppStore';
import { HeaderAvatar } from './HeaderAvatar';

export function Logo({ size = 40, withWord = false }: { size?: number; withWord?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="vani-g1" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--accent)" />
            <stop offset="1" stopColor="var(--accent-2)" />
          </linearGradient>
          <radialGradient id="vani-g2" cx="0.5" cy="0.42" r="0.6">
            <stop stopColor="var(--accent)" stopOpacity="0.5" />
            <stop offset="1" stopColor="var(--accent-2)" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="19" fill="var(--surface-2)" stroke="url(#vani-g1)" strokeWidth="1.5" />
        <circle cx="32" cy="31" r="24" fill="url(#vani-g2)" />
        <path d="M20 22 L32 45 L44 22" stroke="url(#vani-g1)" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M26 19 Q32 10 38 19" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
        <circle cx="32" cy="16.5" r="2.2" fill="var(--accent)" />
      </svg>
      {withWord && (
        <span className="text-[1.35rem] font-bold tracking-tight" style={{ letterSpacing: '-0.03em' }}>
          Vani
        </span>
      )}
    </span>
  );
}

export function TopBar({ title, right, onBack, avatar = true }: { title: string; right?: ReactNode; onBack?: () => void; avatar?: boolean }) {
  const { back } = useApp();
  return (
    <header className="topbar">
      <button type="button" className="icon-btn" onClick={onBack ?? back} aria-label="Back">
        <ArrowLeft size={20} />
      </button>
      <div className="topbar-title">{title}</div>
      {right}
      {avatar && <HeaderAvatar size={46} />}
    </header>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      className="toggle"
      data-on={on}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    >
      <span className="toggle-thumb" />
    </button>
  );
}

export function Row({
  icon,
  title,
  sub,
  right,
  onClick,
  chevron,
}: {
  icon?: ReactNode;
  title: string;
  sub?: string;
  right?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
}) {
  const clickable = Boolean(onClick);
  return (
    <div
      className="list-row"
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={onClick}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick?.(); } } : undefined}
      style={clickable ? undefined : { cursor: 'default' }}
    >
      {icon && <span className="row-icon">{icon}</span>}
      <span className="row-body">
        <span className="row-title" style={{ display: 'block' }}>{title}</span>
        {sub && <span className="row-sub" style={{ display: 'block' }}>{sub}</span>}
      </span>
      {right}
      {chevron && <ChevronRight size={17} className="muted" style={{ flex: 'none' }} />}
    </div>
  );
}

export function ToggleRow({
  icon,
  title,
  sub,
  on,
  onChange,
}: {
  icon?: ReactNode;
  title: string;
  sub?: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return <Row icon={icon} title={title} sub={sub} right={<Toggle on={on} onChange={onChange} label={title} />} />;
}

export function Section({ title, hint, children, action }: { title?: string; hint?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      {(title || action) && (
        <div className="flex items-end justify-between gap-3 mb-2 px-1">
          <div>
            {title && <h2 className="eyebrow">{title}</h2>}
            {hint && <p className="tiny mt-0.5">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={value === o.id} data-active={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SliderRow({
  title,
  sub,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
}: {
  title: string;
  sub?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <div className="px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[0.94rem] font-semibold">{title}</div>
          {sub && <div className="text-[0.76rem] muted mt-0.5 leading-snug">{sub}</div>}
        </div>
        <span className="pill pill-accent font-mono shrink-0">{format ? format(value) : value}</span>
      </div>
      <input
        type="range"
        className="slider mt-3"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={title}
      />
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="scrim" onClick={onClose} role="dialog" aria-modal="true">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="flex items-center justify-between gap-3 mb-3">
          <h2 className="h2">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BrandMark({ size = 40 }: { size?: number }) {
  return <Logo size={size} />;
}

export function StatusDot({ tone = 'ok' }: { tone?: 'ok' | 'warn' | 'danger' | 'muted' }) {
  const color = tone === 'ok' ? 'var(--ok)' : tone === 'warn' ? 'var(--warn)' : tone === 'danger' ? 'var(--danger)' : 'var(--faint)';
  return <span style={{ width: 8, height: 8, borderRadius: 99, background: color, display: 'inline-block', flex: 'none' }} />;
}
