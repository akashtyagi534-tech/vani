import type { UpgradeProposal } from '../store/state';

export type FeatureStatusLabel =
  | 'IMPLEMENTED AND TESTED'
  | 'IMPLEMENTED BUT DEVICE TEST PENDING'
  | 'PARTIALLY IMPLEMENTED'
  | 'PENDING'
  | 'UNSUPPORTED';

export type SelfAuditEntry = {
  module: string;
  status: FeatureStatusLabel;
  detail: string;
};

export type DetailedUpgradeProposal = UpgradeProposal & {
  filesAffected: string[];
  benefits: string[];
  risks: string[];
  previewDiff: string;
  rollbackTag: string;
  requiresApproval: true;
};

export const PROPOSALS_STORAGE_KEY = 'vani.proposals.v1';
const memoryDecisions: Record<string, UpgradeProposal['status']> = {};

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadProposalDecisions(storage: Storage | null = safeStorage()): Record<string, UpgradeProposal['status']> {
  if (!storage) return { ...memoryDecisions };
  try {
    const raw = storage.getItem(PROPOSALS_STORAGE_KEY);
    if (!raw) return { ...memoryDecisions };
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, UpgradeProposal['status']> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === 'pending' || v === 'approved' || v === 'rejected') out[k] = v;
    }
    return out;
  } catch {
    return { ...memoryDecisions };
  }
}

