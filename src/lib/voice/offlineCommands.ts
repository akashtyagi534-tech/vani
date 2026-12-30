/**
 * Vani Ultra 4.0 — Central Deterministic Offline-First Command Engine & 3-Class Router.
 *
 * Pipeline:
 *   Input -> Wake-prefix strip -> Normalization -> Safety guard -> Intent & Synonym Match
 *   -> Confidence & Context Follow-up -> Skill/Permission Check -> Native/Local Tool Execution
 *   -> Action Verification & History Recording -> Local Hinglish Response.
 *
 * Execution Classes:
 *   - 'local-device'    (Class 1): Torch, battery, brightness, volume, media, camera, nav, apps, settings.
 *   - 'local-knowledge' (Class 2): Time/date, memories, RAG, reminders, local plugins, math, 22 bundled skills.
 *   - 'online-ai'       (Class 3): News, live web research, complex reasoning, open-ended cloud chat.
 *
 * ZERO cloud API calls and ZERO API keys required for Class 1 & Class 2.
 */
import { runTool, type ToolContext, type ToolOutcome } from '../tools';
import { isVoiceModeChangeBlocked, VOICE_MODE_BLOCKED_REPLY } from '../relationshipMode';
import { defaultSkillRegistry } from '../skills/SkillRegistry';
import { evaluateSkillPermissions } from '../skills/SkillPermissions';
import { recordCommandExecution, type ExecutionClass } from './commandHistory';

export type OfflineIntent = {
  tool: string;
  label: string;
  args: Record<string, unknown>;
  executionClass: ExecutionClass;
  confidence: number;
  skillName?: string;
  needsConfirmation?: boolean;
};

export type CommandClassification = {
  executionClass: ExecutionClass;
  intent: OfflineIntent | null;
  requiresInternet: boolean;
  reason: string;
};

const APP_ALIASES: { pattern: RegExp; app: string }[] = [
  { pattern: /\b(whatsapp|whats app|watsapp)\b|व्हाट्सएप|व्हाट्सऐप/i, app: 'whatsapp' },
  { pattern: /\b(telegram|tg)\b|टेलीग्राम/i, app: 'telegram' },
  { pattern: /\b(youtube music|yt music)\b/i, app: 'youtube music' },
  { pattern: /\b(youtube|yt)\b|यूट्यूब/i, app: 'youtube' },
  { pattern: /\b(chrome)\b|क्रोम/i, app: 'chrome' },
  { pattern: /\b(browser|internet browser)\b|ब्राउज़र/i, app: 'browser' },
  { pattern: /\b(gallery|photos|photo gallery|tasveer)\b|गैलरी|फोटो/i, app: 'gallery' },
  { pattern: /\b(maps|google maps|naksha)\b|मैप्स/i, app: 'maps' },
  { pattern: /\b(spotify|gaana app|music app)\b|स्पॉटिफ़ाई|म्यूजिक/i, app: 'spotify' },
  { pattern: /\b(gmail|email|mail)\b|जीमेल|ईमेल/i, app: 'gmail' },
  { pattern: /\b(instagram|insta)\b|इंस्टाग्राम/i, app: 'instagram' },
  { pattern: /\b(termux)\b/i, app: 'termux' },
  { pattern: /\b(calculator|calc)\b|कैलकुलेटर/i, app: 'calculator' },
  { pattern: /\b(calendar)\b|कैलेंडर/i, app: 'calendar' },
  { pattern: /\b(contacts|contact list)\b|कॉन्टैक्ट्स/i, app: 'contacts' },
  { pattern: /\b(downloads?|download folder)\b|डाउनलोड/i, app: 'downloads' },
  { pattern: /\b(files?|file manager)\b|फ़ाइलें|फाइल/i, app: 'files' },
  { pattern: /\b(clock|alarm app)\b|घड़ी/i, app: 'clock' },
  { pattern: /\b(play\s*store)\b|प्ले स्टोर/i, app: 'play store' },
  { pattern: /\b(dialer|phone app)\b|डायलर/i, app: 'phone' },
  { pattern: /\b(messages?|sms app)\b|मैसेज/i, app: 'messages' },
  { pattern: /\b(settings?|setting)\b|सेटिंग्स/i, app: 'settings' },
  { pattern: /\b(imo)\b/i, app: 'imo' },
];

