import { fetchWeather } from './weather';
import { runWebResearch } from './webSearch';
import type { ToolContext, ToolDefinition, ToolOutcome } from './types';
import { activeSkillEntries } from '../skills/engine';
import { defaultSkillRegistry } from '../skills/SkillRegistry';
import { evaluateSkillPermissions } from '../skills/SkillPermissions';
import { activePluginTools, findPluginTool, runPluginTool } from '../plugins';
import { appendPluginLog } from '../plugins/PluginLoader';
import type { InstalledPluginState } from '../plugins/types';
import { formatRagCitations, loadRagStore, addDocument, saveRagStore, searchRag } from '../rag/engine';
import { BUILTIN_MACROS, executeMacro } from '../macros/engine';
import { VaniAutomation, VaniTools, isNativeAndroid } from '../native';

function objectSchema(properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> {
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

function strArg(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function numArg(args: Record<string, unknown>, key: string): number | null {
  const v = args[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function formatLocalDateTime(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

/** Local "now" block included in the system prompt so the model can compute reminder times. */
export function nowPromptBlock(nowMs: number): string {
  const d = new Date(nowMs);
  const local = formatLocalDateTime(nowMs);
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return `Current local date and time: ${local} (${d.toISOString().slice(0, 19)}${off}).`;
}

const RINGER_LABEL: Record<string, string> = {
  normal: 'normal (ring)',
  silent: 'silent',
  vibrate: 'vibrate',
};

const MEDIA_LABEL: Record<string, string> = {
  play: 'play',
  resume: 'resume',
  pause: 'pause',
  stop: 'stop',
  toggle: 'play/pause',
  next: 'next track',
  previous: 'previous track',
  seek_forward: 'seek forward',
  seek_backward: 'seek backward',
};

const MEMORY_TAGS = ['preference', 'date', 'person', 'note'];

export const TOOLS: ToolDefinition[] = [
  {
    name: 'get_time',
    agent: 'core',
    label: 'time',
    description: "Get the phone's current local date and time.",
    parameters: objectSchema({}),
    async execute(_args, ctx) {
      const ms = (ctx.now ?? Date.now)();
      const d = new Date(ms);
      const dateStr = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const timeStr = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
      return {
        ok: true,
        summary: `Aaj ${dateStr} hai aur abhi ${timeStr} hain.`,
        data: { iso: d.toISOString(), local: formatLocalDateTime(ms) },
      };
    },
  },
  {
    name: 'device_status',
    agent: 'phone',
    label: 'device',
    description:
      'Read phone status: battery level, charging, internet connectivity, media volume, ringer mode and device model.',
    parameters: objectSchema({}),
    async execute(_args, ctx) {
      const s = await ctx.device.status();
      const bits: string[] = [];
      if (s.battery >= 0) {
        const chargeTxt = s.charging
          ? ` (charging${s.pluggedSource && s.pluggedSource !== 'none' ? ` · ${s.pluggedSource.toUpperCase()}` : ''})`
          : '';
        bits.push(`Battery ${s.battery}%${chargeTxt}`);
      } else bits.push('Battery info available nahi');
      if (typeof s.temperatureC === 'number') bits.push(`Temp ${s.temperatureC}°C`);
      if (s.health && s.health !== 'unknown') bits.push(`Health ${s.health}`);
      if (typeof s.storageFreeMb === 'number' && typeof s.storageTotalMb === 'number' && s.storageTotalMb > 0) {
        bits.push(`Storage ${(s.storageFreeMb / 1024).toFixed(1)}/${(s.storageTotalMb / 1024).toFixed(1)} GB free`);
      }
      if (typeof s.brightness === 'number') bits.push(`Brightness ${s.brightness}%`);
      bits.push(s.online ? `Internet on${s.network && s.network !== 'unknown' ? ` (${s.network})` : ''}` : 'Internet offline');
      if (typeof s.volumePercent === 'number') bits.push(`Volume ${s.volumePercent}%`);
      if (s.ringer) bits.push(`Ringer ${RINGER_LABEL[s.ringer] ?? s.ringer}`);
      bits.push(s.model);
      return { ok: true, summary: bits.join(' · ') + '.', data: s };
    },
  },
  {
    name: 'set_volume',
    agent: 'phone',
    label: 'volume',
    description:
      'Change volume for music/alarm/ring/notification. Use "level" (0-100) or "action" (up, down, mute, max), optional "stream".',
    parameters: objectSchema(
      {
        level: { type: 'integer', minimum: 0, maximum: 100, description: 'Target volume percentage (0-100).' },
        action: { type: 'string', enum: ['up', 'down', 'mute', 'max'], description: 'Relative volume action.' },
        stream: { type: 'string', enum: ['music', 'alarm', 'ring', 'notification'], description: 'Audio stream (default music).' },
      },
      [],
    ),
    async execute(args, ctx) {
      const action = strArg(args, 'action').toLowerCase()
        || (numArg(args, 'delta') !== null ? ((numArg(args, 'delta') as number) >= 0 ? 'up' : 'down') : '');
      const levelRaw = numArg(args, 'level');
      const streamRaw = strArg(args, 'stream').toLowerCase();
      const stream = (['music', 'alarm', 'ring', 'notification'].includes(streamRaw) ? streamRaw : undefined) as
        | 'music' | 'alarm' | 'ring' | 'notification' | undefined;
      if (!action && levelRaw === null) {
        return { ok: false, summary: 'Volume ke liye level (0-100) ya action (up/down/mute/max) batao.' };
      }
      if (action && !['up', 'down', 'mute', 'max'].includes(action)) {
        return { ok: false, summary: `“${action}” volume action nahi hai — up, down, mute ya max use karo.` };
      }
      const level = levelRaw === null ? undefined : Math.max(0, Math.min(100, Math.round(levelRaw)));
      const res = await ctx.device.setVolume({
        ...(level !== undefined ? { level } : {}),
        ...(action ? { action } : {}),
        ...(stream ? { stream } : {}),
      });
      const label = stream ? `${stream.charAt(0).toUpperCase()}${stream.slice(1)} volume` : 'Media volume';
      return { ok: true, summary: `${label} ab ${res.percent}% hai.`, data: res };
    },
  },
  {
    name: 'set_ringer',
    agent: 'phone',
    label: 'ringer',
    description: 'Switch the phone ringer mode between normal, silent and vibrate.',
    parameters: objectSchema(
      { mode: { type: 'string', enum: ['normal', 'silent', 'vibrate'], description: 'Desired ringer mode.' } },
      ['mode'],
    ),
    async execute(args, ctx) {
      const mode = strArg(args, 'mode').toLowerCase();
      if (!['normal', 'silent', 'vibrate'].includes(mode)) {
        return { ok: false, summary: 'Ringer mode normal, silent ya vibrate me se ek hona chahiye.' };
      }
      const res = await ctx.device.setRinger(mode);
      return { ok: true, summary: `Ringer ab ${RINGER_LABEL[res.ringer] ?? res.ringer} mode me hai.`, data: res };
    },
  },
  {
    name: 'media_control',
    agent: 'music',
    label: 'media',
    description: 'Control whatever music or media is playing: play, resume, pause, stop, toggle, next, previous, seek_forward or seek_backward.',
    parameters: objectSchema(
      { action: { type: 'string', enum: ['play', 'resume', 'pause', 'stop', 'toggle', 'next', 'previous', 'seek_forward', 'seek_backward'], description: 'Playback action.' } },
      ['action'],
    ),
    async execute(args, ctx) {
      const action = strArg(args, 'action').toLowerCase();
      if (!['play', 'resume', 'pause', 'stop', 'toggle', 'next', 'previous', 'seek_forward', 'seek_backward'].includes(action)) {
        return { ok: false, summary: 'Media action play, resume, pause, stop, toggle, next, previous, seek_forward ya seek_backward hona chahiye.' };
      }
      const res = await ctx.device.mediaControl(action);
      return {
        ok: true,
        summary: `Media command bhej diya: ${MEDIA_LABEL[res.action] ?? res.action}.`,
        data: res,
      };
    },
  },
  {
    name: 'vibrate',
    agent: 'phone',
    label: 'vibrate',
    description: 'Vibrate the phone briefly (10-2000 ms).',
    parameters: objectSchema({ ms: { type: 'integer', minimum: 10, maximum: 2000, description: 'Pulse length in milliseconds.' } }, []),
    async execute(args, ctx) {
      const raw = numArg(args, 'ms');
      const ms = Math.max(10, Math.min(2000, Math.round(raw ?? 150)));
      const res = await ctx.device.vibrate(ms);
      return { ok: true, summary: `Phone ko ${res.ms} ms vibrate kiya.`, data: res };
    },
  },
  {
    name: 'open_app',
    agent: 'phone',
    label: 'app',
    description:
      'Open an installed app by name. Known names: youtube, whatsapp, telegram, imo, maps, settings, spotify, gmail, chrome, phone, messages, clock, calendar, playstore, instagram, camera.',
    parameters: objectSchema({ name: { type: 'string', description: 'App name or alias, e.g. youtube.' } }, ['name']),
    async execute(args, ctx) {
      const name = (strArg(args, 'name') || strArg(args, 'app')).toLowerCase();
      if (!name) return { ok: false, summary: 'App ka naam batao (jaise youtube, whatsapp, settings).' };
      const res = await ctx.device.openApp(name);
      return { ok: true, summary: `“${res.opened}” app khol diya.`, data: res };
    },
  },
  {
    name: 'open_url',
    agent: 'phone',
    label: 'link',
    description: 'Open an http(s) link in the phone browser.',
    parameters: objectSchema({ url: { type: 'string', description: 'Full http(s) URL to open.' } }, ['url']),
    async execute(args, ctx) {
      let url = strArg(args, 'url');
      if (!url) return { ok: false, summary: 'Link ka URL do.' };
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return { ok: false, summary: `“${url}” sahi URL nahi hai.` };
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, summary: 'Sirf http ya https link khol sakti hoon.' };
      }
      const res = await ctx.device.openUrl(parsed.toString());
      return { ok: true, summary: `Link browser me khol diya: ${res.url}`, data: res };
    },
  },
  {
    name: 'reminder_add',
    agent: 'reminder',
    label: 'reminder',
    description:
      'Set a local reminder that fires a notification at a future time. Give either "in_minutes" (relative delay) or "when_iso" (ISO 8601 datetime with timezone, e.g. 2026-12-28T18:30:00+05:30).',
    parameters: objectSchema(
      {
        title: { type: 'string', description: 'Short reminder title (max 80 chars).' },
        body: { type: 'string', description: 'Optional extra detail (max 160 chars).' },
        in_minutes: { type: 'integer', minimum: 1, maximum: 43200, description: 'Delay from now in minutes.' },
        when_iso: { type: 'string', description: 'Future ISO 8601 datetime with timezone.' },
      },
      ['title'],
    ),
    async execute(args, ctx) {
      const title = strArg(args, 'title').slice(0, 80);
      if (!title) return { ok: false, summary: 'Reminder ka title batao.' };
      const body = strArg(args, 'body').slice(0, 160);
      const now = (ctx.now ?? Date.now)();
      const inMin = numArg(args, 'in_minutes');
      const whenIso = strArg(args, 'when_iso');
      let triggerAt: number | null = null;
      if (inMin !== null) {
        if (inMin < 1 || inMin > 43_200) return { ok: false, summary: 'in_minutes 1 se 43200 (30 din) ke beech hona chahiye.' };
        triggerAt = Math.ceil((now + inMin * 60_000) / 1000) * 1000;
      } else if (whenIso) {
        const parsed = Date.parse(whenIso);
        if (!Number.isFinite(parsed)) {
          return { ok: false, summary: 'when_iso sahi ISO time nahi hai — jaise 2026-12-28T18:30:00+05:30.' };
        }
        triggerAt = parsed;
      } else {
        return { ok: false, summary: 'Reminder ka time do — in_minutes ya when_iso.' };
      }
      if (triggerAt <= now + 1500) return { ok: false, summary: 'Ye time beet chuka hai ya abhi hi hai — aage ka time do.' };
      if (triggerAt > now + 30 * 24 * 60 * 60 * 1000) {
        return { ok: false, summary: 'Reminder 30 din se zyada aage nahi rakh sakti.' };
      }
      const notifyState = await ctx.device.ensureNotifications();
      const saved = await ctx.device.addReminder({ title, body: body || undefined, triggerAt });
      let note = '';
      if (notifyState === 'denied') {
        note = ' Lekin notification permission band hai — phone ki Settings me Vani ko notifications allow karo, tabhi alert dikhega.';
      } else if (notifyState === 'unsupported' && ctx.device.kind === 'web') {
        note = ' (Browser preview me reminder save hua hai; notification sirf Android app me aata hai.)';
      }
      return {
        ok: true,
        summary: `Reminder set: “${title}” — ${formatLocalDateTime(saved.triggerAt)}.${note}`,
        data: saved,
      };
    },
  },
  {
    name: 'reminder_list',
    agent: 'reminder',
    label: 'reminders',
    description: 'List upcoming local reminders with their ids and times.',
    parameters: objectSchema({}),
    async execute(_args, ctx) {
      const list = await ctx.device.listReminders();
      if (list.length === 0) return { ok: true, summary: 'Koi reminder set nahi hai.', data: { reminders: [] } };
      const text = list
        .slice(0, 20)
        .map((r) => `${r.id}: “${r.title}” — ${formatLocalDateTime(r.triggerAt)}${r.body ? ` (${r.body})` : ''}`)
        .join('; ');
      return { ok: true, summary: `Upcoming reminders (${list.length}): ${text}`, data: { reminders: list } };
    },
  },
  {
    name: 'reminder_cancel',
    agent: 'reminder',
    label: 'reminder',
    description: 'Cancel a reminder by its id (get ids from reminder_list).',
    parameters: objectSchema({ id: { type: 'string', description: 'Reminder id to cancel.' } }, ['id']),
    async execute(args, ctx) {
      const id = strArg(args, 'id');
      if (!id) return { ok: false, summary: 'Reminder id do (reminder_list se milti hai).' };
      const cancelled = await ctx.device.cancelReminder(id);
      if (!cancelled) return { ok: false, summary: `“${id}” naam ka koi reminder nahi mila.` };
      return { ok: true, summary: `Reminder cancel kar diya (${id}).`, data: { id } };
    },
  },
  {
    name: 'weather',
    agent: 'weather',
    label: 'weather',
    description: 'Get the current weather and today\'s forecast for a city or place. Uses Open-Meteo, no API key needed.',
    parameters: objectSchema({ place: { type: 'string', description: 'City or place name, e.g. Delhi, Mumbai, London.' } }, ['place']),
    async execute(args, ctx) {
      const place = strArg(args, 'place');
      if (!place) return { ok: false, summary: 'Jagah ka naam batao (jaise Delhi, Mumbai).' };
      const report = await fetchWeather(place, { transport: ctx.transport });
      return { ok: true, summary: report.summary, data: report };
    },
  },
  {
    name: 'save_memory',
    agent: 'memory',
    label: 'memory',
    description: 'Save a durable fact about the user (preference, date, person or note) to Vani\'s memory when they ask you to remember something.',
    parameters: objectSchema(
      {
        text: { type: 'string', description: 'The fact to remember, short and clear (max 140 chars).' },
        tag: { type: 'string', enum: MEMORY_TAGS, description: 'Memory category (default note).' },
      },
      ['text'],
    ),
    async execute(args, ctx) {
      const text = strArg(args, 'text').slice(0, 140);
      if (!text) return { ok: false, summary: 'Kya yaad rakhna hai wo text do.' };
      const rawTag = strArg(args, 'tag').toLowerCase();
      const tag = MEMORY_TAGS.includes(rawTag) ? rawTag : 'note';
      ctx.saveMemory(text, tag);
      return { ok: true, summary: `Yaad rakh liya: “${text}”.`, data: { text, tag } };
    },
  },
  {
    name: 'add_flashcard',
    agent: 'study',
    label: 'flashcard',
    description: 'Add a question/answer flashcard to the Study deck so the user can revise it later.',
    parameters: objectSchema(
      {
        question: { type: 'string', description: 'Question or prompt (max 200 chars).' },
        answer: { type: 'string', description: 'Answer or explanation (max 400 chars).' },
      },
      ['question', 'answer'],
    ),
    async execute(args, ctx) {
      const question = strArg(args, 'question').slice(0, 200);
      const answer = strArg(args, 'answer').slice(0, 400);
      if (!question || !answer) return { ok: false, summary: 'Flashcard ke liye question aur answer dono do.' };
      ctx.addStudyCard(question, answer);
      return { ok: true, summary: `Study deck me naya card add ho gaya: “${question}”.`, data: { question } };
    },
  },
  {
    name: 'list_skills',
    agent: 'core',
    label: 'skills',
    description: 'List installed and enabled offline Vani skill playbooks with short descriptions.',
    parameters: objectSchema({}),
    async execute(_args, ctx) {
      const active = ctx.installedSkills ? activeSkillEntries(ctx.installedSkills) : [];
      if (!active.length) return { ok: true, summary: 'Abhi koi skill enabled nahi hai — Settings → Skills Marketplace se enable karo.' };
      return {
        ok: true,
        summary: `Active skills (${active.length}): ` + active.map((s) => `${s.name} — ${s.description}`).join('; '),
        data: active.map((s) => ({ name: s.name, version: s.version, category: s.category })),
      };
    },
  },
  {
    name: 'use_skill',
    agent: 'core',
    label: 'skill',
    description: 'Load and evaluate an installed offline Vani skill by name or alias (e.g. daily-briefing, whatsapp-pro, chatgpt-image-gen, study-focus).',
    parameters: objectSchema({ name: { type: 'string', description: 'Skill name or alias, e.g. daily-briefing, whatsapp-pro, study-focus.' } }, ['name']),
    async execute(args, ctx) {
      const name = strArg(args, 'name').toLowerCase();
      if (!name) return { ok: false, summary: 'Skill ka naam batao (jaise daily-briefing, whatsapp-pro, music-dj).' };
      const skill = defaultSkillRegistry.resolve(name);
      if (!skill) return { ok: false, summary: `“${name}” naam ki skill local Skills Library me nahi mili.` };
      if (ctx.installedSkills && ctx.installedSkills[skill.name]?.enabled !== true) {
        return {
          ok: false,
          blocked: true,
          summary: `“${skill.name}” abhi disabled ya uninstalled hai — Settings → Skills Marketplace me enable karo.`,
        };
      }
      const perm = evaluateSkillPermissions(skill);
      const confirmNote = perm.requiresConfirmation
        ? `\n\n[Permission gate: ${perm.risk} — sensitive actions require explicit user confirmation before executing.]`
        : '';
      return {
        ok: true,
        summary: `Skill loaded: ${skill.title} (v${skill.version}, risk: ${perm.risk})\n\n${skill.body}${confirmNote}`,
        data: { name: skill.name, sha256: skill.sha256, risk: perm.risk, requiresConfirmation: perm.requiresConfirmation },
      };
    },
  },
  {
    name: 'rag_search',
    agent: 'core',
    label: 'knowledge',
    description: 'Search Vani’s local offline Knowledge Base (RAG) for passages with [Source, Page] citations.',
    parameters: objectSchema({
      query: { type: 'string', description: 'Question or keywords to search.' },
      limit: { type: 'integer', minimum: 1, maximum: 10, description: 'Max passages to return (default 4).' },
    }, ['query']),
    async execute(args, ctx) {
      const query = strArg(args, 'query');
      if (!query) return { ok: false, summary: 'Search karne ke liye query do.' };
      const limit = Math.max(1, Math.min(10, Math.round(numArg(args, 'limit') ?? 4)));
      if (ctx.ragSearch) return { ok: true, summary: ctx.ragSearch(query, limit) };
      const store = loadRagStore();
      return { ok: true, summary: formatRagCitations(searchRag(store, query, limit)) };
    },
  },
  {
    name: 'rag_add_note',
    agent: 'core',
    label: 'rag note',
    description: 'Save a short note directly into Vani’s local offline RAG Knowledge Base for future cited search.',
    parameters: objectSchema({
      title: { type: 'string', description: 'Short document title (max 80 chars).' },
      text: { type: 'string', description: 'Content to index locally (max 4000 chars).' },
    }, ['title', 'text']),
    async execute(args, ctx) {
      const title = strArg(args, 'title').slice(0, 80);
      const text = strArg(args, 'text').slice(0, 4000);
      if (!title || !text) return { ok: false, summary: 'Title aur text dono do.' };
      if (ctx.ragAddNote) ctx.ragAddNote(title, text);
      else saveRagStore(addDocument(loadRagStore(), { name: title, text, sourceType: 'note' }));
      return { ok: true, summary: `Knowledge Base me save aur index ho gaya: “${title}”.` };
    },
  },
  {
    name: 'list_macros',
    agent: 'phone',
    label: 'macros',
    description: 'List built-in declarative Android Accessibility macros (AI image/video/Q&A workflows and screen reading).',
    parameters: objectSchema({}),
    async execute() {
      return {
        ok: true,
        summary: 'Available macros: ' + BUILTIN_MACROS.map((m) => `${m.id} (${m.name})`).join('; '),
        data: BUILTIN_MACROS.map((m) => ({ id: m.id, name: m.name, params: m.params })),
      };
    },
  },
  {
    name: 'run_macro',
    agent: 'phone',
    label: 'macro',
    description: 'Run a built-in UI automation macro via VaniAccessibilityService (requires user to enable Accessibility in Android Settings).',
    parameters: objectSchema({
      id: { type: 'string', description: 'Macro id (e.g. read-current-screen, ai-image-chatgpt, ai-qa-gemini).' },
      prompt: { type: 'string', description: 'Optional prompt/question parameter.' },
    }, ['id']),
    async execute(args) {
      const id = strArg(args, 'id');
      const macro = BUILTIN_MACROS.find((m) => m.id === id);
      if (!macro) return { ok: false, summary: `Macro “${id}” nahi mila. list_macros try karo.` };
      const paramVal = strArg(args, 'prompt');
      const params: Record<string, string> = paramVal ? { prompt: paramVal, question: paramVal } : {};
      const res = await executeMacro(macro, params);
      return { ok: res.ok, summary: res.summary, data: res.logs };
    },
  },
  {
    name: 'read_screen',
    agent: 'phone',
    label: 'screen',
    description: 'Read visible text on the current Android screen via VaniAccessibilityService (Payment Guard pauses on UPI/banking apps).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Screen reading sirf Android app par Accessibility ON hone par chalta hai.' };
      try {
        const res = await VaniAutomation.readScreenText();
        return { ok: true, summary: res.text ? res.text.slice(0, 1500) : 'Screen par koi readable text nahi mila.' };
      } catch (err) {
        return { ok: false, summary: err instanceof Error ? err.message : 'Accessibility service off hai.' };
      }
    },
  },
  {
    name: 'read_notifications',
    agent: 'phone',
    label: 'notifications',
    description: 'Read recent on-device notifications via VaniNotificationListener (requires user to grant Notification Access).',
    parameters: objectSchema({ limit: { type: 'integer', minimum: 1, maximum: 20 } }),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'Notification reading sirf Android app me Notification Access grant hone par chalta hai.' };
      const limit = Math.max(1, Math.min(20, Math.round(numArg(args, 'limit') ?? 10)));
      const res = await VaniAutomation.getNotifications({ limit });
      if (!res.enabled) {
        return { ok: false, summary: 'Notification Access off hai — Settings → Automation & Macros se grant karo.' };
      }
      if (!res.items.length) return { ok: true, summary: 'Abhi buffer me koi recent notification nahi hai.' };
      return {
        ok: true,
        summary: res.items.map((n) => `${n.title}: ${n.text}`).join(' | '),
        data: res.items,
      };
    },
  },
  {
    name: 'set_flashlight',
    agent: 'phone',
    label: 'torch',
    description: 'Turn the phone camera flashlight/torch ON or OFF.',
    parameters: objectSchema({ enabled: { type: 'boolean' } }, ['enabled']),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'Flashlight sirf Android phone par available hai.' };
      const enabled = typeof args.enabled === 'boolean' ? args.enabled : args.on === true;
      const res = await VaniAutomation.setTorch({ enabled });
      return { ok: true, summary: res.enabled ? 'Flashlight ON kar di.' : 'Flashlight OFF kar di.' };
    },
  },
  {
    name: 'set_alarm',
    agent: 'reminder',
    label: 'alarm',
    description: 'Open Android Clock to set an alarm (hour 0-23, minute 0-59, optional message).',
    parameters: objectSchema({
      hour: { type: 'integer', minimum: 0, maximum: 23 },
      minute: { type: 'integer', minimum: 0, maximum: 59 },
      message: { type: 'string' },
    }, ['hour', 'minute']),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'System alarm sirf Android app me khulta hai.' };
      const hour = Math.max(0, Math.min(23, Math.round(numArg(args, 'hour') ?? 7)));
      const minute = Math.max(0, Math.min(59, Math.round(numArg(args, 'minute') ?? 0)));
      const message = strArg(args, 'message') || 'Vani Alarm';
      await VaniAutomation.setAlarm({ hour, minute, message });
      return { ok: true, summary: `Clock alarm intent opened: ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} (${message}).` };
    },
  },
  {
    name: 'set_timer',
    agent: 'reminder',
    label: 'timer',
    description: 'Open Android Clock to start a countdown timer in seconds.',
    parameters: objectSchema({
      seconds: { type: 'integer', minimum: 1, maximum: 86400 },
      message: { type: 'string' },
    }, ['seconds']),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'System timer sirf Android app me khulta hai.' };
      const seconds = Math.max(1, Math.min(86400, Math.round(numArg(args, 'seconds') ?? 60)));
      const message = strArg(args, 'message') || 'Vani Timer';
      await VaniAutomation.setTimer({ seconds, message });
      return { ok: true, summary: `Clock timer intent opened: ${seconds}s (${message}).` };
    },
  },
  {
    name: 'share_text',
    agent: 'phone',
    label: 'share',
    description: 'Open the Android share sheet with text.',
    parameters: objectSchema({
      text: { type: 'string' },
      title: { type: 'string' },
    }, ['text']),
    async execute(args) {
      const text = strArg(args, 'text');
      if (!text) return { ok: false, summary: 'Share karne ke liye text do.' };
      if (!isNativeAndroid()) return { ok: false, summary: 'Android share sheet sirf phone app me available hai.' };
      await VaniAutomation.shareText({ text, title: strArg(args, 'title') || 'Share via Vani' });
      return { ok: true, summary: 'Android share sheet khol di.' };
    },
  },
  {
    name: 'scroll_screen',
    agent: 'phone',
    label: 'scroll',
    description: 'Scroll the active Android screen up, down, left or right (requires Accessibility Service).',
    parameters: objectSchema({ direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] } }),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'Screen scroll sirf Android phone par available hai.' };
      const raw = strArg(args, 'direction').toLowerCase();
      const dir = (['up', 'down', 'left', 'right'].includes(raw) ? raw : 'down') as 'up' | 'down' | 'left' | 'right';
      const res = await VaniAutomation.scrollScreen({ direction: dir });
      return { ok: res.ok, summary: res.ok ? `Screen ${dir} scroll kar di.` : 'Scrollable view nahi mila ya Accessibility off hai.' };
    },
  },
  {
    name: 'press_back',
    agent: 'phone',
    label: 'back',
    description: 'Navigate back on Android (requires Accessibility Service).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Back navigation sirf Android phone par Accessibility ON hone par chalta hai.' };
      const res = await VaniAutomation.pressBack();
      return { ok: res.ok, summary: res.ok ? 'Back chala gaya.' : 'Accessibility service enable karo.' };
    },
  },
  {
    name: 'press_home',
    agent: 'phone',
    label: 'home',
    description: 'Return to the Android home screen (requires Accessibility Service).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Home button sirf Android phone par Accessibility ON hone par chalta hai.' };
      const res = await VaniAutomation.pressHome();
      return { ok: res.ok, summary: res.ok ? 'Home screen par aa gaye.' : 'Accessibility service enable karo.' };
    },
  },
  {
    name: 'open_quick_settings',
    agent: 'phone',
    label: 'quick settings',
    description: 'Pull down Android Quick Settings tiles (requires Accessibility Service).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Quick Settings sirf Android app me open hota hai.' };
      const res = await VaniAutomation.openQuickSettings();
      return { ok: res.ok, summary: res.ok ? 'Quick Settings panel khol diya.' : 'Accessibility service enable karo.' };
    },
  },
  {
    name: 'take_screenshot',
    agent: 'phone',
    label: 'screenshot',
    description: 'Capture an Android screenshot via Accessibility (Android 11+).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Screenshot sirf Android 11+ phone par available hai.' };
      const res = await VaniAutomation.takeScreenshot();
      return { ok: res.ok, summary: res.ok ? 'Screenshot le liya.' : (res.reason || 'Screenshot ke liye Accessibility ON karo (Android 11+).') };
    },
  },
  {
    name: 'list_screen_actions',
    agent: 'phone',
    label: 'actions',
    description: 'List visible clickable/scrollable elements on the active Android screen (Payment Guard active).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Screen actions sirf Android phone par available hain.' };
      const res = await VaniAutomation.listVisibleActions();
      if (!res.actions.length) return { ok: true, summary: 'Screen par koi clickable element nahi mila (ya Payment Guard active hai).' };
      return {
        ok: true,
        summary: 'Visible actions: ' + res.actions.slice(0, 15).map((a) => `${a.label} (${a.kind})`).join(', '),
        data: res.actions,
      };
    },
  },
  {
    name: 'tap_screen_text',
    agent: 'phone',
    label: 'tap',
    description: 'Tap a visible button or label on screen (Payment Guard pauses on banking/UPI apps).',
    parameters: objectSchema({ text: { type: 'string' } }, ['text']),
    async execute(args) {
      const text = strArg(args, 'text');
      if (!text) return { ok: false, summary: 'Kis text par tap karna hai wo batao.' };
      if (!isNativeAndroid()) return { ok: false, summary: 'Tap action sirf Android phone par available hai.' };
      const res = await VaniAutomation.tapScreenText({ text });
      return { ok: res.ok, summary: res.ok ? `“${text}” par tap kar diya.` : `“${text}” screen par nahi mila ya Accessibility off hai.` };
    },
  },
  {
    name: 'stop_automation',
    agent: 'phone',
    label: 'stop',
    description: 'Stop/cancel any running Accessibility gesture or automation.',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: true, summary: 'Automation stop signal set (browser preview).' };
      await VaniAutomation.stopAutomation();
      return { ok: true, summary: 'Theek hai, running automation rok diya.' };
    },
  },
  {
    name: 'set_brightness',
    agent: 'phone',
    label: 'brightness',
    description: 'Adjust screen brightness (level 5-100 or action up/down/max/min). Falls back to Display Settings if WRITE_SETTINGS is off.',
    parameters: objectSchema({
      level: { type: 'integer', minimum: 5, maximum: 100 },
      action: { type: 'string', enum: ['up', 'down', 'max', 'min'] },
    }),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'Brightness sirf Android phone par control hoti hai.' };
      const actionRaw = strArg(args, 'action').toLowerCase();
      const action = (['up', 'down', 'max', 'min'].includes(actionRaw) ? actionRaw : undefined) as 'up' | 'down' | 'max' | 'min' | undefined;
      const level = numArg(args, 'level');
      const res = await VaniTools.setBrightness({
        ...(level !== null ? { level: Math.max(5, Math.min(100, Math.round(level))) } : {}),
        ...(action ? { action } : {}),
      });
      if (res.needsPermission) {
        return {
          ok: false,
          summary: 'Direct brightness ke liye "Modify system settings" allow karo — Display Settings khol di hai.',
        };
      }
      return { ok: res.ok, summary: res.ok ? `Screen brightness ab ${res.brightness}% hai.` : 'Brightness change nahi ho payi.' };
    },
  },
  {
    name: 'open_camera',
    agent: 'phone',
    label: 'camera',
    description: 'Open Android Camera app (explicit user action only; facing: front/back, mode: photo/video).',
    parameters: objectSchema({
      facing: { type: 'string', enum: ['front', 'back'] },
      mode: { type: 'string', enum: ['photo', 'video'] },
    }),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'Camera sirf Android phone par khulta hai.' };
      const facing = strArg(args, 'facing').toLowerCase() === 'front' ? 'front' : 'back';
      const mode = strArg(args, 'mode').toLowerCase() === 'video' ? 'video' : 'photo';
      const res = await VaniTools.openCamera({ facing, mode });
      return { ok: res.ok, summary: `${res.facing === 'front' ? 'Front' : 'Rear'} camera (${res.mode}) khol diya.` };
    },
  },
  {
    name: 'now_playing',
    agent: 'music',
    label: 'now playing',
    description: 'Identify the currently playing media track via MediaSession (requires Notification Access).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Now Playing sirf Android phone par Notification Access ke saath milta hai.' };
      const res = await VaniAutomation.getNowPlaying();
      if (!res.available) {
        return { ok: false, summary: 'Abhi koi active track metadata nahi mila — Notification Access ON hai ya gaana chal raha hai check karo.' };
      }
      const line = [res.title, res.artist].filter(Boolean).join(' — ');
      return { ok: true, summary: `${res.playing ? 'Abhi chal raha hai' : 'Paused'}: ${line || res.pkg}.`, data: res };
    },
  },
  {
    name: 'copy_clipboard',
    agent: 'phone',
    label: 'copy',
    description: 'Copy text to the Android clipboard.',
    parameters: objectSchema({ text: { type: 'string' } }, ['text']),
    async execute(args) {
      const text = strArg(args, 'text');
      if (!text) return { ok: false, summary: 'Copy karne ke liye text do.' };
      if (!isNativeAndroid()) {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard) {
            await navigator.clipboard.writeText(text);
            return { ok: true, summary: 'Text clipboard me copy kar diya.' };
          }
        } catch { /* fall through */ }
        return { ok: false, summary: 'Clipboard sirf Android app ya secure browser me available hai.' };
      }
      const res = await VaniTools.copyToClipboard({ text });
      return { ok: res.ok, summary: 'Text clipboard me copy kar diya.' };
    },
  },
  {
    name: 'open_recents',
    agent: 'phone',
    label: 'recents',
    description: 'Open Android recent apps switcher (requires Accessibility Service).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Recents sirf Android app me open hota hai.' };
      const res = await VaniAutomation.openRecents();
      return { ok: res.ok, summary: res.ok ? 'Recent apps khol diye.' : 'Accessibility service enable karo.' };
    },
  },
  {
    name: 'open_notifications_shade',
    agent: 'phone',
    label: 'shade',
    description: 'Pull down the Android notification shade (requires Accessibility Service).',
    parameters: objectSchema({}),
    async execute() {
      if (!isNativeAndroid()) return { ok: false, summary: 'Notification shade sirf Android app me open hota hai.' };
      const res = await VaniAutomation.openNotificationsShade();
      return { ok: res.ok, summary: res.ok ? 'Notification shade khol diya.' : 'Accessibility service enable karo.' };
    },
  },
  {
    name: 'reply_notification',
    agent: 'phone',
    label: 'reply',
    description: 'Send a direct reply to a recent notification that supports Android RemoteInput (use key from read_notifications). Always confirm text with the user first.',
    parameters: objectSchema({ key: { type: 'string' }, text: { type: 'string' } }, ['key', 'text']),
    async execute(args) {
      const key = strArg(args, 'key');
      const text = strArg(args, 'text');
      if (!key || !text) return { ok: false, summary: 'Notification key aur reply text dono chahiye.' };
      if (!isNativeAndroid()) return { ok: false, summary: 'Notification reply sirf Android app me available hai.' };
      const res = await VaniAutomation.replyNotification({ key, text });
      return { ok: res.ok, summary: res.ok ? `Reply bhej diya: “${text}”.` : 'Is notification par direct reply available nahi mila.' };
    },
  },
  {
    name: 'dial_phone',
    agent: 'phone',
    label: 'call',
    description: 'Open the Android Phone dialer pre-filled with a number so the user can confirm and tap Call.',
    parameters: objectSchema({ number: { type: 'string' } }, ['number']),
    async execute(args) {
      const number = strArg(args, 'number');
      if (!number) return { ok: false, summary: 'Phone number do.' };
      if (!isNativeAndroid()) return { ok: false, summary: 'Dialer sirf Android phone par khulta hai.' };
      const res = await VaniAutomation.dialPhone({ number });
      return { ok: res.ok, summary: `Dialer khol diya: ${res.number ?? number}.` };
    },
  },
  {
    name: 'compose_sms',
    agent: 'phone',
    label: 'sms',
    description: 'Open the Android Messages SMS composer pre-filled with recipient number and message body.',
    parameters: objectSchema({ number: { type: 'string' }, body: { type: 'string' } }, ['number']),
    async execute(args) {
      const number = strArg(args, 'number');
      if (!number) return { ok: false, summary: 'Phone number do.' };
      if (!isNativeAndroid()) return { ok: false, summary: 'SMS composer sirf Android phone par khulta hai.' };
      await VaniAutomation.composeSms({ number, body: strArg(args, 'body') });
      return { ok: true, summary: `SMS composer khol diya (${number}). Send dabakar confirm karo.` };
    },
  },
  {
    name: 'compose_email',
    agent: 'phone',
    label: 'email',
    description: 'Open the Android email app pre-filled with recipient, subject, and body.',
    parameters: objectSchema({ to: { type: 'string' }, subject: { type: 'string' }, body: { type: 'string' } }, ['to']),
    async execute(args) {
      const to = strArg(args, 'to');
      if (!to) return { ok: false, summary: 'Email address do.' };
      if (!isNativeAndroid()) return { ok: false, summary: 'Email composer sirf Android phone par khulta hai.' };
      await VaniAutomation.composeEmail({ to, subject: strArg(args, 'subject'), body: strArg(args, 'body') });
      return { ok: true, summary: `Email draft khol diya (${to}).` };
    },
  },
  {
    name: 'open_device_setting',
    agent: 'phone',
    label: 'setting',
    description: 'Open a specific Android system settings screen: wifi, wifi_panel, volume_panel, bluetooth, nfc, dnd, sound, display, date, battery, location, privacy, security, storage, app_permissions, write_settings, downloads, accessibility, notifications.',
    parameters: objectSchema({
      target: {
        type: 'string',
        enum: [
          'wifi', 'wifi_panel', 'volume_panel', 'bluetooth', 'nfc', 'dnd', 'sound', 'display', 'brightness',
          'date', 'battery', 'apps', 'location', 'privacy', 'security', 'storage', 'app_permissions',
          'write_settings', 'downloads', 'accessibility', 'notifications', 'settings',
        ],
      },
    }, ['target']),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'System settings sirf Android phone par khulti hain.' };
      const target = strArg(args, 'target') || 'settings';
      const res = await VaniAutomation.openDeviceSetting({ target });
      return { ok: true, summary: `${res.opened} settings khol di.` };
    },
  },
  {
    name: 'find_my_phone',
    agent: 'phone',
    label: 'ring',
    description: 'Ring the phone alarm loudly to locate it, or stop ringing when stop=true.',
    parameters: objectSchema({ stop: { type: 'boolean' } }),
    async execute(args) {
      if (!isNativeAndroid()) return { ok: false, summary: 'Find My Phone sirf Android app me kaam karta hai.' };
      const stop = args.stop === true;
      const res = await VaniAutomation.findMyPhone({ stop });
      return { ok: true, summary: res.ringing ? 'Phone alarm baj raha hai! Rokne ke liye “band karo” bolo.' : 'Phone alarm band kar diya.' };
    },
  },
  {
    name: 'compose_whatsapp',
    agent: 'phone',
    label: 'whatsapp',
    description: 'Open WhatsApp with a pre-filled message draft (optional phone number with country code, e.g. 919876543210).',
    parameters: objectSchema({ text: { type: 'string' }, phone: { type: 'string' } }, ['text']),
    async execute(args, ctx) {
      const text = strArg(args, 'text');
      const phone = strArg(args, 'phone').replace(/[^0-9]/g, '');
      if (!text) return { ok: false, summary: 'WhatsApp message text do.' };
      const url = phone
        ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
        : `https://wa.me/?text=${encodeURIComponent(text)}`;
      await ctx.device.openUrl(url);
      return { ok: true, summary: 'WhatsApp draft khol diya — Send dabakar confirm karo.' };
    },
  },
  {
    name: 'compose_telegram',
    agent: 'phone',
    label: 'telegram',
    description: 'Open Telegram with a pre-filled message share link (optional username without @).',
    parameters: objectSchema({ text: { type: 'string' }, username: { type: 'string' } }, ['text']),
    async execute(args, ctx) {
      const text = strArg(args, 'text');
      const username = strArg(args, 'username').replace(/^@/, '').trim();
      if (!text) return { ok: false, summary: 'Telegram message text do.' };
      const url = username
        ? `https://t.me/${encodeURIComponent(username)}?text=${encodeURIComponent(text)}`
        : `https://t.me/share/url?url=&text=${encodeURIComponent(text)}`;
      await ctx.device.openUrl(url);
      return { ok: true, summary: 'Telegram draft khol diya — Send dabakar confirm karo.' };
    },
  },
  {
    name: 'web_search',
    agent: 'core',
    label: 'web research',
    description: 'Search public Wikipedia and DuckDuckGo Instant Answer for factual summaries with exact source URL citations (no API key needed; returns offline error if unreachable).',
    parameters: objectSchema({ query: { type: 'string' }, maxResults: { type: 'number' } }, ['query']),
    async execute(args) {
      const query = strArg(args, 'query');
      const maxResults = numArg(args, 'maxResults') ?? 4;
      const res = await runWebResearch(query, { maxResults });
      return { ok: res.ok, summary: res.summary };
    },
  },
];

