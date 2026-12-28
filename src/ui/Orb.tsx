import { useEffect, useRef } from 'react';
import type { OrbState, OrbStyleId } from '../lib/orbs';
import { ORB_STATE_ENERGY } from '../lib/orbs';
import { getTheme } from '../lib/themes';
import { useApp } from '../store/AppStore';

type RGB = [number, number, number];

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '').trim();
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return [120, 200, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(c: RGB, a: number): string {
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
}

function mix(a: RGB, b: RGB, k: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type SwarmPoint = { x: number; y: number; z: number; tw: number; size: number };
type MeshNode = { x: number; y: number; vx: number; vy: number; r: number };
type Star = { a: number; b: number; r: number; sp: number; s: number };

function buildGeometry() {
  const rnd = seeded(20261228);
  const swarm: SwarmPoint[] = [];
  const N = 420;
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * 2.399963229728653;
    swarm.push({ x: Math.cos(theta) * rad, y, z: Math.sin(theta) * rad, tw: rnd() * Math.PI * 2, size: 0.6 + rnd() * 1.6 });
  }
  const mesh: MeshNode[] = Array.from({ length: 26 }, () => {
    const ang = rnd() * Math.PI * 2;
    const rad = Math.sqrt(rnd()) * 0.82;
    return {
      x: Math.cos(ang) * rad,
      y: Math.sin(ang) * rad,
      vx: (rnd() - 0.5) * 0.045,
      vy: (rnd() - 0.5) * 0.045,
      r: 1.6 + rnd() * 2.2,
    };
  });
  const stars: Star[] = Array.from({ length: 70 }, () => ({
    a: rnd() * Math.PI * 2,
    b: 0.55 + rnd() * 0.75,
    r: 0.5 + rnd() * 1.5,
    sp: 0.15 + rnd() * 0.5,
    s: rnd() * Math.PI * 2,
  }));
  return { swarm, mesh, stars };
}

const GEOMETRY = buildGeometry();

type DrawCtx = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  t: number;
  energy: number;
  a: RGB;
  b: RGB;
  c: RGB;
  state: OrbState;
  scale: number;
};

function orbRadius(w: number, h: number) {
  return Math.min(w, h) * 0.34;
}

