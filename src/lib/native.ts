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

/**
 * Local Capacitor plugins implemented in android/app/src/main/java/com/akashtyagi/vani/.
 * On the web / jsdom build they are inert proxies; callers check isNativeAndroid() first
 * and fall back to fetch + localStorage (dev preview and tests only).
 */
export const VaniHttp = registerPlugin<VaniHttpPlugin>('VaniHttp');
export const VaniSecure = registerPlugin<VaniSecurePlugin>('VaniSecure');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}
