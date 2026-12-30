import { isNativeAndroid, VaniTools, type NativeReminder } from '../native';

export type DeviceStatus = {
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

export type Reminder = {
  id: string;
  title: string;
  body: string;
  triggerAt: number;
};

export type NotificationState = 'granted' | 'denied' | 'unsupported';

export interface DeviceBridge {
  readonly kind: 'native' | 'web';
  status(): Promise<DeviceStatus>;
  setVolume(input: { level?: number; action?: string; stream?: 'music' | 'alarm' | 'ring' | 'notification' }): Promise<{ level: number; max: number; percent: number; stream?: string }>;
  setRinger(mode: string): Promise<{ ringer: string }>;
  mediaControl(action: string): Promise<{ action: string }>;
  vibrate(ms: number): Promise<{ ms: number }>;
  openApp(name: string): Promise<{ opened: string }>;
  openUrl(url: string): Promise<{ url: string }>;
  addReminder(input: { id?: string; title: string; body?: string; triggerAt: number }): Promise<Reminder>;
  listReminders(): Promise<Reminder[]>;
  cancelReminder(id: string): Promise<boolean>;
  cancelAllReminders(): Promise<number>;
  /** Asks for notification permission when needed (Android 13+). */
  ensureNotifications(): Promise<NotificationState>;
}

export const REMINDERS_STORAGE_KEY = 'vani.reminders.v1';

function errText(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: string; code?: string };
    if (typeof e.message === 'string' && e.message.trim()) return e.message.trim();
    if (typeof e.code === 'string' && e.code.trim()) return e.code.trim();
  }
  if (typeof err === 'string' && err.trim()) return err.trim();
  return fallback;
}

function unsupportedNativeOnly(feature: string): Error {
  return new Error(`${feature} sirf Android app me kaam karta hai — browser preview me available nahi hai.`);
}

function normalizeReminder(r: NativeReminder): Reminder {
  return {
    id: String(r?.id ?? ''),
    title: String(r?.title ?? 'Reminder'),
    body: String(r?.body ?? ''),
    triggerAt: Number(r?.triggerAt ?? 0),
  };
}

/* ─────────────────────────── native Android bridge ─────────────────────────── */

export function createNativeDeviceBridge(): DeviceBridge {
  return {
    kind: 'native',
    async status() {
      const s = await VaniTools.deviceStatus();
      return {
        battery: Number(s?.battery ?? 0),
        charging: Boolean(s?.charging),
        temperatureC: typeof s?.temperatureC === 'number' ? s.temperatureC : undefined,
        voltageMv: typeof s?.voltageMv === 'number' ? s.voltageMv : undefined,
        health: typeof s?.health === 'string' ? s.health : undefined,
        batteryStatus: typeof s?.batteryStatus === 'string' ? s.batteryStatus : undefined,
        pluggedSource: typeof s?.pluggedSource === 'string' ? s.pluggedSource : undefined,
        storageTotalMb: typeof s?.storageTotalMb === 'number' ? s.storageTotalMb : undefined,
        storageFreeMb: typeof s?.storageFreeMb === 'number' ? s.storageFreeMb : undefined,
        brightness: typeof s?.brightness === 'number' ? s.brightness : undefined,
        canWriteSettings: typeof s?.canWriteSettings === 'boolean' ? s.canWriteSettings : undefined,
        isMusicActive: typeof s?.isMusicActive === 'boolean' ? s.isMusicActive : undefined,
        alarmVolumePercent: typeof s?.alarmVolumePercent === 'number' ? s.alarmVolumePercent : undefined,
        ringVolumePercent: typeof s?.ringVolumePercent === 'number' ? s.ringVolumePercent : undefined,
        online: Boolean(s?.online),
        network: String(s?.network ?? 'unknown'),
        volume: typeof s?.volume === 'number' ? s.volume : undefined,
        maxVolume: typeof s?.maxVolume === 'number' ? s.maxVolume : undefined,
        volumePercent: typeof s?.volumePercent === 'number' ? s.volumePercent : undefined,
        ringer: typeof s?.ringer === 'string' ? s.ringer : undefined,
        sdk: Number(s?.sdk ?? 0),
        model: String(s?.model ?? 'Android'),
      };
    },
    async setVolume(input) {
      try {
        const res = await VaniTools.setVolume({
          ...(typeof input.level === 'number' ? { level: input.level } : {}),
          ...(input.action ? { action: input.action } : {}),
          ...(input.stream ? { stream: input.stream } : {}),
        });
        return { level: Number(res?.level ?? 0), max: Number(res?.max ?? 1), percent: Number(res?.percent ?? 0), stream: res?.stream };
      } catch (err) {
        throw new Error(errText(err, 'Volume change nahi ho paya.'));
      }
    },
    async setRinger(mode) {
      try {
        const res = await VaniTools.setRinger({ mode });
        return { ringer: String(res?.ringer ?? mode) };
      } catch (err) {
        throw new Error(errText(err, 'Ringer mode change nahi ho paya.'));
      }
    },
    async mediaControl(action) {
      try {
        const res = await VaniTools.mediaControl({ action });
        return { action: String(res?.action ?? action) };
      } catch (err) {
        throw new Error(errText(err, 'Media control nahi chala.'));
      }
    },
    async vibrate(ms) {
      try {
        const res = await VaniTools.vibrate({ ms });
        return { ms: Number(res?.ms ?? ms) };
      } catch (err) {
        throw new Error(errText(err, 'Vibrate nahi ho paya.'));
      }
    },
    async openApp(name) {
      try {
        const res = await VaniTools.openApp({ name });
        return { opened: String(res?.opened ?? name) };
      } catch (err) {
        throw new Error(errText(err, `“${name}” app open nahi ho paya.`));
      }
    },
    async openUrl(url) {
      try {
        const res = await VaniTools.openUrl({ url });
        return { url: String(res?.url ?? url) };
      } catch (err) {
        throw new Error(errText(err, 'Link open nahi ho paya.'));
      }
    },
    async addReminder(input) {
      try {
        const res = await VaniTools.reminderAdd({
          ...(input.id ? { id: input.id } : {}),
          title: input.title,
          ...(input.body ? { body: input.body } : {}),
          triggerAt: Math.round(input.triggerAt),
        });
        return normalizeReminder(res);
      } catch (err) {
        throw new Error(errText(err, 'Reminder save nahi hua.'));
      }
    },
    async listReminders() {
      const res = await VaniTools.reminderList();
      const list = Array.isArray(res?.reminders) ? res.reminders : [];
      return list.map(normalizeReminder).filter((r) => r.id).sort((a, b) => a.triggerAt - b.triggerAt);
    },
    async cancelReminder(id) {
      const res = await VaniTools.reminderCancel({ id });
      return Boolean(res?.cancelled);
    },
    async cancelAllReminders() {
      const res = await VaniTools.reminderCancelAll();
      return Number(res?.cancelled ?? 0);
    },
    async ensureNotifications() {
      try {
        const before = await VaniTools.checkPermissions();
        if (before?.notifications === 'granted') return 'granted';
        // POST_NOTIFICATIONS only exists on Android 13 (API 33); older versions don't need it.
        try {
          const status = await VaniTools.deviceStatus();
          if (status && status.sdk > 0 && status.sdk < 33) return 'granted';
        } catch {
          /* fall through to the runtime request */
        }
        if (before?.notifications === 'denied') return 'denied';
        const after = await VaniTools.requestPermissions();
        return after?.notifications === 'granted' ? 'granted' : 'denied';
      } catch {
        return 'unsupported';
      }
    },
  };
}

