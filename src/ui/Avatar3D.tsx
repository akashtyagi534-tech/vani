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

type VisemeKind = 'closed' | 'aa' | 'oh' | 'ee' | 'mbp';

function pickViseme(state: OrbState, t: number, rms: number | null): VisemeKind {
  if (state === 'speaking') {
    const phase = Math.floor(t * 9) % 5;
    return (['aa', 'ee', 'oh', 'mbp', 'aa'] as VisemeKind[])[phase];
  }
  if (state === 'listening' && (rms ?? 0) > 0.22) {
    return (rms ?? 0) > 0.5 ? 'aa' : 'oh';
  }
  return 'closed';
}

/**
 * Stylized human-like bust avatar with 3D shading (head, hair, neck, shoulders, collar glow),
 * blinking eyelids, gaze-tracking pupils, mood-keyed eyebrows, gentle head sway/nod,
 * and multi-viseme lip-sync driven by speaking state / microphone RMS.
 *
 * Automatically falls back to the 2D Orb when `reduceMotion` or `lowMemoryFallback` is true.
 * Note: Native Google Filament rigged human `.glb` mesh rendering remains PENDING until a
 * CC0/CC-BY rigged `.glb` asset with blink/viseme morph targets is provided (validated via
 * `src/lib/avatar/glbAsset.ts`).
 */