export function saveProposalDecision(
  id: string,
  status: UpgradeProposal['status'],
  storage: Storage | null = safeStorage(),
): Record<string, UpgradeProposal['status']> {
  memoryDecisions[id] = status;
  const next = { ...loadProposalDecisions(storage), [id]: status };
  if (storage) {
    try {
      storage.setItem(PROPOSALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore quota errors */
    }
  }
  return next;
}

/**
 * Strict approval-first self-upgrade inspector.
 * NEVER modifies source code on its own — only generates proposals + diff preview
 * for explicit user approval.
 */
export function generateSelfUpgradeProposals(opts: {
  wakeModelInstalled: boolean;
  speakerIdInstalled: boolean;
  nfcSupported?: boolean;
  now?: number;
}): DetailedUpgradeProposal[] {
  const ts = opts.now ?? Date.now();
  const saved = loadProposalDecisions();
  const list: DetailedUpgradeProposal[] = [];

  if (!opts.wakeModelInstalled) {
    list.push({
      id: 'prop-wakeword-hey-vani',
      title: 'Train custom "Hey Vani" neural wake-word TFLite model',
      summary: 'Currently using foreground SpeechRecognizer fallback; train a genuine openWakeWord binary classifier for low-power offline "Hey Vani".',
      category: 'skill',
      status: saved['prop-wakeword-hey-vani'] ?? 'pending',
      createdAt: ts,
      filesAffected: [
        'android/app/src/main/assets/models/hey_vani.tflite',
        'android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordEngine.java',
      ],
      benefits: ['True low-power offline neural wake-word detection', 'Removes reliance on SpeechRecognizer in standby'],
      risks: ['Adds ~1–2 MB APK size', 'Requires training dataset tuning to reduce false wakes'],
      previewDiff: [
        '--- a/android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordEngine.java',
        '+++ b/android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordEngine.java',
        '@@ -1 +1 @@',
        '- // Slot awaits trained hey_vani.tflite (fallback: SpeechRecognizer)',
        '+ // Load bundled assets/models/hey_vani.tflite after false-wake QA',
      ].join('\n'),
      rollbackTag: 'v2.1.0-pre-v220',
      requiresApproval: true,
    });
  }

  if (!opts.speakerIdInstalled) {
    list.push({
      id: 'prop-speaker-id',
      title: 'Add optional on-device speaker verification model',
      summary: 'Enroll the owner voiceprint locally with explicit consent to gate sensitive voice actions.',
      category: 'security',
      status: saved['prop-speaker-id'] ?? 'pending',
      createdAt: ts,
      filesAffected: [
        'android/app/src/main/java/com/akashtyagi/vani/VaniAudioEnginePlugin.java',
        'src/lib/voice/guardian.ts',
      ],
      benefits: ['Prevents unauthorized speakers from triggering sensitive tools'],
      risks: ['22.3 MB external Apache-2.0 SpeakerNet download required', 'False rejects in loud rooms'],
      previewDiff: [
        '--- a/src/lib/models/manager.ts',
        '+++ b/src/lib/models/manager.ts',
        '@@ nemo_speakernet_onnx @@',
        '- status: "native-runtime-pending"',
        '+ status: "downloadable" // only after fbank extractor + encrypted store QA',
      ].join('\n'),
      rollbackTag: 'v2.1.0-pre-v220',
      requiresApproval: true,
    });
  }

  list.push({
    id: 'prop-offline-whisper',
    title: 'Optional offline Whisper / Vosk STT pack',
    summary: 'Provide downloadable offline neural speech-to-text for zero-internet Hindi/English recognition.',
    category: 'plugin',
    status: saved['prop-offline-whisper'] ?? 'pending',
    createdAt: ts,
    filesAffected: [
      'src/lib/models/manager.ts',
      'android/app/src/main/java/com/akashtyagi/vani/VaniSpeechPlugin.java',
    ],
    benefits: ['Works completely offline even on older Android versions without OS on-device STT'],
    risks: ['Large model download (35.8–42.4 MB)', 'Higher CPU/RAM usage during transcription'],
    previewDiff: [
      '--- a/android/app/build.gradle',
      '+++ b/android/app/build.gradle',
      '@@ dependencies @@',
      '+ implementation "com.alphacephei:vosk-android:0.3.75" // after SHA-256 & zip extract QA',
    ].join('\n'),
    rollbackTag: 'v2.1.0-pre-v220',
    requiresApproval: true,
  });

  if (opts.nfcSupported === false) {
    list.push({
      id: 'prop-qr-fallback',
      title: 'Add QR fallback for NFC Tap-Send',
      summary: 'Allow sharing contact/note cards via QR code when device lacks NFC hardware.',
      category: 'ui',
      status: saved['prop-qr-fallback'] ?? 'pending',
      createdAt: ts,
      filesAffected: ['src/screens/ReferenceScreens.tsx'],
      benefits: ['Works on non-NFC Android phones'],
      risks: ['Minor UI addition'],
      previewDiff: [
        '--- a/src/screens/UltraPage.tsx',
        '+++ b/src/screens/UltraPage.tsx',
        '@@ NFC HCE Card @@',
        '+ <QrCardPreview payload={nfcText} /> // shown when !hw.nfcSupported',
      ].join('\n'),
      rollbackTag: 'v2.1.0-pre-v220',
      requiresApproval: true,
    });
  }

  return list;
}

export const DANGEROUS_TERMUX_PATTERNS: RegExp[] = [
  /\brm\s+-[a-z]*r[a-z]*f\s+\/?(\s|$|\*)/i,
  /\bmkfs\b/i,
  /\bdd\s+if=/i,
  /\bchmod\s+(-R\s+)?777\s+\//i,
  /:\(\)\s*\{\s*:\|:&\s*\}\s*;:/,
  /\b(curl|wget)\b[^|]*\|\s*(sh|bash|zsh)\b/i,
  /\breboot\b|\bshutdown\b|\bpoweroff\b/i,
  /\bsu\s+-c\b/i,
];

export const TERMUX_SAFE_PREFIXES: readonly string[] = [
  'echo', 'ls', 'pwd', 'date', 'whoami', 'uname', 'cat', 'head', 'tail', 'wc',
  'grep', 'df', 'free', 'uptime', 'python3 --version', 'node -v', 'pnpm -v',
  'git status', 'git log', 'termux-battery-status', 'termux-wifi-connectioninfo',
  'pkg list-installed',
];

const SHELL_CHAIN_RE = /[;|`]|\$\(|&&|\|\|/;

/** Strict client-side Termux command validator before showing the user confirmation modal. */
export function validateTermuxCommand(cmd: string, strictAllowlist = true): { allowed: boolean; reason?: string } {
  const clean = cmd.trim();
  if (!clean) return { allowed: false, reason: 'Command khaali hai.' };
  if (clean.length > 500) return { allowed: false, reason: 'Command 500 characters se bada hai.' };
  for (const re of DANGEROUS_TERMUX_PATTERNS) {
    if (re.test(clean)) {
      return { allowed: false, reason: 'Dangerous system command blocked by Vani security policy.' };
    }
  }
  if (strictAllowlist) {
    if (SHELL_CHAIN_RE.test(clean)) {
      return { allowed: false, reason: 'Shell chaining (;, &&, ||, |, $()) blocked in strict allowlist mode.' };
    }
    const ok = TERMUX_SAFE_PREFIXES.some((p) => clean === p || clean.startsWith(`${p} `));
    if (!ok) {
      return { allowed: false, reason: 'Command is not in Vani strict safe Termux allowlist.' };
    }
  }
  return { allowed: true };
}
