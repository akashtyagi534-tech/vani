/**
 * Clean-room declarative Automation Macro Engine for Vani.
 * Reconstructs the label-lookup UI automation pattern (open_app, wait, tap_text,
 * type_text, wait_for_screen_text, read_screen_text, go_back) without copying
 * proprietary macro files verbatim. Executes via VaniAccessibilityService on Android.
 */
import { VaniAutomation, isNativeAndroid } from '../native';

export type MacroTool =
  | 'open_app_by_name'
  | 'wait'
  | 'tap_text'
  | 'type_text'
  | 'wait_for_screen_text'
  | 'read_screen_text'
  | 'scroll_screen'
  | 'open_recents'
  | 'open_notifications'
  | 'go_back'
  | 'press_home';

export type MacroStep = {
  tool: MacroTool;
  args: Record<string, string | number | boolean>;
  optional?: boolean;
};

export type MacroDef = {
  id: string;
  name: string;
  intent: string;
  params: string[];
  builtin?: boolean;
  steps: MacroStep[];
};

export const BUILTIN_MACROS: MacroDef[] = [
  {
    id: 'ai-image-chatgpt',
    name: 'AI Image Workflow (ChatGPT)',
    intent: 'ChatGPT app khol kar image prompt send karna aur download flow chalana.',
    params: ['prompt'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'ChatGPT' } },
      { tool: 'wait', args: { seconds: 3 } },
      { tool: 'tap_text', args: { text: 'New chat' }, optional: true },
      { tool: 'wait', args: { seconds: 2 } },
      { tool: 'type_text', args: { text: 'Create an image: {prompt}' } },
      { tool: 'tap_text', args: { text: 'Send' } },
      { tool: 'wait_for_screen_text', args: { text: 'Creating image', mode: 'disappear', timeoutSeconds: 180 }, optional: true },
      { tool: 'read_screen_text', args: {} },
    ],
  },
  {
    id: 'ai-image-gemini',
    name: 'AI Image Workflow (Gemini)',
    intent: 'Gemini app me image prompt bhejna aur screen status padhna.',
    params: ['prompt'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'Gemini' } },
      { tool: 'wait', args: { seconds: 3 } },
      { tool: 'tap_text', args: { text: 'New chat' }, optional: true },
      { tool: 'type_text', args: { text: 'Generate an image: {prompt}' } },
      { tool: 'tap_text', args: { text: 'Send' } },
      { tool: 'wait_for_screen_text', args: { text: 'Generated image', mode: 'appear', timeoutSeconds: 180 }, optional: true },
      { tool: 'read_screen_text', args: {} },
    ],
  },
  {
    id: 'ai-video-gemini',
    name: 'AI Video Workflow (Gemini)',
    intent: 'Gemini app me video generation prompt trigger karna.',
    params: ['prompt'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'Gemini' } },
      { tool: 'wait', args: { seconds: 3 } },
      { tool: 'tap_text', args: { text: 'New chat' }, optional: true },
      { tool: 'type_text', args: { text: 'Generate a video: {prompt}' } },
      { tool: 'tap_text', args: { text: 'Send' } },
      { tool: 'wait_for_screen_text', args: { text: 'Your video is ready', mode: 'appear', timeoutSeconds: 300 }, optional: true },
      { tool: 'read_screen_text', args: {} },
    ],
  },
  {
    id: 'ai-qa-chatgpt',
    name: 'Ask ChatGPT & Read Answer',
    intent: 'ChatGPT app me sawaal daal kar jawab screen se padhna.',
    params: ['question'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'ChatGPT' } },
      { tool: 'wait', args: { seconds: 3 } },
      { tool: 'tap_text', args: { text: 'New chat' }, optional: true },
      { tool: 'type_text', args: { text: '{question}' } },
      { tool: 'tap_text', args: { text: 'Send' } },
      { tool: 'wait', args: { seconds: 10 } },
      { tool: 'read_screen_text', args: {} },
    ],
  },
  {
    id: 'ai-qa-gemini',
    name: 'Ask Gemini & Read Answer',
    intent: 'Gemini app me sawaal daal kar jawab screen se padhna.',
    params: ['question'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'Gemini' } },
      { tool: 'wait', args: { seconds: 3 } },
      { tool: 'tap_text', args: { text: 'New chat' }, optional: true },
      { tool: 'type_text', args: { text: '{question}' } },
      { tool: 'tap_text', args: { text: 'Send' } },
      { tool: 'wait', args: { seconds: 10 } },
      { tool: 'read_screen_text', args: {} },
    ],
  },
  {
    id: 'read-current-screen',
    name: 'Read Current Screen',
    intent: 'Abhi khule hue app ki screen ka visible text padho.',
    params: [],
    builtin: true,
    steps: [{ tool: 'read_screen_text', args: {} }],
  },
  {
    id: 'whatsapp-draft-message',
    name: 'WhatsApp Message Draft',
    intent: 'WhatsApp khol kar contact search karo aur message draft type karo (bhejne se pehle user check karega).',
    params: ['contact', 'message'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'WhatsApp' } },
      { tool: 'wait', args: { seconds: 2 } },
      { tool: 'tap_text', args: { text: 'Search' }, optional: true },
      { tool: 'type_text', args: { text: '{contact}' } },
      { tool: 'wait', args: { seconds: 1 } },
      { tool: 'tap_text', args: { text: '{contact}' } },
      { tool: 'wait', args: { seconds: 1 } },
      { tool: 'type_text', args: { text: '{message}' } },
    ],
  },
  {
    id: 'telegram-draft-message',
    name: 'Telegram Message Draft',
    intent: 'Telegram khol kar contact chat me message draft type karo (Send user khud dabayega).',
    params: ['contact', 'message'],
    builtin: true,
    steps: [
      { tool: 'open_app_by_name', args: { name: 'Telegram' } },
      { tool: 'wait', args: { seconds: 2 } },
      { tool: 'tap_text', args: { text: 'Search' }, optional: true },
      { tool: 'type_text', args: { text: '{contact}' } },
      { tool: 'wait', args: { seconds: 1 } },
      { tool: 'tap_text', args: { text: '{contact}' } },
      { tool: 'wait', args: { seconds: 1 } },
      { tool: 'type_text', args: { text: '{message}' } },
    ],
  },
  {
    id: 'scroll-and-read',
    name: 'Scroll Down & Read',
    intent: 'Current screen ko neeche scroll karke naya text padho.',
    params: [],
    builtin: true,
    steps: [
      { tool: 'scroll_screen', args: { direction: 'down' } },
      { tool: 'wait', args: { seconds: 1 } },
      { tool: 'read_screen_text', args: {} },
    ],
  },
];

