import { Capacitor, registerPlugin } from '@capacitor/core';

export type NativeHttpRequest = {
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
};

export type NativeHttpResponse = {
  status: number;
  headers?: Record<string, string>;
  body?: string;
};

export type NativeHttpEvent = {
  id: string;
  type: 'start' | 'line' | 'done' | 'error' | 'aborted';
  status?: number;
  headers?: Record<string, string>;
  line?: string;
  errorBody?: string;
  code?: string;
  message?: string;
};

export interface VaniHttpPlugin {
  request(options: NativeHttpRequest): Promise<NativeHttpResponse>;
  stream(options: NativeHttpRequest & { id: string }): Promise<{ started: boolean }>;
  abort(options: { id: string }): Promise<{ aborted: boolean }>;
  addListener(eventName: 'httpEvent', listenerFunc: (event: NativeHttpEvent) => void): Promise<{ remove: () => Promise<void> }>;
}

export interface VaniSecurePlugin {
  get(options: { key: string }): Promise<{ value?: string | null }>;
  set(options: { key: string; value: string }): Promise<{ ok: boolean }>;
  remove(options: { key: string }): Promise<{ ok: boolean }>;
}

export type NativeSpeechPermissionState = 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale';
export type NativeSpeechPermissionMap = { microphone?: NativeSpeechPermissionState };

export type NativeSpeechEvent = {
  type: 'ready' | 'speech_start' | 'rms' | 'partial' | 'final' | 'error' | 'cancelled';
  /** Echo of the `id` passed to start(); lets the JS driver drop events from older sessions. */
  session?: string;
  value?: number;
  text?: string;
  code?: string;
  message?: string;
};