/* ─────────────────────────── web / preview bridge ─────────────────────────── */

function readWebReminders(): Reminder[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .map((r) => ({
        id: String(r.id ?? ''),
        title: String(r.title ?? 'Reminder'),
        body: String(r.body ?? ''),
        triggerAt: Number(r.triggerAt ?? 0),
      }))
      .filter((r) => r.id && Number.isFinite(r.triggerAt))
      .sort((a, b) => a.triggerAt - b.triggerAt);
  } catch {
    return [];
  }
}

function writeWebReminders(list: Reminder[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* storage full or unavailable */
  }
}

export function createWebDeviceBridge(): DeviceBridge {
  return {
    kind: 'web',
    async status() {
      return {
        battery: -1,
        charging: false,
        online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
        network: typeof navigator === 'undefined' ? 'unknown' : navigator.onLine === false ? 'none' : 'unknown',
        sdk: 0,
        model: 'Browser preview',
      };
    },
    async setVolume() {
      throw unsupportedNativeOnly('Volume control');
    },
    async setRinger() {
      throw unsupportedNativeOnly('Ringer mode');
    },
    async mediaControl() {
      throw unsupportedNativeOnly('Media control');
    },
    async vibrate(ms) {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(ms);
          return { ms };
        }
      } catch {
        /* ignore */
      }
      throw unsupportedNativeOnly('Vibrate');
    },
    async openApp(name) {
      throw new Error(`“${name}” app kholna sirf Android app me kaam karta hai.`);
    },
    async openUrl(url) {
      try {
        if (typeof window !== 'undefined' && typeof window.open === 'function') window.open(url, '_blank', 'noopener,noreferrer');
        return { url };
      } catch {
        throw new Error('Link open nahi ho paya.');
      }
    },
    async addReminder(input) {
      const list = readWebReminders();
      const item: Reminder = {
        id: input.id?.trim() || `rem-${Date.now().toString(36)}`,
        title: input.title,
        body: input.body ?? '',
        triggerAt: Math.round(input.triggerAt),
      };
      const next = [...list.filter((r) => r.id !== item.id), item].sort((a, b) => a.triggerAt - b.triggerAt);
      writeWebReminders(next);
      return item;
    },
    async listReminders() {
      return readWebReminders();
    },
    async cancelReminder(id) {
      const list = readWebReminders();
      const next = list.filter((r) => r.id !== id);
      writeWebReminders(next);
      return next.length !== list.length;
    },
    async cancelAllReminders() {
      const list = readWebReminders();
      writeWebReminders([]);
      return list.length;
    },
    async ensureNotifications() {
      return 'unsupported';
    },
  };
}

/* ─────────────────────────── selection + test hook ─────────────────────────── */

const nativeBridge = createNativeDeviceBridge();
const webBridge = createWebDeviceBridge();
let bridgeOverride: DeviceBridge | null = null;

export function getDeviceBridge(): DeviceBridge {
  if (bridgeOverride) return bridgeOverride;
  return isNativeAndroid() ? nativeBridge : webBridge;
}

/** Inject a fake bridge in tests (pass null to restore). */
export function setDeviceBridgeForTests(bridge: DeviceBridge | null): void {
  bridgeOverride = bridge;
}