export function Avatar3D({
  state,
  styleId,
  mood = 'chill',
  rms = null,
  size = 196,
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
      const cy = size * 0.44;
      const scale = size / 196;
      const accent =
        state === 'listening' ? '#2e86f5'
        : state === 'thinking' ? '#7b61ff'
        : state === 'error' ? '#ef4444'
        : state === 'speaking' ? '#22d3ee'
        : '#5bb2ff';

      ctx.clearRect(0, 0, size, size);

      // Soft ambient aura
      const aura = ctx.createRadialGradient(cx, cy + 8 * scale, 18 * scale, cx, cy + 8 * scale, 88 * scale);
      aura.addColorStop(0, `${accent}44`);
      aura.addColorStop(1, 'transparent');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy + 8 * scale, 88 * scale, 0, Math.PI * 2);
      ctx.fill();

      const swayX = Math.sin(t * 0.7) * 2.5 * scale;
      const nodY =
        Math.sin(t * 1.4) * 2.0 * scale +
        (state === 'speaking' ? Math.sin(t * 5.2) * 1.5 * scale : 0) +
        (state === 'listening' ? 2.5 * scale : 0);

      ctx.save();
      ctx.translate(cx + swayX, size * 0.86);

      // Shoulders / torso silhouette (Jarvis translucent suit collar)
      const bodyGrad = ctx.createLinearGradient(0, -40 * scale, 0, 26 * scale);
      bodyGrad.addColorStop(0, '#1e3a5f');
      bodyGrad.addColorStop(1, '#0b192c');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-58 * scale, 22 * scale);
      ctx.quadraticCurveTo(-50 * scale, -18 * scale, -16 * scale, -24 * scale);
      ctx.lineTo(16 * scale, -24 * scale);
      ctx.quadraticCurveTo(50 * scale, -18 * scale, 58 * scale, 22 * scale);
      ctx.closePath();
      ctx.fill();

      // Collar light trim reactive to voice state
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.moveTo(-20 * scale, -20 * scale);
      ctx.lineTo(0, -2 * scale);
      ctx.lineTo(20 * scale, -20 * scale);
      ctx.stroke();

      // Neck
      const neckGrad = ctx.createLinearGradient(-12 * scale, 0, 12 * scale, 0);
      neckGrad.addColorStop(0, '#d2a288');
      neckGrad.addColorStop(0.5, '#f2ccb2');
      neckGrad.addColorStop(1, '#c99378');
      ctx.fillStyle = neckGrad;
      ctx.fillRect(-11 * scale, -44 * scale, 22 * scale, 26 * scale);

      ctx.restore();

      // Head group (nod + sway)
      ctx.save();
      ctx.translate(cx + swayX, cy + nodY);
      const tilt = state === 'thinking' ? 0.065 : Math.sin(t * 0.55) * 0.025;
      ctx.rotate(tilt);

      // Back hair silhouette
      ctx.fillStyle = '#18243a';
      ctx.beginPath();
      ctx.ellipse(0, -2 * scale, 41 * scale, 48 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Ears
      ctx.fillStyle = '#e5b89c';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 34 * scale, 4 * scale, 6 * scale, 10 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3D-shaded face oval
      const skin = ctx.createRadialGradient(-9 * scale, -14 * scale, 6 * scale, 0, 2 * scale, 46 * scale);
      skin.addColorStop(0, '#fde2cd');
      skin.addColorStop(0.55, '#efc1a4');
      skin.addColorStop(1, '#c88d6e');
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.ellipse(0, 2 * scale, 33 * scale, 41 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Stylized front hair crown
      ctx.fillStyle = '#162238';
      ctx.beginPath();
      ctx.ellipse(0, -24 * scale, 36 * scale, 20 * scale, -0.05, Math.PI, Math.PI * 2);
      ctx.quadraticCurveTo(30 * scale, -16 * scale, 28 * scale, -8 * scale);
      ctx.quadraticCurveTo(6 * scale, -28 * scale, -28 * scale, -8 * scale);
      ctx.quadraticCurveTo(-30 * scale, -16 * scale, -36 * scale, -24 * scale);
      ctx.closePath();
      ctx.fill();

      // Subtle cheek blush
      ctx.fillStyle = 'rgba(232, 120, 120, 0.16)';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(side * 18 * scale, 11 * scale, 7 * scale, 4 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Expressive eyebrows
      const browLift = state === 'listening' ? -3 : state === 'thinking' ? -1.5 : mood === 'happy' ? -2 : 0;
      const browTilt = state === 'error' ? 2.8 : mood === 'focus' ? 1.5 : -0.8;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.4 * scale;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 7 * scale, (-11 + browLift + browTilt) * scale);
        ctx.quadraticCurveTo(
          side * 15 * scale,
          (-14.5 + browLift) * scale,
          side * 22 * scale,
          (-11 + browLift - browTilt) * scale,
        );
        ctx.stroke();
      }

      // Blinking eyelids + gaze-tracking pupils
      const blinkWave = Math.sin(t * 0.9);
      const blinking = blinkWave > 0.965;
      const gazeX = (state === 'thinking' ? 2.2 : Math.sin(t * 0.65) * 1.4) * scale;
      const gazeY = (state === 'thinking' ? -1.6 : 0) * scale;
      for (const side of [-1, 1]) {
        const ex = side * 14 * scale;
        const ey = -1.5 * scale;
        if (blinking) {
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 2.2 * scale;
          ctx.beginPath();
          ctx.moveTo(ex - 6 * scale, ey);
          ctx.quadraticCurveTo(ex, ey + 2.5 * scale, ex + 6 * scale, ey);
          ctx.stroke();
        } else {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.ellipse(ex, ey, 6.2 * scale, 4.6 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0f2942';
          ctx.beginPath();
          ctx.arc(ex + gazeX, ey + gazeY, 2.7 * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(ex + gazeX - 0.8 * scale, ey + gazeY - 0.8 * scale, 1.0 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Subtle nose bridge highlight
      ctx.strokeStyle = 'rgba(140, 88, 62, 0.35)';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(2.4 * scale, 10 * scale, -1.5 * scale, 12.5 * scale);
      ctx.stroke();

      // Viseme-based lip-sync mouth
      const viseme = pickViseme(state, t, rms);
      const my = 22 * scale;
      ctx.strokeStyle = '#7c3430';
      ctx.fillStyle = '#6d242a';
      ctx.lineWidth = 2.1 * scale;
      if (viseme === 'aa') {
        ctx.beginPath();
        ctx.ellipse(0, my, 8.5 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (viseme === 'oh') {
        ctx.beginPath();
        ctx.ellipse(0, my, 5.2 * scale, 6.2 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (viseme === 'ee') {
        ctx.beginPath();
        ctx.ellipse(0, my, 10.5 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (viseme === 'mbp') {
        ctx.beginPath();
        ctx.moveTo(-8 * scale, my);
        ctx.lineTo(8 * scale, my);
        ctx.stroke();
      } else {
        const smileCurve = state === 'error' ? -3 : mood === 'happy' || mood === 'chill' ? 5.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(-9.5 * scale, my);
        ctx.quadraticCurveTo(0, my + smileCurve * scale, 9.5 * scale, my);
        ctx.stroke();
      }

      ctx.restore();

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
      aria-label={`Vani 3D human bust avatar (${state})`}
    />
  );
}