export interface VaniSpeechPlugin {
  available(): Promise<{ available: boolean; onDevice: boolean }>;
  checkPermissions(): Promise<NativeSpeechPermissionMap>;
  requestPermissions(options?: { permissions?: string[] }): Promise<NativeSpeechPermissionMap>;
  start(options: {
    /** Session tag echoed back on every speechEvent. */
    id?: string;
    lang?: string;
    preferOffline?: boolean;
    partialResults?: boolean;
    maxResults?: number;
  }): Promise<{ started: boolean; onDevice?: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  cancel(): Promise<{ cancelled: boolean }>;
  addListener(
    eventName: 'speechEvent',
    listenerFunc: (event: NativeSpeechEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export type NativeTtsVoice = { name: string; label: string; locale: string; network?: boolean };
export type NativeTtsEvent = { type: 'start' | 'done' | 'error'; id?: string; code?: string; message?: string };

export interface VaniTtsPlugin {
  init(): Promise<{ ready: boolean; engine?: string; voices?: NativeTtsVoice[] }>;
  getVoices(): Promise<{ voices: NativeTtsVoice[] }>;
  speak(options: {
    text: string;
    id?: string;
    lang?: string;
    rate?: number;
    pitch?: number;
    voice?: string;
    queue?: 'flush' | 'add';
  }): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(
    eventName: 'ttsEvent',
    listenerFunc: (event: NativeTtsEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export type NativeToolPermissionMap = { notifications?: NativeSpeechPermissionState };

export type NativeDeviceStatus = {
  battery: number;
  charging: boolean;
  temperatureC?: number;
  voltageMv?: number;
  health?: string;
  batteryStatus?: string;
  pluggedSource?: string;
  storageTotalMb?: number;
  storageFreeMb?: number;
  brightness?: number;
  canWriteSettings?: boolean;
  isMusicActive?: boolean;
  alarmVolumePercent?: number;
  ringVolumePercent?: number;
  online: boolean;
  network: string;
  volume?: number;
  maxVolume?: number;
  volumePercent?: number;
  ringer?: string;
  sdk: number;
  model: string;
};

export type NativeReminder = {
  id: string;
  title: string;
  body: string;
  triggerAt: number;
};

export interface VaniToolsPlugin {
  deviceStatus(): Promise<NativeDeviceStatus>;
  setVolume(options: { level?: number; action?: string; stream?: 'music' | 'alarm' | 'ring' | 'notification' }): Promise<{ level: number; max: number; percent: number; stream?: string }>;
  setBrightness(options: { level?: number; action?: 'up' | 'down' | 'max' | 'min' }): Promise<{ ok: boolean; brightness?: number; needsPermission?: boolean; opened?: string }>;
  setRinger(options: { mode: string }): Promise<{ ringer: string }>;
  mediaControl(options: { action: string }): Promise<{ action: string; ok: boolean }>;
  openCamera(options?: { facing?: 'front' | 'back'; mode?: 'photo' | 'video' }): Promise<{ ok: boolean; facing: string; mode: string }>;
  copyToClipboard(options: { text: string }): Promise<{ ok: boolean }>;
  vibrate(options: { ms?: number }): Promise<{ ms: number }>;
  openApp(options: { name: string }): Promise<{ opened: string }>;
  openUrl(options: { url: string }): Promise<{ url: string }>;
  reminderAdd(options: { id?: string; title: string; body?: string; triggerAt: number }): Promise<NativeReminder>;
  reminderList(): Promise<{ reminders: NativeReminder[] }>;
  reminderCancel(options: { id: string }): Promise<{ cancelled: boolean }>;
  reminderCancelAll(): Promise<{ cancelled: number }>;
  checkPermissions(): Promise<NativeToolPermissionMap>;
  requestPermissions(options?: { permissions?: string[] }): Promise<NativeToolPermissionMap>;
}

/**
 * Local Capacitor plugins implemented in android/app/src/main/java/com/akashtyagi/vani/.
 * On the web / jsdom build they are inert proxies; callers check isNativeAndroid() first
 * and fall back to fetch / browser speech / localStorage (dev preview and tests only).
 */
export type NativeAutomationPermissionStatus = {
  mic: boolean;
  camera: boolean;
  notifications: boolean;
  accessibility: boolean;
  notificationListener: boolean;
  foregroundService: boolean;
  paymentGuard: boolean;
  assistantActive: boolean;
  overlay: boolean;
  batteryUnrestricted: boolean;
  torchAvailable: boolean;
  autoStartOnBoot: boolean;
};

export type NativeNotificationItem = {
  key: string;
  pkg: string;
  title: string;
  text: string;
  ts: number;
  canReply?: boolean;
};

export type SettingsTarget =
  | 'accessibility'
  | 'notifications'
  | 'overlay'
  | 'battery'
  | 'assistant'
  | 'app_notifications'
  | 'app';

export type NativeSystemEventPrefs = {
  userName: string;
  chargerConnected: boolean;
  chargerDisconnected: boolean;
  batteryLow: boolean;
  batteryCritical: boolean;
  batteryFull: boolean;
  headphonesIn: boolean;
  headphonesOut: boolean;
  btConnect: boolean;
  btDisconnect: boolean;
  speakNativeFallback: boolean;
  cooldownSec: number;
};

export type NativeSystemEventPayload = {
  type: string;
  title: string;
  message: string;
  ts: number;
  battery?: number;
  source?: string;
  shouldSpeak?: boolean;
};

export type NativeNowPlaying = {
  available: boolean;
  playing: boolean;
  title?: string;
  artist?: string;
  album?: string;
  pkg?: string;
};

export interface VaniAutomationPlugin {
  getPermissionStatus(): Promise<NativeAutomationPermissionStatus>;
  openSystemSettings(options: { target: SettingsTarget }): Promise<{ opened: string }>;
  setPaymentGuard(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  setAutoStartOnBoot(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  startForegroundVoice(): Promise<{ running: boolean }>;
  stopForegroundVoice(): Promise<{ running: boolean }>;
  startFloatingBubble(options?: { style?: 'orb' | 'island' }): Promise<{ running: boolean; style: string }>;
  stopFloatingBubble(): Promise<{ running: boolean }>;
  getFloatingBubbleStatus(): Promise<{ running: boolean; style: string; permitted: boolean }>;
  readScreenText(): Promise<{ text: string }>;
  tapScreenText(options: { text: string }): Promise<{ ok: boolean }>;
  typeScreenText(options: { text: string }): Promise<{ ok: boolean }>;
  pressBack(): Promise<{ ok: boolean }>;
  pressHome(): Promise<{ ok: boolean }>;
  openAppByLabel(options: { name: string }): Promise<{ ok: boolean }>;
  getNotifications(options?: { limit?: number }): Promise<{ enabled: boolean; items: NativeNotificationItem[] }>;
  clearNotifications(): Promise<{ ok: boolean }>;
  setTorch(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
  setAlarm(options: { hour: number; minute: number; message?: string }): Promise<{ ok: boolean }>;
  setTimer(options: { seconds: number; message?: string }): Promise<{ ok: boolean }>;
  shareText(options: { text: string; title?: string }): Promise<{ ok: boolean }>;
  listInstalledApps(): Promise<{ apps: { label: string; pkg: string }[] }>;
  scrollScreen(options: { direction: 'up' | 'down' | 'left' | 'right' }): Promise<{ ok: boolean }>;
  openRecents(): Promise<{ ok: boolean }>;
  openNotificationsShade(): Promise<{ ok: boolean }>;
  openQuickSettings(): Promise<{ ok: boolean }>;
  takeScreenshot(): Promise<{ ok: boolean; reason?: string }>;
  listVisibleActions(): Promise<{ actions: { label: string; kind: string }[] }>;
  stopAutomation(): Promise<{ stopped: boolean }>;
  getNowPlaying(): Promise<NativeNowPlaying>;
  getSystemEventPrefs(): Promise<NativeSystemEventPrefs>;
  setSystemEventPrefs(options: Partial<NativeSystemEventPrefs>): Promise<NativeSystemEventPrefs>;
  getSystemEventHistory(): Promise<{ items: NativeSystemEventPayload[] }>;
  clearSystemEventHistory(): Promise<{ ok: boolean }>;
  replyNotification(options: { key: string; text: string }): Promise<{ ok: boolean }>;
  dialPhone(options: { number: string }): Promise<{ ok: boolean; number?: string }>;
  composeSms(options: { number: string; body?: string }): Promise<{ ok: boolean }>;
  composeEmail(options: { to: string; subject?: string; body?: string }): Promise<{ ok: boolean }>;
  openDeviceSetting(options: { target: string }): Promise<{ opened: string }>;
  findMyPhone(options?: { stop?: boolean }): Promise<{ ringing: boolean }>;
  addListener(
    eventName: 'systemEvent',
    listenerFunc: (event: NativeSystemEventPayload) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  getHardwareCapabilities(): Promise<{
    nfcSupported: boolean;
    nfcEnabled: boolean;
    hceSupported: boolean;
    nfcCardEnabled: boolean;
    nfcCardPayload: string;
    liveWallpaperSupported: boolean;
    termuxInstalled: boolean;
    sdkInt?: number;
    android15Plus?: boolean;
    android16Plus?: boolean;
    hasBluetooth?: boolean;
    hasMic?: boolean;
    hasCamera?: boolean;
    hasFlash?: boolean;
    isLowRamDevice?: boolean;
  }>;
  openLiveWallpaperPicker(): Promise<{ ok: boolean }>;
  setNfcCardPayload(options: { enabled: boolean; text: string }): Promise<{ enabled: boolean; text: string }>;
}

export type NativeModelProgressEvent = {
  id: string;
  downloaded: number;
  total: number;
  attempt?: number;
};

export interface VaniModelsPlugin {
  getStorageInfo(): Promise<{ freeBytes: number; usedBytes: number }>;
  listInstalled(): Promise<{ models: { id: string; bytes: number }[] }>;
  downloadModel(options: {
    id: string;
    url: string;
    fileName: string;
    sha256: string;
    bytes: number;
  }): Promise<{ id: string; bytes: number; sha256: string; attempts?: number }>;
  cancelDownload(options: { id: string }): Promise<{ cancelled: boolean }>;
  verifyModel(options: {
    id: string;
    fileName: string;
    sha256: string;
  }): Promise<{ ok: boolean; sha256?: string; bytes?: number; reason?: string }>;
  deleteModel(options: { id: string }): Promise<{ ok: boolean }>;
  addListener(
    eventName: 'modelProgress',
    listenerFunc: (event: NativeModelProgressEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export type NativeAudioTelemetryEvent = {
  rms: number;
  vadProb: number;
  isSpeech: boolean;
  vadNeural: boolean;
  dtlnActive: boolean;
  hwAec: boolean;
  hwNs: boolean;
  noiseFloor: number;
  avgLatencyMs: number;
  framesProcessed: number;
  droppedFrames: number;
};

export type NativeAudioBargeInEvent = {
  vadProb: number;
  rms: number;
  vadNeural: boolean;
};

export type NativeAudioLaughterEvent = {
  score: number;
};

export interface VaniTermuxPlugin {
  getStatus(): Promise<{ installed: boolean; permissionGranted: boolean }>;
  runCommand(options: { command: string; confirmed: boolean; strictAllowlist?: boolean }): Promise<{ dispatched: boolean; command: string }>;
}

export interface VaniBiometricPlugin {
  isAvailable(): Promise<{ available: boolean; deviceSecure: boolean; sdkSupported: boolean }>;
  authenticate(options?: { title?: string; subtitle?: string }): Promise<{ authenticated: boolean }>;
}

export type NativeAudioEngineStatus = {
  streaming: boolean;
  bundledModelsReady?: boolean;
  sampleRate: number;
  vadLoaded: boolean;
  vadSignature: string;
  vadInstalled: boolean;
  dtlnLoaded: boolean;
  dtlnShapes: string;
  dtlnInstalled: boolean;
  wakeLoaded: boolean;
  wakeMode: 'custom-tflite' | 'speech-recognizer-fallback';
  wakeStatus: string;
  hwAecActive: boolean;
  hwNsActive: boolean;
  framesProcessed: number;
  droppedFrames: number;
  rms: number;
  vadProb: number;
  isSpeech: boolean;
  noiseFloor: number;
  avgLatencyMs: number;
  lastError: string;
  foregroundActive: boolean;
  yamnetLoaded?: boolean;
  yamnetInstalled?: boolean;
  yamnetShapes?: string;
  laughterScore?: number;
  audioRoute?: string;
};

export type NativeDiagnosticsResult = {
  sileroVad: {
    ok: boolean;
    silenceProb: number;
    toneProb: number;
    latencyMs: number;
    signature: string;
    error: string;
  };
  dtlnAec: {
    ok: boolean;
    inRms: number;
    outRms: number;
    latencyMs: number;
    shapes: string;
    error: string;
  };
  yamnet?: {
    ok: boolean;
    laughterScore: number;
    latencyMs: number;
    shapes: string;
    error: string;
  };
  audioRoute?: string;
  wakeLoaded: boolean;
  wakeStatus: string;
};

export interface VaniAudioEnginePlugin {
  loadModels(): Promise<{
    vadLoaded: boolean;
    vadSignature: string;
    vadError: string;
    dtlnLoaded: boolean;
    dtlnShapes: string;
    dtlnError: string;
    yamnetLoaded?: boolean;
    yamnetShapes?: string;
    yamnetError?: string;
    wakeLoaded: boolean;
    wakeStatus: string;
  }>;
  getStatus(): Promise<NativeAudioEngineStatus>;
  getAudioRoute(): Promise<{ route: string }>;
  runDiagnostics(): Promise<NativeDiagnosticsResult>;
  start(options?: { useDtln?: boolean; useVad?: boolean; useLaughterDetect?: boolean; vadThreshold?: number; bargeInMonitor?: boolean }): Promise<{
    streaming: boolean;
    vadLoaded: boolean;
    dtlnLoaded: boolean;
    hwAecActive: boolean;
    hwNsActive: boolean;
  }>;
  stop(): Promise<{ streaming: boolean }>;
  addListener(
    eventName: 'audioTelemetry',
    listenerFunc: (event: NativeAudioTelemetryEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'bargeIn',
    listenerFunc: (event: NativeAudioBargeInEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'laughter',
    listenerFunc: (event: NativeAudioLaughterEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export interface VaniVoskEvent {
  type: 'partial' | 'final' | 'error' | 'state';
  text?: string;
  lang?: string;
}

export interface VaniVoskPlugin {
  getStatus(): Promise<{
    runtimeAvailable: boolean;
    hiZipDownloaded: boolean;
    hiReady: boolean;
    enInZipDownloaded: boolean;
    enInReady: boolean;
    listening: boolean;
    loadedLang: string;
  }>;
  extractModel(opts: { lang?: string }): Promise<{ ready: boolean; modelId: string; path: string }>;
  startListening(opts: { lang?: string }): Promise<{ listening: boolean; modelId?: string }>;
  stopListening(): Promise<{ listening: boolean }>;
  deleteModel(opts: { lang?: string }): Promise<{ deleted: boolean; modelId: string }>;
  addListener(
    eventName: 'voskEvent',
    listenerFunc: (event: VaniVoskEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export interface VaniSpeakerIdPlugin {
  getStatus(): Promise<{
    modelInstalled: boolean;
    modelId: string;
    enrolled: boolean;
    sampleCount: number;
    recommendedSamples: number;
    encrypted: boolean;
  }>;
  enrollSample(opts: { consent: boolean }): Promise<{ enrolled: boolean; sampleCount: number; encrypted: boolean }>;
  verifyAudio(opts?: { threshold?: number }): Promise<{ matched: boolean; score: number; threshold: number }>;
  deleteVoiceprint(): Promise<{ deleted: boolean }>;
}

export interface VaniFaceBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  score: number;
}

export interface VaniFaceSecurityPlugin {
  getStatus(): Promise<{
    blazeFaceBundled: boolean;
    identityRecognition: boolean;
    backgroundCameraAllowed: boolean;
    note: string;
  }>;
  detectFacesInImage(opts: { base64: string; threshold?: number }): Promise<{
    count: number;
    faces: VaniFaceBox[];
    detector: string;
    identityMatched: boolean;
  }>;
}

export interface VaniNeuralTtsEvent {
  type: 'start' | 'done' | 'error' | 'paused' | 'resumed';
  id?: string;
  message?: string;
}

export interface VaniNeuralTtsPlugin {
  getStatus(): Promise<{
    runtimeAvailable: boolean;
    runtime: string;
    loadedVoiceId: string;
    voices: Record<string, { downloaded: boolean; ready: boolean }>;
  }>;
  extractVoice(opts: { id: string }): Promise<{ ready: boolean; id: string; dir: string }>;
  speak(opts: { text: string; voiceId?: string; id?: string; speed?: number; queue?: 'flush' | 'add' }): Promise<{ started: boolean; id: string }>;
  pause(): Promise<{ paused: boolean }>;
  resume(): Promise<{ resumed: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  deleteVoice(opts: { id: string }): Promise<{ deleted: boolean; id: string }>;
  addListener(
    eventName: 'neuralTtsEvent',
    listenerFunc: (event: VaniNeuralTtsEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

export const VaniHttp = registerPlugin<VaniHttpPlugin>('VaniHttp');
export const VaniSecure = registerPlugin<VaniSecurePlugin>('VaniSecure');
export const VaniSpeech = registerPlugin<VaniSpeechPlugin>('VaniSpeech');
export const VaniTts = registerPlugin<VaniTtsPlugin>('VaniTts');
export const VaniTools = registerPlugin<VaniToolsPlugin>('VaniTools');
export const VaniAutomation = registerPlugin<VaniAutomationPlugin>('VaniAutomation');
export const VaniModels = registerPlugin<VaniModelsPlugin>('VaniModels');
export const VaniAudioEngine = registerPlugin<VaniAudioEnginePlugin>('VaniAudioEngine');
export const VaniTermux = registerPlugin<VaniTermuxPlugin>('VaniTermux');
export const VaniBiometric = registerPlugin<VaniBiometricPlugin>('VaniBiometric');
export const VaniVosk = registerPlugin<VaniVoskPlugin>('VaniVosk');
export const VaniSpeakerId = registerPlugin<VaniSpeakerIdPlugin>('VaniSpeakerId');
export const VaniFaceSecurity = registerPlugin<VaniFaceSecurityPlugin>('VaniFaceSecurity');
export interface VaniWakeWordStudioStatus {
  pos: number;
  neg: number;
  noise: number;
  speakerOverlap: number;
  readyForTraining: boolean;
  recent: { file: string; label: string; speaker: string; accent: string; split: string; duration_s: number; rms: number }[];
  model: {
    installed: boolean;
    loaded: boolean;
    sizeBytes: number;
    sha256?: string;
    inputType: string;
    outputType: string;
    inputShape: string;
    threshold: number;
    statusMessage: string;
  };
}

export interface VaniWakeWordStudioPlugin {
  getDatasetStatus(): Promise<VaniWakeWordStudioStatus>;
  recordClip(opts: {
    label: 'pos' | 'neg' | 'noise';
    speaker: string;
    accent: string;
    durationMs?: number;
    consentConfirmed: boolean;
  }): Promise<VaniWakeWordStudioStatus & { savedFile: string; rms: number; split: string }>;
  deleteClip(opts: { file: string }): Promise<VaniWakeWordStudioStatus>;
  exportDatasetZip(): Promise<{ exported: boolean; entries: number; sizeBytes: number }>;
  pickAndImportModel(): Promise<VaniWakeWordStudioStatus & { imported: boolean; sha256: string }>;
  testModel(opts?: { threshold?: number; requiredHits?: number }): Promise<{
    ok: boolean;
    zeroInputScore: number;
    inputType: string;
    outputType: string;
    inputShape: string;
    threshold: number;
    statusMessage: string;
  }>;
  clearModel(): Promise<VaniWakeWordStudioStatus>;
}

export interface VaniAvatarStatus {
  filamentAvailable: boolean;
  glbInstalled: boolean;
  glbSizeBytes: number;
  glbSha256?: string;
}

export interface VaniAvatarPlugin {
  getStatus(): Promise<VaniAvatarStatus>;
  pickAndImportGlb(): Promise<{ imported: boolean; sizeBytes: number; sha256: string; filamentAvailable: boolean }>;
  openNativeViewer(): Promise<{ opened: boolean }>;
  clearGlb(): Promise<{ cleared: boolean }>;
}

export const VaniNeuralTts = registerPlugin<VaniNeuralTtsPlugin>('VaniNeuralTts');
export const VaniWakeWordStudio = registerPlugin<VaniWakeWordStudioPlugin>('VaniWakeWordStudio');
export const VaniAvatar = registerPlugin<VaniAvatarPlugin>('VaniAvatar');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}
