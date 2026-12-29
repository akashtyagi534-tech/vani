/**
 * Deterministic offline Hindi/Hinglish/English intent router so Vani handles core
 * phone & assistant commands locally even with zero internet and zero cloud API keys.
 * Executes real Vani tools (`runTool`) and never fabricates results.
 */
import { runTool, type ToolContext, type ToolOutcome } from '../tools';
import { isVoiceModeChangeBlocked, VOICE_MODE_BLOCKED_REPLY } from '../relationshipMode';

export type OfflineIntent = {
  tool: string;
  label: string;
  args: Record<string, unknown>;
};

const APP_ALIASES: { pattern: RegExp; app: string }[] = [
  { pattern: /\b(whatsapp|whats app)\b/i, app: 'whatsapp' },
  { pattern: /\b(telegram)\b/i, app: 'telegram' },
  { pattern: /\b(youtube)\b/i, app: 'youtube' },
  { pattern: /\b(chrome|browser)\b/i, app: 'chrome' },
  { pattern: /\b(camera)\b/i, app: 'camera' },
  { pattern: /\b(maps|google maps)\b/i, app: 'maps' },
  { pattern: /\b(spotify|music)\b/i, app: 'spotify' },
  { pattern: /\b(gmail|email|mail)\b/i, app: 'gmail' },
  { pattern: /\b(instagram|insta)\b/i, app: 'instagram' },
  { pattern: /\b(termux)\b/i, app: 'termux' },
  { pattern: /\b(calculator|calc)\b/i, app: 'calculator' },
  { pattern: /\b(settings|setting)\b/i, app: 'settings' },
  { pattern: /\b(imo)\b/i, app: 'imo' },
];

export function matchOfflineIntent(raw: string): OfflineIntent | null {
  const text = (raw || '').trim();
  if (!text) return null;
  const low = text.toLowerCase();

  // Time / Date
  if (/\b(time|samay|waqt|kitne baje|baje hai|date|aaj ki tarikh|tarikh)\b|समय|बजे|तारीख/i.test(text)) {
    return { tool: 'get_time', label: 'time', args: {} };
  }

  // Device status / battery
  if (/\b(battery|charging|device status|phone status|kitni battery)\b|बैटरी/i.test(text)) {
    return { tool: 'device_status', label: 'device status', args: {} };
  }

  // Flashlight
  if (/\b(torch|flashlight|flash light)\b|टॉर्च|फ्लैशलाइट/i.test(text)) {
    const off = /\b(off|band|close|stop)\b|बंद/i.test(text);
    return { tool: 'set_flashlight', label: 'flashlight', args: { on: !off } };
  }

  // Volume
  if (/\b(volume|awaz|awaaz)\b|आवाज़|वॉल्यूम/i.test(text)) {
    const num = low.match(/(\d{1,3})/);
    if (num) {
      const level = Math.max(0, Math.min(100, Number(num[1])));
      return { tool: 'set_volume', label: 'volume', args: { level } };
    }
    if (/\b(up|badhao|badha|zyada|high|max|full)\b/i.test(low)) {
      return { tool: 'set_volume', label: 'volume', args: { delta: 15 } };
    }
    if (/\b(down|kam|low|dheema)\b/i.test(low)) {
      return { tool: 'set_volume', label: 'volume', args: { delta: -15 } };
    }
  }

  // Ringer modes
  if (/\b(silent|mute)\b|साइलेंट/i.test(text)) {
    return { tool: 'set_ringer', label: 'ringer', args: { mode: 'silent' } };
  }
  if (/\b(vibrate|vibration)\b/i.test(low)) {
    return { tool: 'set_ringer', label: 'ringer', args: { mode: 'vibrate' } };
  }
  if (/\b(unmute|ring normal|normal mode)\b/i.test(low)) {
    return { tool: 'set_ringer', label: 'ringer', args: { mode: 'normal' } };
  }

  // Find my phone
  if (/\b(find my phone|phone dhundo|ring my phone)\b/i.test(low)) {
    const stop = /\b(stop|band)\b/i.test(low);
    return { tool: 'find_my_phone', label: 'find phone', args: { stop } };
  }

  // System settings shortcuts (Wi-Fi, Bluetooth, Brightness, NFC, Accessibility, Battery)
  if (/\b(wifi|wi-fi)\b/i.test(low) && /\b(setting|open|kholo|panel|on|off)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'wifi settings', args: { target: 'wifi' } };
  }
  if (/\b(bluetooth)\b/i.test(low) && /\b(setting|open|kholo|on|off)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'bluetooth settings', args: { target: 'bluetooth' } };
  }
  if (/\b(brightness|display)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'display settings', args: { target: 'brightness' } };
  }
  if (/\b(nfc)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'nfc settings', args: { target: 'nfc' } };
  }
  if (/\b(accessibility)\b/i.test(low) && /\b(setting|open|kholo)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'accessibility settings', args: { target: 'accessibility' } };
  }

  // Open app
  if (/\b(open|kholo|khol|launch|chala|chalao)\b|खोलो/i.test(text)) {
    for (const a of APP_ALIASES) {
      if (a.pattern.test(text)) {
        return { tool: 'open_app', label: `open ${a.app}`, args: { app: a.app } };
      }
    }
  }

  // Local RAG knowledge search
  const noteMatch = text.match(/(?:search notes?|notes? me dhundo|rag search)\s+(.+)/i);
  if (noteMatch?.[1]?.trim()) {
    return { tool: 'rag_search', label: 'search notes', args: { query: noteMatch[1].trim() } };
  }

  // Built-in quick reminder ("remind me in 10 minutes to drink water")
  const remMin = text.match(/remind(?:er)?(?:\s+me)?\s+(?:in\s+)?(\d+)\s*(?:min|mins|minutes?)\s+(?:to\s+)?(.+)/i);
  if (remMin?.[1] && remMin?.[2]) {
    return {
      tool: 'reminder_add',
      label: 'reminder',
      args: { in_minutes: Number(remMin[1]), title: remMin[2].trim() },
    };
  }

  // List reminders
  if (/\b(list reminders|my reminders|reminders dikhao|reminders batao)\b/i.test(low)) {
    return { tool: 'reminder_list', label: 'reminders', args: {} };
  }

  return null;
}

export async function runOfflineCommand(
  text: string,
  ctx: ToolContext,
): Promise<{ handled: boolean; intent?: OfflineIntent; outcome?: ToolOutcome }> {
  if (isVoiceModeChangeBlocked(text)) {
    return {
      handled: true,
      intent: { tool: 'secret_mode_guard', label: 'secret settings', args: {} },
      outcome: { ok: false, summary: VOICE_MODE_BLOCKED_REPLY },
    };
  }
  const intent = matchOfflineIntent(text);
  if (!intent) return { handled: false };
  const outcome = await runTool(intent.tool, intent.args, ctx);
  return { handled: true, intent, outcome };
}
