export type OrbStyleId =
  | 'nebula'
  | 'quantum'
  | 'prism'
  | 'reactor'
  | 'swarm'
  | 'mesh'
  | 'solar'
  | 'aurora';

export type OrbStyle = {
  id: OrbStyleId;
  name: string;
  tagline: string;
  accentHint: string;
};

/** 8 original Vani orb looks. Each is rendered procedurally on canvas. */
export const ORB_STYLES: OrbStyle[] = [
  { id: 'nebula', name: 'Nebula Core', tagline: 'Vani’s signature — a living plasma heart', accentHint: 'Swirling plasma halo with drifting stardust' },
  { id: 'quantum', name: 'Quantum Rings', tagline: 'Three tilted gyroscope rings around a bright nucleus', accentHint: 'Precision HUD with orbiting arcs' },
  { id: 'prism', name: 'Prism Shard', tagline: 'A rotating crystal that catches the light', accentHint: 'Faceted glass with sharp glints' },
  { id: 'reactor', name: 'Pulse Reactor', tagline: 'Concentric plasma rings and radial spokes', accentHint: 'Iron-core reactor that breathes with her voice' },
  { id: 'swarm', name: 'Particle Swarm', tagline: 'Thousands of tiny motes orbiting a hidden core', accentHint: 'Dust that gathers into a sphere' },
  { id: 'mesh', name: 'Neural Mesh', tagline: 'Synapse nodes that light up as she thinks', accentHint: 'Flowing network of connected sparks' },
  { id: 'solar', name: 'Solar Flare', tagline: 'A tiny sun with a restless corona', accentHint: 'Warm, dramatic, high-energy' },
  { id: 'aurora', name: 'Aurora Veil', tagline: 'Slow ribbons of light wrapped around a pearl', accentHint: 'Soft and hypnotic' },
];

export const ORB_STYLE_IDS = ORB_STYLES.map((s) => s.id);

export function getOrbStyle(id: string | undefined | null): OrbStyle {
  return ORB_STYLES.find((s) => s.id === id) ?? ORB_STYLES[0];
}

export function isOrbStyleId(v: unknown): v is OrbStyleId {
  return typeof v === 'string' && (ORB_STYLE_IDS as string[]).includes(v);
}

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'error' | 'connecting';

export const ORB_STATE_ENERGY: Record<OrbState, number> = {
  idle: 0.24,
  connecting: 0.4,
  listening: 0.72,
  thinking: 0.58,
  speaking: 0.95,
  error: 0.36,
};

export const ORB_STATE_LABEL: Record<OrbState, string> = {
  idle: 'Ready when you are',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Speaking…',
  connecting: 'Connecting…',
  error: 'Something needs attention',
};