export type MacroRunLog = { stepIndex: number; tool: MacroTool; ok: boolean; detail: string };

export type MacroRunResult = {
  ok: boolean;
  summary: string;
  logs: MacroRunLog[];
  screenText?: string;
};

function interpolate(value: string, params: Record<string, string>): string {
  return value.replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, k) => params[k] ?? '');
}

export type MacroExecutor = {
  isAccessibilityReady: () => Promise<boolean>;
  openApp: (name: string) => Promise<boolean>;
  tapText: (text: string) => Promise<boolean>;
  typeText: (text: string) => Promise<boolean>;
  readScreen: () => Promise<string>;
  scrollScreen?: (direction: 'up' | 'down') => Promise<boolean>;
  openRecents?: () => Promise<boolean>;
  openNotifications?: () => Promise<boolean>;
  goBack: () => Promise<boolean>;
  pressHome: () => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
};

export function createNativeMacroExecutor(): MacroExecutor {
  return {
    async isAccessibilityReady() {
      if (!isNativeAndroid()) return false;
      const st = await VaniAutomation.getPermissionStatus();
      return st.accessibility;
    },
    async openApp(name) {
      return (await VaniAutomation.openAppByLabel({ name })).ok;
    },
    async tapText(text) {
      return (await VaniAutomation.tapScreenText({ text })).ok;
    },
    async typeText(text) {
      return (await VaniAutomation.typeScreenText({ text })).ok;
    },
    async readScreen() {
      return (await VaniAutomation.readScreenText()).text;
    },
    async scrollScreen(direction) {
      return (await VaniAutomation.scrollScreen({ direction })).ok;
    },
    async openRecents() {
      return (await VaniAutomation.openRecents()).ok;
    },
    async openNotifications() {
      return (await VaniAutomation.openNotificationsShade()).ok;
    },
    async goBack() {
      return (await VaniAutomation.pressBack()).ok;
    },
    async pressHome() {
      return (await VaniAutomation.pressHome()).ok;
    },
    async sleep(ms) {
      await new Promise((r) => setTimeout(r, Math.max(0, Math.min(30_000, ms))));
    },
  };
}