const ONLINE_RESEARCH_RE = /\b(latest news|today'?s news|aaj ki khabar|taza khabar|search online|google karo|web search|research karo|weather|mausam|cricket score|stock price|live score|who won|breaking news)\b|ताज़ा खबर|मौसम|न्यूज़/i;

let lastIntent: OfflineIntent | null = null;

export function resetOfflineContextForTests(): void {
  lastIntent = null;
}

export function stripWakePrefix(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/^(?:(?:hey|ok|okay|hi|hello|suno|sun)\s+)?(?:vani|वाणी|baby|babu|jaanu|jaan|shona|sona)[,.:!\s-]*/i, '')
    .trim();
}

/** Tiny safe arithmetic evaluator (numbers + + - * / % parentheses; ZERO eval). */
export function evaluateSafeArithmetic(raw: string): number | null {
  const cleaned = raw
    .replace(/\b(kitna hota hai|kitna hai|calculate|calc|what is|equals|batao|karo)\b|कितना होता है|कितना है/gi, '')
    .replace(/[x×]/gi, '*')
    .replace(/÷/g, '/')
    .replace(/\bplus\b/gi, '+')
    .replace(/\bminus\b/gi, '-')
    .replace(/\b(times|into|guna)\b/gi, '*')
    .replace(/\b(divided by|divide|bhag)\b/gi, '/')
    .replace(/\?/g, '')
    .trim();
  if (!cleaned || !/^[0-9+\-*/().%\s]+$/.test(cleaned) || !/[+\-*/%]/.test(cleaned)) {
    return null;
  }
  const tokens = cleaned.match(/\d+(?:\.\d+)?|[+\-*/()%]/g);
  if (!tokens || tokens.length < 3) return null;
  let pos = 0;

  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/' || tokens[pos] === '%')) {
      const op = tokens[pos++];
      const rhs = parseFactor();
      if ((op === '/' || op === '%') && rhs === 0) return Number.NaN;
      val = op === '*' ? val * rhs : op === '/' ? val / rhs : val % rhs;
    }
    return val;
  };
  const parseFactor = (): number => {
    if (tokens[pos] === '(') {
      pos++;
      const v = parseExpr();
      if (tokens[pos] === ')') pos++;
      return v;
    }
    if (tokens[pos] === '-') {
      pos++;
      return -parseFactor();
    }
    if (tokens[pos] === '+') {
      pos++;
      return parseFactor();
    }
    const n = Number(tokens[pos++]);
    return Number.isFinite(n) ? n : Number.NaN;
  };

  try {
    const out = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(out)) return null;
    return Math.round(out * 10000) / 10000;
  } catch {
    return null;
  }
}

