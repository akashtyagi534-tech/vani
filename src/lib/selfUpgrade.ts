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
  rollbackTag: string;
  requiresApproval: true;
};

/**
 * Strict approval-first self-upgrade inspector.
 * NEVER modifies source code on its own — only generates proposals for explicit user approval.
 */
export function generateSelfUpgradeProposals(opts: {
  wakeModelInstalled: boolean;
  speakerIdInstalled: boolean;
  nfcSupported?: boolean;
  now?: number;
}): DetailedUpgradeProposal[] {
  const ts = opts.now ?? Date.now();
  const list: DetailedUpgradeProposal[] = [];

  if (!opts.wakeModelInstalled) {
    list.push({
      id: 'prop-wakeword-hey-vani',
      title: 'Train custom "Hey Vani" neural wake-word TFLite model',
      summary: 'Currently using foreground SpeechRecognizer fallback; train a genuine openWakeWord binary classifier for low-power offline "Hey Vani".',
      category: 'skill',
      status: 'pending',
      createdAt: ts,
      filesAffected: [
        'android/app/src/main/assets/models/hey_vani.tflite',
        'android/app/src/main/java/com/akashtyagi/vani/VaniWakeWordEngine.java',
      ],
      benefits: ['True low-power offline neural wake-word detection', 'Removes reliance on SpeechRecognizer in standby'],
      risks: ['Adds ~1–2 MB APK size', 'Requires training dataset tuning to reduce false wakes'],
      rollbackTag: 'v1.0.0-pre-ultra',
      requiresApproval: true,
    });
  }

  if (!opts.speakerIdInstalled) {
    list.push({
      id: 'prop-speaker-id',
      title: 'Add optional on-device speaker verification model',
      summary: 'Enroll the owner voiceprint locally with explicit consent to gate sensitive voice actions.',
      category: 'security',
      status: 'pending',
      createdAt: ts,
      filesAffected: [
        'android/app/src/main/java/com/akashtyagi/vani/VaniAudioEnginePlugin.java',
        'src/lib/voice/guardian.ts',
      ],
      benefits: ['Prevents unauthorized speakers from triggering sensitive tools'],
      risks: ['~26 MB external download required', 'False rejects in loud rooms'],
      rollbackTag: 'v1.0.0-pre-ultra',
      requiresApproval: true,
    });
  }

  list.push({
    id: 'prop-offline-whisper',
    title: 'Optional offline Whisper / Vosk STT pack',
    summary: 'Provide downloadable offline neural speech-to-text for zero-internet Hindi/English recognition.',
    category: 'plugin',
    status: 'pending',
    createdAt: ts,
    filesAffected: [
      'src/lib/models/manager.ts',
      'android/app/src/main/java/com/akashtyagi/vani/VaniSpeechPlugin.java',
    ],
    benefits: ['Works completely offline even on older Android versions without OS on-device STT'],
    risks: ['Large model download (~40–75 MB)', 'Higher CPU/RAM usage during transcription'],
    rollbackTag: 'v1.0.0-pre-ultra',
    requiresApproval: true,
  });

  if (opts.nfcSupported === false) {
    list.push({
      id: 'prop-qr-fallback',
      title: 'Add QR fallback for NFC Tap-Send',
      summary: 'Allow sharing contact/note cards via QR code when device lacks NFC hardware.',
      category: 'ui',
      status: 'pending',
      createdAt: ts,
      filesAffected: ['src/screens/ReferenceScreens.tsx'],
      benefits: ['Works on non-NFC Android phones'],
      risks: ['Minor UI addition'],
      rollbackTag: 'v1.0.0-pre-ultra',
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