function drawAmbient({ ctx, w, h, a, b, energy }: DrawCtx): void {
  const cx = w / 2;
  const cy = h / 2;
  const R = orbRadius(w, h);
  const g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.75);
  g.addColorStop(0, rgba(a, 0.16 + energy * 0.12));
  g.addColorStop(0.45, rgba(b, 0.07 + energy * 0.05));
  g.addColorStop(1, rgba(b, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawNebula(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h) * (1 + Math.sin(t * (1.1 + energy)) * 0.025);
  drawAmbient(o);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  const blobs: [RGB, number, number, number, number][] = [
    [a, 0.42, R * 0.55, t * 0.7, 0.85],
    [b, 0.4, R * 0.62, -t * 0.5 + 2, 0.8],
    [c, 0.3, R * 0.5, t * 0.9 + 4, 0.75],
    [mix(a, [255, 255, 255], 0.55), 0.28, R * 0.35, -t * 0.8, 0.7],
  ];
  ctx.fillStyle = '#05070d';
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.globalCompositeOperation = 'lighter';
  for (const [col, alpha, orbit, phase, size] of blobs) {
    const bx = cx + Math.cos(phase) * orbit * 0.42;
    const by = cy + Math.sin(phase * 1.3) * orbit * 0.42;
    const rad = R * size * (1 + energy * 0.12);
    const g = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
    g.addColorStop(0, rgba(col, alpha));
    g.addColorStop(0.55, rgba(col, alpha * 0.35));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  }
  // swirling filaments
  const rnd = seeded(77);
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    const rr = R * (0.25 + rnd() * 0.68);
    const start = rnd() * Math.PI * 2;
    const sweep = 0.7 + rnd() * 1.5;
    ctx.arc(cx, cy, rr, start + t * (0.25 + rnd() * 0.5), start + sweep + t * (0.25 + rnd() * 0.5));
    ctx.strokeStyle = rgba(mix(a, [255, 255, 255], 0.5), 0.14 + energy * 0.18);
    ctx.stroke();
  }
  // stardust inside
  for (const s of GEOMETRY.stars) {
    const ang = s.a + t * s.sp * (0.6 + energy);
    const x = cx + Math.cos(ang) * R * s.b;
    const y = cy + Math.sin(ang) * R * s.b * 0.92;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(s.s + t * 1.6));
    ctx.fillStyle = rgba([255, 255, 255], 0.35 * tw);
    ctx.beginPath();
    ctx.arc(x, y, s.r * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // rim light
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  rim.addColorStop(0, rgba(mix(a, [255, 255, 255], 0.4), 0.9));
  rim.addColorStop(0.5, rgba(b, 0.25));
  rim.addColorStop(1, rgba(c, 0.65));
  ctx.strokeStyle = rim;
  ctx.stroke();
  ctx.restore();
}

function drawQuantum(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h);
  drawAmbient(o);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(cx, cy);
  // nucleus
  const ng = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
  ng.addColorStop(0, 'rgba(255,255,255,0.95)');
  ng.addColorStop(0.35, rgba(mix(a, [255, 255, 255], 0.5), 0.85));
  ng.addColorStop(1, rgba(a, 0));
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.46, 0, Math.PI * 2);
  ctx.fill();
  // three gyroscope rings
  const speed = 0.35 + energy * 1.1;
  for (let i = 0; i < 3; i++) {
    const rot = (i * Math.PI) / 3 + t * 0.25 * (i % 2 === 0 ? 1 : -1);
    const tilt = 0.42 + i * 0.09;
    ctx.save();
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 1.24, R * 1.24 * tilt, 0, 0, Math.PI * 2);
    ctx.lineWidth = 2 + i * 0.4;
    const g = ctx.createLinearGradient(-R, -R * tilt, R, R * tilt);
    g.addColorStop(0, rgba(a, 0.08));
    g.addColorStop(0.35, rgba(a, 0.85));
    g.addColorStop(0.6, rgba(b, 0.75));
    g.addColorStop(1, rgba(c, 0.08));
    ctx.strokeStyle = g;
    ctx.stroke();
    // travelling spark on the ring
    const ang = t * (speed + i * 0.22) * (i % 2 === 0 ? 1 : -1) + i * 2;
    const px = Math.cos(ang) * R * 1.24;
    const py = Math.sin(ang) * R * 1.24 * tilt;
    const sg = ctx.createRadialGradient(px, py, 0, px, py, R * 0.2);
    sg.addColorStop(0, 'rgba(255,255,255,1)');
    sg.addColorStop(0.4, rgba(i === 1 ? b : a, 0.9));
    sg.addColorStop(1, rgba(a, 0));
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(px, py, R * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // outer dashed precision ring
  ctx.rotate(-t * 0.18);
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.42, 0, Math.PI * 2);
  ctx.setLineDash([2, 10]);
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = rgba(mix(a, [255, 255, 255], 0.3), 0.45);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