export function matchOfflineIntent(raw: string): OfflineIntent | null {
  const stripped = stripWakePrefix(raw);
  const text = stripped || (raw || '').trim();
  if (!text) return null;
  const low = text.toLowerCase();

  // Context-aware follow-ups ("thoda aur", "aur badhao", "aur kam karo", "ise band karo")
  if (lastIntent && /^(?:thoda\s+)?aur(?:\s+(badhao|tez|zyada|up|kam|dheema|down))?$|^(?:ise|isko|usko)\s+(?:band|off|stop)\s*(?:karo|kar)?$/i.test(low)) {
    const offFollow = /(band|off|stop)/i.test(low);
    const downFollow = /(kam|dheema|down)/i.test(low);
    if (lastIntent.tool === 'set_flashlight' && offFollow) {
      return { tool: 'set_flashlight', label: 'flashlight off', args: { enabled: false }, executionClass: 'local-device', confidence: 0.88 };
    }
    if (lastIntent.tool === 'set_volume') {
      return {
        tool: 'set_volume',
        label: downFollow ? 'volume down' : 'volume up',
        args: { action: offFollow ? 'mute' : downFollow ? 'down' : 'up' },
        executionClass: 'local-device',
        confidence: 0.88,
      };
    }
    if (lastIntent.tool === 'set_brightness') {
      return {
        tool: 'set_brightness',
        label: downFollow ? 'brightness down' : 'brightness up',
        args: { action: offFollow ? 'min' : downFollow ? 'down' : 'up' },
        executionClass: 'local-device',
        confidence: 0.88,
      };
    }
    if (lastIntent.tool === 'scroll_screen') {
      return { ...lastIntent, confidence: 0.86 };
    }
  }

  // Stop / cancel running automation
  if (/^(?:ruko|stop automation|cancel automation|automation band karo|stop scrolling)$|\b(stop automation|cancel karo)\b/i.test(text)) {
    return { tool: 'stop_automation', label: 'stop automation', args: {}, executionClass: 'local-device', confidence: 0.96 };
  }

  // Time / Date
  if (/\b(time|samay|waqt|kitne baje|baje hai|date|aaj ki tarikh|tarikh|today'?s date)\b|समय|बजे|तारीख/i.test(text)) {
    return { tool: 'get_time', label: 'time', args: {}, executionClass: 'local-knowledge', confidence: 0.96 };
  }

  // Battery / Charging / Temperature / Health / Storage / Device Status
  if (/\b(battery|charging|charge|device status|phone status|kitni battery|battery temp|battery health|storage|space bacha|khali space)\b|बैटरी|चार्जिंग|स्टोरेज/i.test(text)) {
    return { tool: 'device_status', label: 'device status', args: {}, executionClass: 'local-device', confidence: 0.95 };
  }

  // Torch / Flashlight ("light jala do", "torch chalu kar", "flashlight on/off")
  if (/\b(torch|flashlight|flash light|batti|light)\b|टॉर्च|फ्लैशलाइट|लाइट/i.test(text)) {
    const off = /\b(off|band|close|stop|bujha|bujhao)\b|बंद|बुझा/i.test(text);
    const on = /\b(on|chalu|jala|jalao|open|start|karo|kar)\b|जला|चालू|ऑन/i.test(text);
    if (off || on || /\b(torch|flashlight|flash light)\b|टॉर्च|फ्लैशलाइट/i.test(text)) {
      return {
        tool: 'set_flashlight',
        label: off ? 'flashlight off' : 'flashlight on',
        args: { enabled: !off },
        executionClass: 'local-device',
        confidence: 0.97,
      };
    }
  }

  // Brightness (real set_brightness with WRITE_SETTINGS check + settings fallback)
  if (/\b(brightness|roshni|screen light)\b|चमक|ब्राइटनेस/i.test(text)) {
    if (/\b(settings?|panel|open|kholo)\b|सेटिंग/i.test(text)) {
      return { tool: 'open_device_setting', label: 'display settings', args: { target: 'brightness' }, executionClass: 'local-device', confidence: 0.96 };
    }
    const num = low.match(/(\d{1,3})/);
    if (num) {
      return {
        tool: 'set_brightness',
        label: 'brightness',
        args: { level: Math.max(5, Math.min(100, Number(num[1]))) },
        executionClass: 'local-device',
        confidence: 0.95,
      };
    }
    if (/\b(up|badhao|badha|zyada|high|tej|max|full|increase)\b|बढ़ा|ज़्यादा/i.test(text)) {
      return { tool: 'set_brightness', label: 'brightness up', args: { action: 'up' }, executionClass: 'local-device', confidence: 0.94 };
    }
    if (/\b(down|kam|low|dheema|dim|decrease|ghatao)\b|कम|धीमा/i.test(text)) {
      return { tool: 'set_brightness', label: 'brightness down', args: { action: 'down' }, executionClass: 'local-device', confidence: 0.94 };
    }
    return { tool: 'open_device_setting', label: 'display settings', args: { target: 'brightness' }, executionClass: 'local-device', confidence: 0.85 };
  }

  // Volume (music / alarm / ring / notification)
  if (/\b(volume|awaz|awaaz|sound level)\b|आवाज़|वॉल्यूम/i.test(text)) {
    const stream = /\balarm\b|अलार्म/i.test(text)
      ? 'alarm'
      : /\b(ring|ringer|call)\b|रिंग/i.test(text)
        ? 'ring'
        : /\bnotification\b/i.test(text)
          ? 'notification'
          : undefined;
    const streamArgs = stream ? { stream } : {};
    const num = low.match(/(\d{1,3})/);
    if (num) {
      const level = Math.max(0, Math.min(100, Number(num[1])));
      return { tool: 'set_volume', label: 'volume', args: { level, ...streamArgs }, executionClass: 'local-device', confidence: 0.96 };
    }
    if (/\b(mute|zero|band)\b|म्यूट/i.test(text)) {
      return { tool: 'set_volume', label: 'volume mute', args: { action: 'mute', ...streamArgs }, executionClass: 'local-device', confidence: 0.95 };
    }
    if (/\b(max|full)\b|फुल/i.test(text)) {
      return { tool: 'set_volume', label: 'volume max', args: { action: 'max', ...streamArgs }, executionClass: 'local-device', confidence: 0.95 };
    }
    if (/\b(up|badhao|badha|zyada|high|tej|increase)\b|बढ़ा|तेज़/i.test(text)) {
      return { tool: 'set_volume', label: 'volume up', args: { action: 'up', ...streamArgs }, executionClass: 'local-device', confidence: 0.95 };
    }
    if (/\b(down|kam|low|dheema|decrease|ghatao)\b|कम|धीमा/i.test(text)) {
      return { tool: 'set_volume', label: 'volume down', args: { action: 'down', ...streamArgs }, executionClass: 'local-device', confidence: 0.95 };
    }
  }

  // Ringer modes
  if (/\b(silent|mute phone|phone mute|chup kar|quiet mode)\b|साइलेंट/i.test(text)) {
    return { tool: 'set_ringer', label: 'ringer silent', args: { mode: 'silent' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(vibrate|vibration)\b|वाइब्रेट/i.test(text)) {
    return { tool: 'set_ringer', label: 'ringer vibrate', args: { mode: 'vibrate' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(unmute|ring normal|normal mode|sound on)\b/i.test(low)) {
    return { tool: 'set_ringer', label: 'ringer normal', args: { mode: 'normal' }, executionClass: 'local-device', confidence: 0.94 };
  }

  // Media / Music controls ("agla gaana", "gaana badlo", "next song", "music pause karo", "now playing")
  if (/\b(now playing|which song|kaunsa gaana|konsa gana|what song|current track)\b|कौन सा गाना/i.test(text)) {
    return { tool: 'now_playing', label: 'now playing', args: {}, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(next song|agla gaana|agla gana|gaana badlo|gana badlo|skip song|next track|aage badhao song)\b|अगला गाना|गाना बदलो/i.test(text)) {
    return { tool: 'media_control', label: 'media next', args: { action: 'next' }, executionClass: 'local-device', confidence: 0.97 };
  }
  if (/\b(previous song|prev song|pichhla gaana|pichla gana|pichla song|previous track|last song)\b|पिछला गाना/i.test(text)) {
    return { tool: 'media_control', label: 'media previous', args: { action: 'previous' }, executionClass: 'local-device', confidence: 0.97 };
  }
  if (/\b(seek forward|gaana aage|fast forward)\b/i.test(low)) {
    return { tool: 'media_control', label: 'seek forward', args: { action: 'seek_forward' }, executionClass: 'local-device', confidence: 0.92 };
  }
  if (/\b(seek backward|rewind|gaana peeche)\b/i.test(low)) {
    return { tool: 'media_control', label: 'seek backward', args: { action: 'seek_backward' }, executionClass: 'local-device', confidence: 0.92 };
  }
  if (/\b(music|song|gaana|gana|media)\b|गाना|संगीत/i.test(text)) {
    if (/\b(pause|rok|roko|band)\b|रोको|पॉज़/i.test(text)) {
      return { tool: 'media_control', label: 'media pause', args: { action: 'pause' }, executionClass: 'local-device', confidence: 0.95 };
    }
    if (/\b(stop)\b/i.test(low)) {
      return { tool: 'media_control', label: 'media stop', args: { action: 'stop' }, executionClass: 'local-device', confidence: 0.95 };
    }
    if (/\b(resume|play|chalao|chalu|bajao|shuru)\b|चलाओ|बजाओ/i.test(text)) {
      return { tool: 'media_control', label: 'media play', args: { action: 'play' }, executionClass: 'local-device', confidence: 0.93 };
    }
  }

  // Android Navigation & Accessibility
  if (/\b(go back|back jao|phone peeche karo|peeche jao|piche jao|wapas jao|back button)\b|पीछे जाओ|बैक/i.test(text)) {
    return { tool: 'press_back', label: 'back', args: {}, executionClass: 'local-device', confidence: 0.96 };
  }
  if (/\b(go home|home par jao|home screen|home button)\b|होम स्क्रीन|होम पर जाओ/i.test(text)) {
    return { tool: 'press_home', label: 'home', args: {}, executionClass: 'local-device', confidence: 0.96 };
  }
  if (/\b(recent apps|recents|pichhle apps|running apps)\b|रीसेंट ऐप्स/i.test(text)) {
    return { tool: 'open_recents', label: 'recents', args: {}, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(quick settings|control center|tiles panel)\b/i.test(low)) {
    return { tool: 'open_quick_settings', label: 'quick settings', args: {}, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(notification panel|notification shade|notifications kholo|shade kholo)\b|नोटिफिकेशन पैनल/i.test(text)) {
    return { tool: 'open_notifications_shade', label: 'notification shade', args: {}, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(read notifications|mere notifications|unread notifications|notifications padho)\b/i.test(low)) {
    return { tool: 'read_notifications', label: 'notifications', args: { limit: 10 }, executionClass: 'local-device', confidence: 0.93 };
  }
  if (/\b(take screenshot|screenshot lo|capture screen|screen shot)\b|स्क्रीनशॉट/i.test(text)) {
    return { tool: 'take_screenshot', label: 'screenshot', args: {}, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(read screen|screen padho|screen par kya hai)\b|स्क्रीन पढ़ो/i.test(text)) {
    return { tool: 'read_screen', label: 'read screen', args: {}, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(screen actions|visible buttons|clickable items)\b/i.test(low)) {
    return { tool: 'list_screen_actions', label: 'screen actions', args: {}, executionClass: 'local-device', confidence: 0.91 };
  }
  if (/\b(scroll|neeche karo|upar karo|baayein|daayein|swipe)\b|स्क्रॉल/i.test(text)) {
    const dir = /\b(up|upar|above)\b|ऊपर/i.test(text)
      ? 'up'
      : /\b(left|baayein|bayen)\b/i.test(text)
        ? 'left'
        : /\b(right|daayein|dayen)\b/i.test(text)
          ? 'right'
          : 'down';
    return { tool: 'scroll_screen', label: `scroll ${dir}`, args: { direction: dir }, executionClass: 'local-device', confidence: 0.95 };
  }
  const tapMatch = text.match(/^(?:tap|click)\s+(?:on\s+)?(.+)/i);
  if (tapMatch?.[1]?.trim()) {
    return { tool: 'tap_screen_text', label: 'tap screen', args: { text: tapMatch[1].trim() }, executionClass: 'local-device', confidence: 0.89 };
  }

  // Find my phone
  if (/\b(find my phone|phone dhundo|ring my phone)\b|फोन ढूंढो/i.test(text)) {
    const stop = /\b(stop|band)\b|बंद/i.test(text);
    return { tool: 'find_my_phone', label: 'find phone', args: { stop }, executionClass: 'local-device', confidence: 0.96 };
  }

  // Camera (explicit launch only — NEVER hidden capture)
  if (/\b(camera|selfie|video record|photo khicho|record video)\b|कैमरा|सेल्फी/i.test(text)) {
    const isFront = /\b(front|selfie)\b|सेल्फी/i.test(text);
    const isVideo = /\b(video|record)\b|वीडियो/i.test(text);
    return {
      tool: 'open_camera',
      label: isFront ? 'front camera' : isVideo ? 'video camera' : 'camera',
      args: { facing: isFront ? 'front' : 'back', mode: isVideo ? 'video' : 'photo' },
      executionClass: 'local-device',
      confidence: 0.96,
    };
  }

  // System settings panels
  if (/\b(wifi|wi-fi)\b|वाईफाई/i.test(text) && /\b(setting|open|kholo|panel|on|off|chalu|band)\b|खोलो|सेटिंग/i.test(text)) {
    const target = /\bpanel\b/i.test(low) ? 'wifi_panel' : 'wifi';
    return { tool: 'open_device_setting', label: 'wifi settings', args: { target }, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(bluetooth|bt)\b|ब्लूटूथ/i.test(text) && /\b(setting|open|kholo|panel|on|off|chalu|band)\b|खोलो|सेटिंग/i.test(text)) {
    return { tool: 'open_device_setting', label: 'bluetooth settings', args: { target: 'bluetooth' }, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(nfc)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'nfc settings', args: { target: 'nfc' }, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(location|gps)\b/i.test(low) && /\b(setting|open|kholo|on|off)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'location settings', args: { target: 'location' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(privacy)\b/i.test(low) && /\b(setting|open|kholo|dashboard)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'privacy settings', args: { target: 'privacy' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(app permissions|permissions setting|permission settings)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'app permissions', args: { target: 'app_permissions' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(battery settings|battery saver settings)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'battery settings', args: { target: 'battery' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(sound settings)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'sound settings', args: { target: 'sound' }, executionClass: 'local-device', confidence: 0.94 };
  }
  if (/\b(accessibility)\b/i.test(low) && /\b(setting|open|kholo)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'accessibility settings', args: { target: 'accessibility' }, executionClass: 'local-device', confidence: 0.95 };
  }
  if (/\b(dnd|do not disturb)\b/i.test(low)) {
    return { tool: 'open_device_setting', label: 'dnd settings', args: { target: 'dnd' }, executionClass: 'local-device', confidence: 0.93 };
  }

  // Alarm ("alarm lagao 7:30" / "set alarm for 6 15")
  if (/\balarm\b|अलार्म/i.test(text) && !/\b(volume|find my phone)\b/i.test(text)) {
    const m = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (m) {
      let hour = Number(m[1]);
      const minute = m[2] ? Number(m[2]) : 0;
      const mer = (m[3] || '').toLowerCase();
      if (mer === 'pm' && hour < 12) hour += 12;
      if (mer === 'am' && hour === 12) hour = 0;
      return {
        tool: 'set_alarm',
        label: 'alarm',
        args: { hour: Math.max(0, Math.min(23, hour)), minute: Math.max(0, Math.min(59, minute)), message: 'Vani Alarm' },
        executionClass: 'local-device',
        confidence: 0.94,
      };
    }
  }

  // Timer ("5 minute ka timer" / "timer for 90 seconds")
  const timerMatch = text.match(/(\d+)\s*(sec|secs|second|seconds|min|mins|minute|minutes|hr|hour|hours)\s*(?:ka\s+)?timer|timer\s+(?:for\s+)?(\d+)\s*(sec|secs|second|seconds|min|mins|minute|minutes|hr|hour|hours)/i);
  if (timerMatch) {
    const qty = Number(timerMatch[1] || timerMatch[3]);
    const unit = (timerMatch[2] || timerMatch[4] || 'min').toLowerCase();
    const mult = unit.startsWith('sec') ? 1 : unit.startsWith('h') ? 3600 : 60;
    return {
      tool: 'set_timer',
      label: 'timer',
      args: { seconds: Math.max(1, Math.min(86400, qty * mult)), message: 'Vani Timer' },
      executionClass: 'local-device',
      confidence: 0.95,
    };
  }

  // Copy text to clipboard
  const copyMatch = text.match(/^(?:copy|copy karo)\s+(.+)/i);
  if (copyMatch?.[1]?.trim()) {
    return { tool: 'copy_clipboard', label: 'copy text', args: { text: copyMatch[1].trim() }, executionClass: 'local-device', confidence: 0.92 };
  }

  // Sensitive communication drafts (ALWAYS open composer for user confirmation — never silent send!)
  const dialMatch = text.match(/^(?:call|dial)\s+(\+?[\d\s-]{6,16})$/i);
  if (dialMatch?.[1]) {
    return {
      tool: 'dial_phone',
      label: 'dial (confirm)',
      args: { number: dialMatch[1].trim() },
      executionClass: 'local-device',
      confidence: 0.94,
      needsConfirmation: true,
    };
  }

  // Open installed app by Hindi/English alias
  if (/\b(open|kholo|khol|launch|chala|chalao|start)\b|खोलो|खोल|चलाओ/i.test(text)) {
    for (const a of APP_ALIASES) {
      if (a.pattern.test(text)) {
        return { tool: 'open_app', label: `open ${a.app}`, args: { name: a.app }, executionClass: 'local-device', confidence: 0.96 };
      }
    }
    const genericApp = text.match(/^(?:open|launch)\s+([a-z0-9 ._'-]{2,28})$/i)
      ?? text.match(/^([a-z0-9 ._'-]{2,28})\s+(?:kholo|khol|open karo)$/i);
    if (genericApp?.[1]?.trim()) {
      const appName = genericApp[1].trim().toLowerCase();
      if (!/\b(setting|settings|camera|torch|wifi|bluetooth)\b/i.test(appName)) {
        return { tool: 'open_app', label: `open ${appName}`, args: { name: appName }, executionClass: 'local-device', confidence: 0.80 };
      }
    }
  }

  // Class 2: Local RAG knowledge search & note save
  const noteMatch = text.match(/(?:search notes?|notes? me dhundo|rag search)\s+(.+)/i);
  if (noteMatch?.[1]?.trim()) {
    return { tool: 'rag_search', label: 'search notes', args: { query: noteMatch[1].trim() }, executionClass: 'local-knowledge', confidence: 0.95 };
  }
  const addNoteMatch = text.match(/^(?:note save karo|save note|note likho)[:\s-]+(.+)/i);
  if (addNoteMatch?.[1]?.trim()) {
    const content = addNoteMatch[1].trim();
    return { tool: 'rag_add_note', label: 'save note', args: { title: content.slice(0, 48), text: content }, executionClass: 'local-knowledge', confidence: 0.91 };
  }

  // Class 2: Built-in quick reminder (English + Hinglish)
  const remMin = text.match(/remind(?:er)?(?:\s+me)?\s+(?:in\s+)?(\d+)\s*(?:min|mins|minutes?)\s+(?:to\s+)?(.+)/i)
    ?? text.match(/(\d+)\s*(?:min|mins|minute|minutes?)\s+(?:baad|me)\s+(?:yaad dilao|remind karo)\s+(.+)/i);
  if (remMin?.[1] && remMin?.[2]) {
    return {
      tool: 'reminder_add',
      label: 'reminder',
      args: { in_minutes: Number(remMin[1]), title: remMin[2].trim() },
      executionClass: 'local-knowledge',
      confidence: 0.95,
    };
  }
  if (/\b(list reminders|my reminders|reminders dikhao|reminders batao)\b/i.test(low)) {
    return { tool: 'reminder_list', label: 'reminders', args: {}, executionClass: 'local-knowledge', confidence: 0.95 };
  }

  // Class 2: Safe memory save & recall
  const memSave = text.match(/^(?:yaad rakhna|yaad rakho|remember(?:\s+that)?)\s+(.+)/i);
  if (memSave?.[1]?.trim()) {
    return { tool: 'save_memory', label: 'save memory', args: { text: memSave[1].trim(), tag: 'note' }, executionClass: 'local-knowledge', confidence: 0.92 };
  }
  if (/\b(my memories|kya yaad hai|meri yaadein|list memories)\b/i.test(low)) {
    return { tool: 'recall_memories', label: 'memories', args: {}, executionClass: 'local-knowledge', confidence: 0.92 };
  }

  // Class 2: Safe local plugins (dice, coin, password, joke, arithmetic)
  if (/\b(roll a dice|roll dice|dice roll|pasa fenko)\b/i.test(low)) {
    return { tool: 'roll_dice', label: 'dice', args: { sides: 6, count: 1 }, executionClass: 'local-knowledge', confidence: 0.94 };
  }
  if (/\b(flip a coin|coin toss|sikka uchhalo|heads or tails)\b/i.test(low)) {
    return { tool: 'flip_coin', label: 'coin', args: {}, executionClass: 'local-knowledge', confidence: 0.94 };
  }
  if (/\b(generate password|strong password|password banao)\b/i.test(low)) {
    return { tool: 'generate_password', label: 'password', args: { length: 16 }, executionClass: 'local-knowledge', confidence: 0.93 };
  }
  if (/\b(tell me a joke|ek joke sunao|chutkula|joke sunao)\b/i.test(low)) {
    return { tool: 'get_dad_joke', label: 'joke', args: {}, executionClass: 'local-knowledge', confidence: 0.92 };
  }
  if (/\b(list skills|meri skills|skills dikhao|kaunsi skills)\b/i.test(low)) {
    return { tool: 'list_skills', label: 'skills', args: {}, executionClass: 'local-knowledge', confidence: 0.95 };
  }

  const mathVal = evaluateSafeArithmetic(text);
  if (mathVal !== null) {
    return { tool: 'local_calc', label: 'calculator', args: { expression: text, value: mathVal }, executionClass: 'local-knowledge', confidence: 0.93 };
  }

  return null;
}

/** Match an installed offline Skill playbook ONLY when no direct device command matched. */
export function matchOfflineSkill(raw: string, ctx?: Pick<ToolContext, 'installedSkills'>): OfflineIntent | null {
  const clean = stripWakePrefix(raw) || (raw || '').trim();
  if (!clean) return null;
  // Don't hijack explicit online/research questions into skills.
  if (ONLINE_RESEARCH_RE.test(clean)) return null;
  const skill = defaultSkillRegistry.matchIntent(clean, ctx?.installedSkills);
  if (!skill) return null;
  const perm = evaluateSkillPermissions(skill);
  return {
    tool: 'use_skill',
    label: skill.name,
    args: { name: skill.name },
    executionClass: 'local-knowledge',
    confidence: 0.84,
    skillName: skill.name,
    needsConfirmation: perm.requiresConfirmation,
  };
}

/** 3-Class Router: decide whether a query belongs to local-device, local-knowledge or online-ai. */
export function classifyCommand(raw: string, ctx?: Pick<ToolContext, 'installedSkills'>): CommandClassification {
  const intent = matchOfflineIntent(raw);
  if (intent) {
    return {
      executionClass: intent.executionClass,
      intent,
      requiresInternet: false,
      reason: intent.executionClass === 'local-device'
        ? 'Deterministic Android local device command'
        : 'Local offline knowledge / utility command',
    };
  }
  if (ONLINE_RESEARCH_RE.test(raw)) {
    return {
      executionClass: 'online-ai',
      intent: null,
      requiresInternet: true,
      reason: 'Live web / news / weather requires internet',
    };
  }
  const skillIntent = matchOfflineSkill(raw, ctx);
  if (skillIntent) {
    return {
      executionClass: 'local-knowledge',
      intent: skillIntent,
      requiresInternet: false,
      reason: `Matched local offline skill "${skillIntent.skillName}"`,
    };
  }
  return {
    executionClass: 'online-ai',
    intent: null,
    requiresInternet: true,
    reason: 'Open-ended reasoning requires cloud AI provider',
  };
}

export async function runOfflineCommand(
  text: string,
  ctx: ToolContext,
  opts?: { allowSkillFallback?: boolean },
): Promise<{
  handled: boolean;
  executionClass?: ExecutionClass;
  intent?: OfflineIntent;
  outcome?: ToolOutcome;
}> {
  if (isVoiceModeChangeBlocked(text)) {
    const intent: OfflineIntent = {
      tool: 'secret_mode_guard',
      label: 'secret settings',
      args: {},
      executionClass: 'local-device',
      confidence: 1,
    };
    const outcome: ToolOutcome = { ok: false, summary: VOICE_MODE_BLOCKED_REPLY };
    recordCommandExecution({
      input: text,
      executionClass: intent.executionClass,
      tool: intent.tool,
      label: intent.label,
      ok: false,
      confidence: intent.confidence,
      summary: outcome.summary,
      offline: typeof navigator !== 'undefined' ? navigator.onLine === false : true,
    });
    return { handled: true, executionClass: intent.executionClass, intent, outcome };
  }

  let intent = matchOfflineIntent(text);
  if (!intent && opts?.allowSkillFallback) {
    intent = matchOfflineSkill(text, ctx);
  }
  if (!intent) return { handled: false };

  const isOffline = typeof navigator !== 'undefined' ? navigator.onLine === false : true;
  let outcome: ToolOutcome;

  if (intent.tool === 'local_calc') {
    const val = intent.args.value;
    outcome = { ok: true, summary: `Iska jawab ${val} hai.`, data: { value: val } };
  } else if (intent.tool === 'recall_memories') {
    const list = ctx.memories ?? [];
    outcome = list.length
      ? { ok: true, summary: `Mujhe ye yaad hai (${list.length}): ${list.slice(0, 6).join(' · ')}.` }
      : { ok: true, summary: 'Abhi koi memory save nahi hai — bolo "yaad rakhna ...".' };
  } else {
    outcome = await runTool(intent.tool, intent.args, ctx);
  }

  if (outcome.ok && !outcome.blocked && intent.executionClass === 'local-device') {
    lastIntent = intent;
  }

  recordCommandExecution({
    input: text,
    executionClass: intent.executionClass,
    tool: intent.tool,
    label: intent.label,
    ok: outcome.ok && !outcome.blocked,
    confidence: intent.confidence,
    summary: outcome.summary,
    skillName: intent.skillName,
    offline: isOffline,
  });

  return { handled: true, executionClass: intent.executionClass, intent, outcome };
}
