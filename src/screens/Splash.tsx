import { Logo } from '../ui/kit';

export function Splash() {
  return (
    <div className="h-full flex flex-col items-center justify-center relative overflow-hidden" style={{ background: 'var(--bg)' }}>
      <div
        className="absolute inset-0 opacity-70 pointer-events-none"
        style={{
          background: 'radial-gradient(60% 45% at 50% 42%, var(--accent-soft) 0%, transparent 70%)',
        }}
      />
      <div className="relative flex flex-col items-center gap-5 rise">
        <div className="relative">
          <span
            className="absolute inset-0 rounded-full pulse"
            style={{ boxShadow: '0 0 0 1px var(--border-strong), 0 0 80px 12px var(--glow)', transform: 'scale(1.55)' }}
          />
          <Logo size={92} />
        </div>
        <div className="text-center">
          <div className="h1" style={{ letterSpacing: '-0.04em' }}>Vani</div>
          <div className="sub mt-1">Sunti hai. Samajhti hai. Kaam karti hai.</div>
        </div>
      </div>
      <div className="absolute bottom-10 flex items-center gap-2 tiny">
        <span className="w-1.5 h-1.5 rounded-full pulse" style={{ background: 'var(--accent)' }} />
        <span className="font-mono tracking-wider uppercase text-[0.62rem]">Starting up</span>
      </div>
    </div>
  );
}
