export type SourceMirrorRecord = {
  name: string;
  mirrorUrl: string;
  upstreamLabel: string;
  license: string;
  commitSha: string;
  filesCount: number;
  status: 'mirrored-and-ported' | 'mirrored-archive' | 'owned-and-bundled';
  localPath: string;
};

export type SkippedSourceRecord = {
  name: string;
  license: string;
  reason: string;
};

export const OWNED_SOURCES: SourceMirrorRecord[] = [
  {
    name: 'vani-skills-catalog',
    mirrorUrl: 'https://github.com/akashtyagi534-tech/vani-skills-catalog',
    upstreamLabel: 'Clean-room original for Vani',
    license: 'MIT',
    commitSha: 'fbfec2af04430afe2bbeead11ad6e6c4c13b7002',
    filesCount: 48,
    status: 'owned-and-bundled',
    localPath: 'src/lib/skills/catalog.ts & backups/skills-index.json',
  },
  {
    name: 'maya-plugins-marketplace',
    mirrorUrl: 'https://github.com/akashtyagi534-tech/maya-plugins-marketplace',
    upstreamLabel: 'Mirrored MIT plugin catalog',
    license: 'MIT',
    commitSha: '1eba1a3343c1e14983630def1a2f70b1ba2e4b6d',
    filesCount: 11,
    status: 'mirrored-and-ported',
    localPath: 'vendor/maya-plugins-marketplace/ & src/lib/plugins/',
  },
  {
    name: 'Maya-RAG',
    mirrorUrl: 'https://github.com/akashtyagi534-tech/Maya-RAG',
    upstreamLabel: 'Mirrored MIT RAG reference',
    license: 'MIT',
    commitSha: '82014e470a2736303de11de67c57076d530c5f9e',
    filesCount: 35,
    status: 'mirrored-and-ported',
    localPath: 'vendor/Maya-RAG/ & src/lib/rag/',
  },
  {
    name: 'hunter-tts-lab',
    mirrorUrl: 'https://github.com/akashtyagi534-tech/hunter-tts-lab',
    upstreamLabel: 'Mirrored MIT desktop TTS lab',
    license: 'MIT',
    commitSha: '03c1b091b31f41f05a1235874205141cc9e9bb8c',
    filesCount: 39,
    status: 'mirrored-and-ported',
    localPath: 'third_party/hunter-tts-lab/, src/lib/voiceLab/, voice_lab_backend/',
  },
  {
    name: 'ghost-creator-vani',
    mirrorUrl: 'https://github.com/akashtyagi534-tech/ghost-creator-vani',
    upstreamLabel: 'Mirrored MIT documentary & marketing pipeline',
    license: 'MIT',
    commitSha: '4bb92f30cea295151e4bbca1a0529b89448c8f01',
    filesCount: 130,
    status: 'mirrored-and-ported',
    localPath: 'third_party/ghost-creator-vani/, src/lib/marketing/, MarketingStudioScreen.tsx',
  },
  {
    name: 'Turmux-setup',
    mirrorUrl: 'https://github.com/akashtyagi534-tech/Turmux-setup',
    upstreamLabel: 'Mirrored MIT Termux build tooling',
    license: 'MIT',
    commitSha: 'c7bb47184d992c0c25b63d330a679f5528bcf635',
    filesCount: 4,
    status: 'mirrored-archive',
    localPath: 'Independent GitHub mirror only',
  },
];

export const SKIPPED_SOURCES: SkippedSourceRecord[] = [
  { name: 'mobile-maya-skills', license: 'None', reason: 'Unlicensed — NOT copied; clean-room playbooks created in vani-skills-catalog.' },
  { name: 'maya-skills-marketplace', license: 'None', reason: 'Unlicensed — NOT copied; Android-safe equivalents written cleanly.' },
  { name: 'jarvis', license: 'README heading only', reason: 'Full MIT LICENSE text missing — skipped conservatively.' },
  { name: 'jarvis-v1 / maya-ui / omni-voice / others (14)', license: 'None or unrelated', reason: 'Skipped to keep Vani legally clean and self-contained (full list in docs/sources/PROVENANCE.json).' },
];

export const RUNTIME_ENDPOINTS_ALLOWLIST = [
  'https://raw.githubusercontent.com/akashtyagi534-tech/vani-skills-catalog/main/index.json',
  'https://generativelanguage.googleapis.com',
  'https://api.groq.com',
  'https://openrouter.ai',
  'https://api.open-meteo.com',
  'https://geocoding-api.open-meteo.com',
  'https://icanhazdadjoke.com',
  'https://open.er-api.com',
];

export function checkRuntimeIndependence(urls: string[] = RUNTIME_ENDPOINTS_ALLOWLIST): {
  independent: boolean;
  blockedUpstreamHits: string[];
} {
  const blocked = urls.filter((u) => /hunterislive-1/i.test(u));
  return { independent: blocked.length === 0, blockedUpstreamHits: blocked };
}
