import { useEffect, useRef } from 'react';

/**
 * Canvas waveform. Without `level` it plays a gentle animated pattern when `active`.
 * Pass a real normalized input level (0..1, e.g. SpeechRecognizer RMS) to drive the bars from live audio.
 */
export function Waveform({
  active = true,
  bars = 28,
  height = 36,
  level = null,
}: {
  active?: boolean;
  bars?: number;
  height?: number;
  level?: number | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelRef = useRef<number | null>(level);
  levelRef.current = level;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let raf = 0;
    let disposed = false;

    const draw = (t: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(60, rect.width);
      const h = height;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4cc9f0';
      const accent2 = getComputedStyle(document.documentElement).getPropertyValue('--accent-2').trim() || '#7b61ff';
      const gap = w / bars;
      const bw = Math.max(2, gap * 0.42);
      const live = levelRef.current;
      const hasLive = typeof live === 'number' && Number.isFinite(live);
      const liveLevel = hasLive ? Math.min(1, Math.max(0, live as number)) : 0;
      for (let i = 0; i < bars; i++) {
        const center = Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
        const envelope = 1 - center * 0.72;
        const speed = 2.4 + (i % 5) * 0.35;
        let amp: number;
        if (!active) {
          amp = hasLive ? 0.08 + 0.1 * liveLevel : 0.1 + 0.06 * Math.sin(t * 0.8 + i);
        } else if (hasLive) {
          // RMS-driven: overall height follows the microphone level, bars shimmer with the voice.
          const shimmer = 0.55 + 0.45 * Math.abs(Math.sin(t * speed + i * 0.72) * Math.cos(t * 1.1 + i * 0.31));
          amp = 0.08 + 0.92 * liveLevel * shimmer;
        } else {
          amp = 0.25 + 0.75 * Math.abs(Math.sin(t * speed + i * 0.72) * Math.cos(t * 1.1 + i * 0.31));
        }
        const bh = Math.max(2, h * amp * envelope);
        const x = i * gap + (gap - bw) / 2;
        const y = (h - bh) / 2;
        const g = ctx.createLinearGradient(0, y, 0, y + bh);
        g.addColorStop(0, accent);
        g.addColorStop(1, accent2);
        ctx.fillStyle = g;
        ctx.globalAlpha = active ? 0.9 : 0.35;
        ctx.beginPath();
        const r = Math.min(bw / 2, 2.5);
        ctx.roundRect(x, y, bw, bh, r);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const start = performance.now();
    const loop = (now: number) => {
      if (disposed) return;
      draw((now - start) / 1000);
      raf = requestAnimationFrame(loop);
    };
    loop(performance.now());
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
    };
  }, [active, bars, height]);

  return <canvas ref={canvasRef} style={{ width: '100%', height, display: 'block' }} aria-hidden="true" />;
}