function drawPrism(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h) * 1.02;
  drawAmbient(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(t * 0.45) * 0.14);
  const rot = t * (0.35 + energy * 0.5);
  const sides = 6;
  const top = [0, -R * 1.08 + Math.sin(t * 1.2) * R * 0.03];
  const bottom = [0, R * 1.1];
  const ring: [number, number][] = [];
  for (let i = 0; i < sides; i++) {
    const ang = rot + (i * Math.PI * 2) / sides;
    const z = Math.cos(ang);
    ring.push([Math.sin(ang) * R * 0.78, -R * 0.05 + z * R * 0.1]);
  }
  const rnd = seeded(9);
  ctx.globalCompositeOperation = 'lighter';
  // halo behind the crystal
  const halo = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R * 1.5);
  halo.addColorStop(0, rgba(a, 0.22 + energy * 0.15));
  halo.addColorStop(1, rgba(b, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, R * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < sides; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % sides];
    const facing = 0.45 + 0.55 * Math.abs(Math.sin(rot + (i * Math.PI * 2) / sides));
    // top facet
    let g = ctx.createLinearGradient(p1[0], top[1], p2[0], p2[1]);
    const colA = mix(a, [255, 255, 255], 0.15 + facing * 0.35);
    const colB = mix(b, c, rnd());
    g.addColorStop(0, rgba(colA, 0.35 + facing * 0.45));
    g.addColorStop(1, rgba(colB, 0.18 + facing * 0.3));
    ctx.beginPath();
    ctx.moveTo(top[0], top[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba([255, 255, 255], 0.28 * facing);
    ctx.lineWidth = 1;
    ctx.stroke();
    // bottom facet
    g = ctx.createLinearGradient(p1[0], p1[1], p2[0], bottom[1]);
    g.addColorStop(0, rgba(mix(b, c, rnd()), 0.35 + facing * 0.35));
    g.addColorStop(1, rgba(mix(c, [0, 0, 0], 0.25), 0.55));
    ctx.beginPath();
    ctx.moveTo(bottom[0], bottom[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba([255, 255, 255], 0.22 * facing);
    ctx.stroke();
  }
  // bright inner core seam
  const inner = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.6);
  inner.addColorStop(0, 'rgba(255,255,255,0.75)');
  inner.addColorStop(0.3, rgba(a, 0.35));
  inner.addColorStop(1, rgba(a, 0));
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.6, 0, Math.PI * 2);
  ctx.fill();
  // sparkle glints
  for (let i = 0; i < 3; i++) {
    const ph = (t * (0.6 + energy) + i * 2.1) % 5;
    if (ph > 1.2) continue;
    const k = Math.sin((ph / 1.2) * Math.PI);
    const gx = Math.cos(rot + i * 2.1) * R * 0.6;
    const gy = -R * 0.35 + i * R * 0.25;
    ctx.fillStyle = `rgba(255,255,255,${0.8 * k})`;
    ctx.beginPath();
    const L = R * 0.16 * k;
    ctx.moveTo(gx - L, gy); ctx.lineTo(gx, gy - L * 0.25); ctx.lineTo(gx + L, gy);
    ctx.lineTo(gx, gy + L * 0.25); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawReactor(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h);
  drawAmbient(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 1 + Math.sin(t * (1.4 + energy * 2.2)) * 0.03;
  // core
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.52 * pulse);
  core.addColorStop(0, 'rgba(255,255,255,1)');
  core.addColorStop(0.22, rgba(mix(a, [255, 255, 255], 0.55), 0.95));
  core.addColorStop(0.55, rgba(a, 0.5));
  core.addColorStop(1, rgba(a, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2);
  ctx.fill();
  // radial spokes
  const spokes = 12;
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * Math.PI * 2 + t * 0.12;
    const r0 = R * 0.36;
    const r1 = R * (0.76 + 0.12 * Math.sin(t * 2 + i));
    const g = ctx.createLinearGradient(Math.cos(ang) * r0, Math.sin(ang) * r0, Math.cos(ang) * r1, Math.sin(ang) * r1);
    g.addColorStop(0, rgba(a, 0.85));
    g.addColorStop(1, rgba(b, 0));
    ctx.strokeStyle = g;
    ctx.lineWidth = i % 3 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
    ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
    ctx.stroke();
  }
  // rings
  const rings: [number, number, number, number[]][] = [
    [0.5, 3, 1.2, [0.5, 0.9]],
    [0.72, 1.6, -0.7, [0.8, 0.4]],
    [0.92, 1, 0.45, [0.3, 0.6]],
  ];
  for (const [k, width, speed, dash] of rings) {
    ctx.save();
    ctx.rotate(t * speed);
    ctx.beginPath();
    ctx.arc(0, 0, R * k, 0, Math.PI * 2);
    ctx.setLineDash(dash.map((d) => d * 14));
    ctx.lineWidth = width;
    const g = ctx.createLinearGradient(-R, -R, R, R);
    g.addColorStop(0, rgba(mix(a, [255, 255, 255], 0.3), 0.95));
    g.addColorStop(0.5, rgba(b, 0.75));
    g.addColorStop(1, rgba(c, 0.55));
    ctx.strokeStyle = g;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawSwarm(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h) * (1.06 + energy * 0.05);
  drawAmbient(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'lighter';
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.55);
  core.addColorStop(0, rgba(mix(a, [255, 255, 255], 0.4), 0.4));
  core.addColorStop(0.4, rgba(b, 0.16));
  core.addColorStop(1, rgba(b, 0));
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2);
  ctx.fill();
  const rotY = t * (0.32 + energy * 0.55);
  const tilt = -0.42 + Math.sin(t * 0.3) * 0.08;
  const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
  const cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const breathe = 1 + Math.sin(t * 1.5) * 0.025;
  for (const p of GEOMETRY.swarm) {
    const jitter = 1 + Math.sin(t * 3 + p.tw) * (0.02 + energy * 0.05);
    let x = (p.x * cosY - p.z * sinY) * R * breathe * jitter;
    let z = p.x * sinY + p.z * cosY;
    let y = p.y * cosT - z * sinT;
    z = p.y * sinT + z * cosT;
    const depth = (z + 1) / 2; // 0 far .. 1 near
    const col = mix(mix(b, a, depth), c, 0.35 * Math.abs(Math.sin(p.tw + t)));
    const alpha = 0.22 + depth * 0.7;
    const tw = 0.6 + 0.4 * Math.sin(p.tw + t * 2.2);
    ctx.fillStyle = rgba(col, alpha * tw);
    ctx.beginPath();
    ctx.arc(x, y * R, p.size * (0.6 + depth * 0.75), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMesh(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h) * 1.12;
  drawAmbient(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'lighter';
  const nodes = GEOMETRY.mesh.map((n) => {
    let x = n.x + n.vx * t * (1 + energy);
    let y = n.y + n.vy * t * (1 + energy);
    x = ((x + 1) % 2 + 2) % 2 - 1;
    y = ((y + 1) % 2 + 2) % 2 - 1;
    const d = Math.hypot(x, y);
    if (d > 0.9) { x *= 0.9 / d; y *= 0.9 / d; }
    return { x: x * R, y: y * R };
  });
  // edges
  const threshold = R * (0.44 + 0.06 * Math.sin(t * 0.6));
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const dx = nodes[i].x - nodes[j].x;
      const dy = nodes[i].y - nodes[j].y;
      const dist = Math.hypot(dx, dy);
      if (dist > threshold) continue;
      const k = 1 - dist / threshold;
      const pulse = 0.5 + 0.5 * Math.sin(t * (1.4 + energy * 2) + i * 1.7 + j * 0.6);
      ctx.strokeStyle = rgba(mix(a, b, (i + j) % 2), (0.08 + k * 0.3) * (0.55 + pulse * 0.45));
      ctx.lineWidth = 0.8 + k * 0.8;
      ctx.beginPath();
      ctx.moveTo(nodes[i].x, nodes[i].y);
      ctx.lineTo(nodes[j].x, nodes[j].y);
      ctx.stroke();
      // travelling impulse
      const ph = (t * (0.35 + energy * 0.6) + i * 0.37 + j * 0.21) % 1;
      if (k > 0.35) {
        const px = nodes[i].x + (nodes[j].x - nodes[i].x) * ph;
        const py = nodes[i].y + (nodes[j].y - nodes[i].y) * ph;
        ctx.fillStyle = rgba(mix(c, [255, 255, 255], 0.35), 0.65 * k);
        ctx.beginPath();
        ctx.arc(px, py, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // nodes
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, 10);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.35, rgba(i % 3 === 0 ? b : a, 0.85));
    g.addColorStop(1, rgba(a, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(n.x, n.y, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  // nucleus
  const ng = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
  ng.addColorStop(0, rgba([255, 255, 255], 0.9));
  ng.addColorStop(0.25, rgba(a, 0.5));
  ng.addColorStop(1, rgba(a, 0));
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSolar(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h);
  drawAmbient(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'lighter';
  // corona rays
  const rays = 18;
  for (let i = 0; i < rays; i++) {
    const ang = (i / rays) * Math.PI * 2 + t * 0.18;
    const len = R * (1.28 + 0.22 * Math.sin(t * (1.3 + energy * 1.6) + i * 1.9) + 0.1 * Math.sin(t * 2.3 + i));
    const spread = 0.16;
    const g = ctx.createLinearGradient(Math.cos(ang) * R * 0.7, Math.sin(ang) * R * 0.7, Math.cos(ang) * len, Math.sin(ang) * len);
    g.addColorStop(0, rgba(a, 0.5));
    g.addColorStop(0.5, rgba(b, 0.18));
    g.addColorStop(1, rgba(b, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang - spread * 0.5) * R * 0.82, Math.sin(ang - spread * 0.5) * R * 0.82);
    ctx.quadraticCurveTo(Math.cos(ang - spread * 0.2) * len * 0.85, Math.sin(ang - spread * 0.2) * len * 0.85, Math.cos(ang) * len, Math.sin(ang) * len);
    ctx.quadraticCurveTo(Math.cos(ang + spread * 0.2) * len * 0.85, Math.sin(ang + spread * 0.2) * len * 0.85, Math.cos(ang + spread * 0.5) * R * 0.82, Math.sin(ang + spread * 0.5) * R * 0.82);
    ctx.closePath();
    ctx.fill();
  }
  // sun body
  const sr = R * (0.86 + Math.sin(t * 1.4) * 0.015);
  const body = ctx.createRadialGradient(-R * 0.18, -R * 0.18, 0, 0, 0, sr);
  body.addColorStop(0, 'rgba(255,255,255,1)');
  body.addColorStop(0.3, rgba(mix(a, [255, 255, 255], 0.5), 0.98));
  body.addColorStop(0.68, rgba(a, 0.95));
  body.addColorStop(0.9, rgba(b, 0.85));
  body.addColorStop(1, rgba(b, 0));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, sr, 0, Math.PI * 2);
  ctx.fill();
  // granulation arcs
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, sr * 0.95, 0, Math.PI * 2);
  ctx.clip();
  for (let i = 0; i < 6; i++) {
    const rr = sr * (0.2 + i * 0.14);
    ctx.beginPath();
    ctx.arc(Math.sin(t * 0.7 + i) * sr * 0.15, Math.cos(t * 0.9 + i * 1.4) * sr * 0.15, rr, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(mix(c, [255, 255, 255], 0.4), 0.16);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
  // flares
  for (let i = 0; i < 3; i++) {
    const ph = (t * (0.28 + energy * 0.25) + i * 0.33) % 1;
    if (ph > 0.75) continue;
    const k = Math.sin((ph / 0.75) * Math.PI);
    const ang = i * 2.2 + 0.4;
    const x0 = Math.cos(ang) * sr * 0.94;
    const y0 = Math.sin(ang) * sr * 0.94;
    const x1 = Math.cos(ang + 0.35 * (i - 1)) * sr * (1.15 + k * 0.45);
    const y1 = Math.sin(ang + 0.35 * (i - 1)) * sr * (1.15 + k * 0.45);
    ctx.strokeStyle = rgba(mix(a, [255, 255, 255], 0.5), 0.75 * k);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(Math.cos(ang) * sr * 1.4, Math.sin(ang) * sr * 1.4, x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAurora(o: DrawCtx): void {
  const { ctx, w, h, t, energy, a, b, c } = o;
  const cx = w / 2, cy = h / 2, R = orbRadius(w, h);
  drawAmbient(o);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalCompositeOperation = 'lighter';
  // ribbons
  const ribbons: [RGB, number, number, number][] = [
    [a, 1.5, 0.24, 0.0042],
    [b, 1.25, 0.2, 0.005],
    [c, 1.55, 0.18, 0.0038],
    [mix(a, [255, 255, 255], 0.4), 1.05, 0.15, 0.006],
  ];
  ribbons.forEach(([col, radiusK, amp, freq], idx) => {
    for (let layer = 0; layer < 2; layer++) {
      ctx.beginPath();
      const width = R * (0.16 + layer * 0.1);
      for (let i = -40; i <= 40; i++) {
        const x = (i / 40) * R * radiusK;
        const wave = Math.sin(x * (freq * 10) + t * (0.75 + idx * 0.24) + idx * 1.7) * R * amp;
        const wave2 = Math.sin(x * (freq * 20) - t * (0.5 + layer * 0.2) + idx) * R * amp * 0.4;
        const y = wave + wave2 + Math.sin(idx * 1.3 + t * 0.3) * R * 0.22;
        if (i === -40) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const g = ctx.createLinearGradient(-R * radiusK, 0, R * radiusK, 0);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(0.3, rgba(col, 0.45));
      g.addColorStop(0.6, rgba(col, 0.7));
      g.addColorStop(1, rgba(col, 0));
      ctx.strokeStyle = g;
      ctx.lineWidth = width * (layer === 0 ? 1 : 0.55);
      ctx.lineCap = 'round';
      ctx.shadowColor = rgba(col, 0.55);
      ctx.shadowBlur = 18;
      ctx.stroke();
    }
  });
  ctx.shadowBlur = 0;
  // central pearl
  const pr = R * (0.34 + Math.sin(t * 1.3) * 0.02);
  const pg = ctx.createRadialGradient(0, 0, 0, 0, 0, pr);
  pg.addColorStop(0, 'rgba(255,255,255,0.95)');
  pg.addColorStop(0.35, rgba(mix(a, [255, 255, 255], 0.5), 0.75));
  pg.addColorStop(0.75, rgba(a, 0.25 + energy * 0.2));
  pg.addColorStop(1, rgba(a, 0));
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.fill();
  // orbit sparks
  for (let i = 0; i < 14; i++) {
    const ang = t * (0.4 + i * 0.02) + i * 1.6;
    const rad = R * (0.62 + 0.25 * Math.sin(i * 3.1));
    const px = Math.cos(ang) * rad * 1.2;
    const py = Math.sin(ang) * rad * 0.55 + Math.sin(t + i) * R * 0.2;
    ctx.fillStyle = rgba(mix(b, [255, 255, 255], 0.4), 0.55 + 0.35 * Math.sin(t * 2 + i));
    ctx.beginPath();
    ctx.arc(px, py, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const DRAWERS: Record<OrbStyleId, (o: DrawCtx) => void> = {
  nebula: drawNebula,
  quantum: drawQuantum,
  prism: drawPrism,
  reactor: drawReactor,
  swarm: drawSwarm,
  mesh: drawMesh,
  solar: drawSolar,
  aurora: drawAurora,
};

export type OrbProps = {
  state?: OrbState;
  styleId?: OrbStyleId;
  size?: number;
  /** scales the internal energy (used by previews) */
  intensity?: number;
  className?: string;
  ariaLabel?: string;
};

export function Orb({ state = 'idle', styleId, size, intensity = 1, className, ariaLabel }: OrbProps) {
  const { data } = useApp();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const activeStyle = styleId ?? data.settings.orbStyle;
  const { theme, orbTint, reduceMotion } = data.settings;

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const meta = getTheme(theme);
    const a = hexToRgb(orbTint ?? meta.orb[0]);
    const b = hexToRgb(meta.orb[1]);
    const c = hexToRgb(meta.orb[2]);
    const energy = Math.min(1, ORB_STATE_ENERGY[state] * intensity + (state === 'speaking' ? 0.08 : 0));
    const draw = DRAWERS[activeStyle] ?? DRAWERS.nebula;
    let raf = 0;
    let w = 0, h = 0, dpr = 1;
    let disposed = false;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const side = Math.max(120, Math.min(rect.width || 280, rect.height || 280));
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.round(side * dpr);
      h = Math.round(side * dpr);
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${side}px`;
      canvas.style.height = `${side}px`;
    };

    const start = performance.now();
    const frame = (now: number) => {
      if (disposed) return;
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = state === 'error' ? 0.9 : 1;
      const drawCtx: DrawCtx = { ctx, w, h, t, energy, a, b, c, state, scale: dpr };
      draw(drawCtx);
      if (state === 'error') {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = 'rgba(255, 60, 80, 0.35)';
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, orbRadius(w, h) * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      if (!reduceMotion) raf = requestAnimationFrame(frame);
    };

    resize();
    frame(performance.now() + (reduceMotion ? 1400 : 0));

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      resize();
      if (reduceMotion) {
        ctx.clearRect(0, 0, w, h);
        draw({ ctx, w, h, t: 1.4, energy, a, b, c, state, scale: dpr });
      }
    }) : null;
    ro?.observe(wrap);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [activeStyle, state, theme, orbTint, reduceMotion, intensity]);

  return (
    <div
      ref={wrapRef}
      className={`relative flex items-center justify-center ${className ?? ''}`}
      style={size ? { width: size, height: size } : undefined}
      role="img"
      aria-label={ariaLabel ?? `Vani orb — ${activeStyle} — ${state}`}
    >
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}
