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
  }): Promise<{ started: boolean }>;
  stop(): Promise<{ stopped: boolean }>;
  addListener(
    eventName: 'ttsEvent',
    listenerFunc: (event: NativeTtsEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

/**
 * Local Capacitor plugins implemented in android/app/src/main/java/com/akashtyagi/vani/.
 * On the web / jsdom build they are inert proxies; callers check isNativeAndroid() first
 * and fall back to fetch / browser speech / localStorage (dev preview and tests only).
 */
export const VaniHttp = registerPlugin<VaniHttpPlugin>('VaniHttp');
export const VaniSecure = registerPlugin<VaniSecurePlugin>('VaniSecure');
export const VaniSpeech = registerPlugin<VaniSpeechPlugin>('VaniSpeech');
export const VaniTts = registerPlugin<VaniTtsPlugin>('VaniTts');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}