export function getActiveToolsWithPlugins(
  enabledAgents: Record<string, boolean>,
  installedPlugins?: Record<string, InstalledPluginState>,
): { name: string; label: string; description: string; parameters: Record<string, unknown> }[] {
  const base = toolByAgent('', enabledAgents).map((t) => ({
    name: t.name,
    label: t.label,
    description: t.description,
    parameters: t.parameters,
  }));
  if (!installedPlugins) return base;
  const pluginSpecs = activePluginTools(installedPlugins).map(({ plugin, tool }) => ({
    name: tool.name,
    label: plugin.id.replace(/_/g, ' '),
    description: `[Plugin: ${plugin.name}] ${tool.description}`,
    parameters: tool.parameters,
  }));
  return [...base, ...pluginSpecs];
}

export function toolByAgent(agent: string, enabled: Record<string, boolean>): ToolDefinition[] {
  return TOOLS.filter((t) => t.agent === 'core' || enabled[t.agent] !== false);
}

/** AI-facing tool declarations, only for tools whose sub-agent is switched on. */
export function getToolSpecs(enabled: Record<string, boolean>): { name: string; description: string; parameters: Record<string, unknown> }[] {
  return toolByAgent('', enabled).map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
}

export async function runTool(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) {
    const pFound = findPluginTool(name);
    if (pFound) {
      if (ctx.installedPlugins && ctx.installedPlugins[pFound.plugin.id]?.enabled !== true) {
        return {
          ok: false,
          blocked: true,
          summary: `“${name}” ke liye plugin “${pFound.plugin.name}” off hai — Settings → Plugin Marketplace me enable karo.`,
        };
      }
      const clean = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
      const res = await runPluginTool(name, clean, ctx.transport);
      appendPluginLog({
        pluginId: pFound.plugin.id,
        toolName: name,
        ok: res.ok,
        outputPreview: res.output,
      });
      return { ok: res.ok, summary: res.output };
    }
    return { ok: false, summary: `Tool “${name}” available nahi hai.` };
  }
  if (def.agent !== 'core' && !ctx.agentEnabled(def.agent)) {
    return {
      ok: false,
      blocked: true,
      summary: `“${def.name}” ke liye ${def.agent} agent off hai — Settings → Sub-agents me on karo.`,
    };
  }
  try {
    const clean = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    return await def.execute(clean, ctx);
  } catch (err) {
    return { ok: false, summary: err instanceof Error && err.message ? err.message : `${def.label} nahi ho paya.` };
  }
}
