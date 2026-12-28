import { useMemo, useState } from 'react';
import { ChevronRight, Search, Settings2, X } from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { GROUPS, PAGES } from './registry';
import { PROVIDERS } from '../../store/state';
import { getTheme } from '../../lib/themes';
import { getOrbStyle } from '../../lib/orbs';

export function SettingsHub() {
  const { data, navigate } = useApp();
  const [query, setQuery] = useState('');
  const { settings } = data;

  const q = query.trim().toLowerCase();
  const results = useMemo(() => {
    if (!q) return [];
    return PAGES.filter((p) =>
      `${p.title} ${p.sub} ${p.keywords ?? ''} ${p.id}`.toLowerCase().includes(q),
    );
  }, [q]);

  const theme = getTheme(settings.theme);
  const orb = getOrbStyle(settings.orbStyle);
  const provider = PROVIDERS.find((p) => p.id === settings.provider);
  const name = settings.userName || 'Dost';
  const keysSaved = PROVIDERS.filter((p) => data.secrets[p.id]).length;

  return (
    <div className="screen screen-with-nav">
      <header className="flex items-center gap-3 mb-3">
        <span className="icon-btn" style={{ pointerEvents: 'none' }}>
          <Settings2 size={18} className="accent" />
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-[1.25rem] font-bold leading-tight" style={{ letterSpacing: '-0.02em' }}>Settings</div>
          <div className="tiny">{PAGES.length} pages · sab kuch is device par</div>
        </div>
      </header>

      {/* search */}
      <div className="relative">
        <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 muted" />
        <input
          className="input pl-10 pr-10"
          style={{ height: 46, borderRadius: 15 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Setting dhoondo… (theme, brain, battery, sos)"
          aria-label="Search settings"
          enterKeyHint="search"
        />
        {query && (
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2 icon-btn"
            style={{ width: 32, height: 32, border: 0, background: 'transparent' }}
            onClick={() => setQuery('')}
            aria-label="Clear search"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {q ? (
        <div className="mt-4">
          <div className="eyebrow mb-2 px-1">{results.length} result{results.length === 1 ? '' : 's'} for “{query.trim()}”</div>
          {results.length === 0 ? (
            <div className="card text-center py-8">
              <p className="sub">Kuch nahi mila. “theme”, “key”, “battery” ya “sos” try karo.</p>
            </div>
          ) : (
            <div className="list">
              {results.map((p) => {
                const Icon = p.icon;
                return (
                  <button key={p.id} type="button" className="list-row" onClick={() => navigate(`settings/${p.id}`)}>
                    <span className="row-icon"><Icon size={17} /></span>
                    <span className="row-body">
                      <span className="row-title">{p.title}</span>
                      <span className="row-sub">{p.sub}</span>
                    </span>
                    <ChevronRight size={17} className="muted" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* profile card */}
          <button
            type="button"
            className="card mt-4 w-full text-left"
            style={{ background: 'linear-gradient(140deg, var(--accent-soft), transparent 70%)', borderColor: 'var(--border-strong)', cursor: 'pointer' }}
            onClick={() => navigate('settings/personal')}
          >
            <div className="flex items-center gap-3.5">
              <span
                className="w-[52px] h-[52px] rounded-2xl grid place-items-center text-[1.35rem] font-bold shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
              >
                {name.slice(0, 1).toUpperCase()}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-bold text-[1.05rem] truncate">{name}</span>
                <span className="block tiny mt-0.5 truncate">{provider?.name ?? 'Gemini'} · {keysSaved ? `${keysSaved} key${keysSaved > 1 ? 's' : ''} saved` : 'no key yet'}</span>
              </span>
              <ChevronRight size={18} className="muted" />
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
              <span className="pill pill-accent" style={{ padding: '3px 9px', fontSize: '0.68rem' }}>{theme.name}</span>
              <span className="pill" style={{ padding: '3px 9px', fontSize: '0.68rem' }}>{orb.name}</span>
              <span className="pill" style={{ padding: '3px 9px', fontSize: '0.68rem' }}>{data.memories.length} yaadein</span>
              <span className="pill" style={{ padding: '3px 9px', fontSize: '0.68rem' }}>{Object.values(data.agents).filter(Boolean).length} agents on</span>
            </div>
          </button>

          {GROUPS.map((g) => {
            const pages = PAGES.filter((p) => p.group === g.id);
            return (
              <section key={g.id} className="mt-5">
                <div className="flex items-end justify-between gap-3 mb-2 px-1">
                  <div>
                    <h2 className="eyebrow">{g.label}</h2>
                    <p className="tiny mt-0.5">{g.hint}</p>
                  </div>
                  <span className="tiny font-mono">{pages.length}</span>
                </div>
                <div className="list">
                  {pages.map((p) => {
                    const Icon = p.icon;
                    const badge = p.id === 'secret' && data.secretUnlocked ? 'unlocked' : undefined;
                    return (
                      <button key={p.id} type="button" className="list-row" onClick={() => navigate(`settings/${p.id}`)}>
                        <span className="row-icon"><Icon size={17} /></span>
                        <span className="row-body">
                          <span className="row-title">{p.title}</span>
                          <span className="row-sub">{p.sub}</span>
                        </span>
                        {badge && <span className="pill pill-accent" style={{ padding: '2px 8px', fontSize: '0.62rem' }}>{badge}</span>}
                        <ChevronRight size={17} className="muted" />
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}

          <p className="tiny text-center mt-6">Vani v{__APP_VERSION__} · build {__APP_BUILD__}</p>
        </>
      )}
    </div>
  );
}
