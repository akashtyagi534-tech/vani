import { useEffect, useRef } from 'react';
import { Orb } from './Orb';
import type { OrbState, OrbStyleId } from '../lib/orbs';

export type Avatar3DProps = {
  state: OrbState;
  styleId: OrbStyleId;
  mood?: string;
  rms?: number | null;
  size?: number;
  reduceMotion?: boolean;
  lowMemoryFallback?: boolean;
};

/**
 * Optional procedural 3D-shaded voice-reactive avatar (Canvas 2D perspective sphere).
 * Features:
 *   - 3D rotating latitude/longitude halo
 *   - blinking expressive eyes keyed to mood & state
 *   - live lip-sync mouth driven by RMS mic level / speaking animation
 *   - automatic low-memory / reduce-motion fallback straight to the existing 2D Orb
 * Note: Native Google Filament GLB human-mesh rendering remains PENDING (no licensed .glb bundled).
 */
export function Avatar3D({
  state,
  styleId,
  mood = 'chill',
  rms = null,
  size = 180,
  reduceMotion = false,
  lowMemoryFallback = false,
}: Avatar3DProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (reduceMotion || lowMemoryFallback) return;
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let raf = 0;
    let t = 0;

    const draw = () => {
      const cx = size / 2;
      const cy = size / 2;
      const r = size * 0.36;
      ctx.clearRect(0, 0, size, size);

      // Ambient halo
      const glow = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 1.4);
      const primary = state === 'listening' ? '#2e86f5' : state === 'error' ? '#ef4444' : state === 'thinking' ? '#7b61ff' : '#5bb2ff';
      glow.addColorStop(0, `${primary}55`);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.4, 0, Math.PI * 2);
      ctx.fill();

      // Perspective 3D shaded sphere body
      const breath = 1 + 0.03 * Math.sin(t * 2.2) + (state === 'listening' ? 0.04 * (rms ?? 0) : 0);
      const sr = r * breath;
      const sphere = ctx.createRadialGradient(cx - sr * 0.28, cy - sr * 0.32, sr * 0.08, cx, cy, sr);
      sphere.addColorStop(0, '#ffffff');
      sphere.addColorStop(0.45, '#8ecaff');
      sphere.addColorStop(1, '#1e5fd6');
      ctx.fillStyle = sphere;
      ctx.beginPath();
      ctx.arc(cx, cy, sr, 0, Math.PI * 2);
      ctx.fill();

      // Rotating 3D wireframe latitude ring
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(cx, cy, sr * 1.18, sr * (0.28 + 0.08 * Math.sin(t)), Math.sin(t * 0.5) * 0.25, 0, Math.PI * 2);
      ctx.stroke();

      // Blinking expressive eyes
      const blink = Math.sin(t * 0.85) > 0.96;
      const eyeY = cy - sr * 0.14;
      const eyeXOff = sr * 0.32;
      const eyeH = blink ? 1.5 : state === 'listening' ? 9 : 7;
      ctx.fillStyle = '#0d1b3e';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx + side * eyeXOff, eyeY, 6, eyeH, 0, 0, Math.PI * 2);
        ctx.fill();
        if (!blink) {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx + side * eyeXOff - 1.5, eyeY - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0d1b3e';
        }
      }

      // Voice-reactive lip-sync mouth
      const mouthY = cy + sr * 0.24;
      const speakingAmp = state === 'speaking' ? (0.35 + 0.65 * Math.abs(Math.sin(t * 14))) : state === 'listening' ? Math.min(1, (rms ?? 0) * 1.4) : 0;
      const mouthH = Math.max(2, speakingAmp * 14);
      const smile = mood === 'happy' || mood === 'chill' ? 4 : mood === 'focus' ? 0 : 2;
      ctx.strokeStyle = '#0d1b3e';
      ctx.fillStyle = '#0d1b3e';
      ctx.lineWidth = 2.6;
      if (speakingAmp > 0.18) {
        ctx.beginPath();
        ctx.ellipse(cx, mouthY, 14, mouthH, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(cx - 14, mouthY);
        ctx.quadraticCurveTo(cx, mouthY + smile + (state === 'thinking' ? -2 : 4), cx + 14, mouthY);
        ctx.stroke();
      }

      t += 0.032;
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [state, mood, rms, size, reduceMotion, lowMemoryFallback]);

  if (reduceMotion || lowMemoryFallback) {
    return <Orb state={state} styleId={styleId} size={size} />;
  }

  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size, display: 'block' }}
      aria-label={`Vani 3D reactive avatar (${state})`}
    />
  );
}