export async function executeMacro(
  macro: MacroDef,
  params: Record<string, string> = {},
  executor: MacroExecutor = createNativeMacroExecutor(),
): Promise<MacroRunResult> {
  const ready = await executor.isAccessibilityReady();
  if (!ready) {
    return {
      ok: false,
      summary: 'Macro chalane ke liye Android Settings → Accessibility me Vani enable karo.',
      logs: [],
    };
  }
  const logs: MacroRunLog[] = [];
  let lastScreen = '';
  for (let i = 0; i < macro.steps.length; i++) {
    const step = macro.steps[i];
    let ok = false;
    let detail = '';
    try {
      switch (step.tool) {
        case 'open_app_by_name': {
          const name = interpolate(String(step.args.name ?? ''), params);
          ok = await executor.openApp(name);
          detail = ok ? `Opened ${name}` : `App not found: ${name}`;
          break;
        }
        case 'wait': {
          const sec = Number(step.args.seconds ?? 1);
          await executor.sleep(sec * 1000);
          ok = true;
          detail = `Waited ${sec}s`;
          break;
        }
        case 'tap_text': {
          const text = interpolate(String(step.args.text ?? ''), params);
          ok = await executor.tapText(text);
          detail = ok ? `Tapped "${text}"` : `Label not found: "${text}"`;
          break;
        }
        case 'type_text': {
          const text = interpolate(String(step.args.text ?? ''), params);
          ok = await executor.typeText(text);
          detail = ok ? `Typed ${text.length} chars` : 'No editable input focused';
          break;
        }
        case 'wait_for_screen_text': {
          const text = interpolate(String(step.args.text ?? ''), params).toLowerCase();
          const mode = String(step.args.mode ?? 'appear');
          const timeoutSec = Math.min(300, Math.max(5, Number(step.args.timeoutSeconds ?? 30)));
          const deadline = Date.now() + timeoutSec * 1000;
          while (Date.now() < deadline) {
            const scr = (await executor.readScreen()).toLowerCase();
            const found = scr.includes(text);
            if ((mode === 'appear' && found) || (mode === 'disappear' && !found)) {
              ok = true;
              break;
            }
            await executor.sleep(2000);
          }
          detail = ok ? `Condition met (${mode} "${text}")` : `Timed out waiting (${mode} "${text}")`;
          break;
        }
        case 'read_screen_text': {
          lastScreen = await executor.readScreen();
          ok = true;
          detail = lastScreen ? `Read ${lastScreen.length} chars` : 'Screen empty';
          break;
        }
        case 'scroll_screen': {
          const dir = String(step.args.direction ?? 'down').toLowerCase() === 'up' ? 'up' : 'down';
          ok = executor.scrollScreen ? await executor.scrollScreen(dir) : false;
          detail = ok ? `Scrolled ${dir}` : `Scroll ${dir} unavailable`;
          break;
        }
        case 'open_recents': {
          ok = executor.openRecents ? await executor.openRecents() : false;
          detail = ok ? 'Opened Recents' : 'Recents unavailable';
          break;
        }
        case 'open_notifications': {
          ok = executor.openNotifications ? await executor.openNotifications() : false;
          detail = ok ? 'Opened notification shade' : 'Notifications shade unavailable';
          break;
        }
        case 'go_back': {
          ok = await executor.goBack();
          detail = ok ? 'Pressed Back' : 'Back failed';
          break;
        }
        case 'press_home': {
          ok = await executor.pressHome();
          detail = ok ? 'Pressed Home' : 'Home failed';
          break;
        }
      }
    } catch (err) {
      ok = false;
      detail = err instanceof Error ? err.message : 'Step error';
    }
    logs.push({ stepIndex: i, tool: step.tool, ok, detail });
    if (!ok && !step.optional) {
      return {
        ok: false,
        summary: `Macro “${macro.name}” step ${i + 1} (${step.tool}) par ruk gaya: ${detail}`,
        logs,
        screenText: lastScreen || undefined,
      };
    }
  }
  return {
    ok: true,
    summary: lastScreen
      ? `Macro “${macro.name}” poora hua. Screen text:\n${lastScreen.slice(0, 1200)}`
      : `Macro “${macro.name}” (${macro.steps.length} steps) complete hua.`,
    logs,
    screenText: lastScreen || undefined,
  };
}
