/** Shared types + friendly Hinglish error messages for the voice layer (speech-to-text + TTS). */

export type SpeechErrorCode =
  | 'permission'
  | 'unavailable'
  | 'unsupported'
  | 'network'
  | 'no_match'
  | 'speech_timeout'
  | 'busy'
  | 'audio'
  | 'language'
  | 'rate_limit'
  | 'server'
  | 'unknown'
  | 'cancelled';

export type SpeechPermission = 'granted' | 'prompt' | 'denied' | 'unsupported';

export type SpeechEvent =
  | { type: 'ready' }
  | { type: 'speech_start' }
  | { type: 'rms'; value: number }
  | { type: 'partial'; text: string }
  | { type: 'final'; text: string }
  | { type: 'end' }
  | { type: 'cancelled' }
  | { type: 'error'; code: SpeechErrorCode; message?: string };

export type SpeechStartOptions = {
  lang?: string;
  preferOffline?: boolean;
  partialResults?: boolean;
  maxResults?: number;
};

export type SpeechEngineKind = 'native' | 'web' | 'unsupported';

export interface SpeechEngine {
  readonly kind: SpeechEngineKind;
  available(): Promise<boolean>;
  permission(): Promise<SpeechPermission>;
  requestPermission(): Promise<SpeechPermission>;
  start(opts?: SpeechStartOptions): Promise<void>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
  subscribe(listener: (event: SpeechEvent) => void): () => void;
}

export type TtsVoice = {
  /** Stable id used when saving the preference and starting an utterance (voiceURI / engine voice name). */
  id: string;
  label: string;
  locale: string;
  /** True when the voice needs a network connection (Android engine / remote browser voice). */
  network?: boolean;
};

export type TtsEvent = {
  type: 'start' | 'done' | 'error';
  id?: string;
  code?: string;
  message?: string;
};

export type SpeakOptions = {
  text: string;
  /** Caller-chosen id echoed back in events so stale utterances can be ignored. */
  id?: string;
  lang?: string;
  rate?: number;
  pitch?: number;
  /** TtsVoice id; empty / undefined means the engine's best voice for `lang`. */
  voice?: string;
  /** 'flush' replaces current playback (default); 'add' appends seamlessly to the active queue. */
  queue?: 'flush' | 'add';
};

export type TtsInitResult = { ready: boolean; engine?: string; voices: TtsVoice[] };

export type TtsEngineKind = 'native' | 'web' | 'unsupported';

export interface TtsEngine {
  readonly kind: TtsEngineKind;
  init(): Promise<TtsInitResult>;
  listVoices(): Promise<TtsVoice[]>;
  speak(opts: SpeakOptions): Promise<void>;
  stop(): Promise<void>;
  subscribe(listener: (event: TtsEvent) => void): () => void;
}

export type VoiceErrorCode = SpeechErrorCode | 'tts_unavailable' | 'tts_failed';

export class VoiceError extends Error {
  code: VoiceErrorCode;

  constructor(code: VoiceErrorCode, message?: string) {
    super(message || (code.startsWith('tts_') ? ttsErrorMessage(code) : speechErrorMessage(code as SpeechErrorCode)));
    this.name = 'VoiceError';
    this.code = code;
  }
}

const SPEECH_CODES: SpeechErrorCode[] = [
  'permission', 'unavailable', 'unsupported', 'network', 'no_match', 'speech_timeout',
  'busy', 'audio', 'language', 'rate_limit', 'server', 'unknown', 'cancelled',
];

export function isSpeechErrorCode(value: unknown): value is SpeechErrorCode {
  return typeof value === 'string' && (SPEECH_CODES as string[]).includes(value);
}

export function speechErrorMessage(code: SpeechErrorCode): string {
  switch (code) {
    case 'permission':
      return 'Microphone ki permission nahi mili. Settings → Permissions me mic allow karo, phir dobara bolo.';
    case 'unavailable':
      return 'Is phone par speech recognition service nahi mili. Google app ya Speech Recognition engine enable karo.';
    case 'unsupported':
      return 'Is browser me speech recognition support nahi hai — Android app me mic kaam karega.';
    case 'network':
      return 'Speech recognition ko network nahi mila. Internet check karo ya Voice Engine me on-device recognition on karo.';
    case 'no_match':
      return 'Kuch sunai nahi diya. Thoda paas se, saaf bol ke dobara try karo.';
    case 'speech_timeout':
      return 'Koi awaaz nahi aayi. Mic dabao aur bolo.';
    case 'busy':
      return 'Mic abhi busy hai — ek second ruk ke dobara bolo.';
    case 'audio':
      return 'Mic se awaaz nahi aa rahi. Koi doosri app to mic use nahi kar rahi?';
    case 'language':
      return 'Is bhasha ke liye speech recognition available nahi hai. Voice Engine me doosri language chuno.';
    case 'rate_limit':
      return 'Speech service abhi busy hai. Thodi der baad try karo.';
    case 'server':
      return 'Speech service se jawab nahi mila. Dobara try karo.';
    case 'cancelled':
      return 'Sunna rok diya.';
    default:
      return 'Awaaz samajh nahi aayi. Dobara try karo.';
  }
}

export function ttsErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'tts_unavailable':
      return 'Is device par TTS engine available nahi hai. Voice Engine me engine check karo.';
    case 'tts_failed':
      return 'Awaaz nahi nikli — Voice Engine me doosri voice ya language try karo.';
    default:
      return 'Awaaz is device par shuru nahi ho payi.';
  }
}
