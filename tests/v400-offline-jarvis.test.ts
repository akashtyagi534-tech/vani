// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  classifyCommand,
  evaluateSafeArithmetic,
  matchOfflineIntent,
  resetOfflineContextForTests,
  runOfflineCommand,
  stripWakePrefix,
} from '../src/lib/voice/offlineCommands';
import {
  clearCommandHistory,
  getFailedCommands,
  getSkillExecutionHistory,
  loadCommandHistory,
} from '../src/lib/voice/commandHistory';
import type { ToolContext } from '../src/lib/tools';

const root = resolve(__dirname, '..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

function mockCtx(overrides?: Partial<ToolContext>): ToolContext {
  return {
    agentEnabled: () => true,
    saveMemory: () => {},
    addStudyCard: () => {},
    memories: ['User name is Akash', 'Likes Hindi music'],
    installedSkills: {
      'daily-briefing': { enabled: true, version: '1.0.0', sha256: 'test', installedAt: 1 },
      'phone-care': { enabled: true, version: '1.0.0', sha256: 'test', installedAt: 1 },
    },
    installedPlugins: {
      dice_and_coin: { enabled: true, version: '1.0.0', installedAt: 1 },
    },
    device: {
      kind: 'web',
      status: async () => ({
        battery: 72,
        charging: true,
        pluggedSource: 'ac',
        temperatureC: 33.4,
        health: 'good',
        storageFreeMb: 42000,
        storageTotalMb: 128000,
        brightness: 60,
        online: false,
        network: 'none',
        volumePercent: 55,
        ringer: 'normal',
        sdk: 35,
        model: 'TestPhone',
      }),
      setVolume: async ({ action, level }) => ({
        level: action === 'up' ? 7 : action === 'down' ? 4 : Math.round(((level ?? 50) / 100) * 10),
        max: 10,
        percent: action === 'up' ? 70 : action === 'down' ? 40 : (level ?? 50),
      }),
      setRinger: async (mode) => ({ ringer: mode }),
      mediaControl: async (action) => ({ action }),
      vibrate: async (ms) => ({ ms }),
      openApp: async (name) => ({ opened: name }),
      openUrl: async (url) => ({ url }),
      addReminder: async (input) => ({
        id: input.id ?? 'rem-1',
        title: input.title,
        body: input.body ?? '',
        triggerAt: input.triggerAt,
      }),
      listReminders: async () => [],
      cancelReminder: async () => true,
      cancelAllReminders: async () => 0,
      ensureNotifications: async () => 'granted',
    },
    ...overrides,
  };
}

describe('Vani Ultra 4.0 — Offline-First Jarvis Engine & Native Bridges', () => {
  beforeEach(() => {
    localStorage.clear();
    clearCommandHistory();
    resetOfflineContextForTests();
  });

  it('strips Hindi, Hinglish and affectionate wake prefixes cleanly', () => {
    expect(stripWakePrefix('VANI torch on karo')).toBe('torch on karo');
    expect(stripWakePrefix('Hey Vani, agla gaana chalao')).toBe('agla gaana chalao');
    expect(stripWakePrefix('वाणी लाइट जलाओ')).toBe('लाइट जलाओ');
    expect(stripWakePrefix('Babu battery kitni hai')).toBe('battery kitni hai');
  });

  it('maps natural Hindi, Hinglish, Devanagari and English synonyms to deterministic tools', () => {
    expect(matchOfflineIntent('Vani light jala do')).toMatchObject({ tool: 'set_flashlight', args: { enabled: true }, executionClass: 'local-device' });
    expect(matchOfflineIntent('torch chalu kar')).toMatchObject({ tool: 'set_flashlight', args: { enabled: true } });
    expect(matchOfflineIntent('टॉर्च बंद करो')).toMatchObject({ tool: 'set_flashlight', args: { enabled: false } });

    expect(matchOfflineIntent('Gaana badlo')).toMatchObject({ tool: 'media_control', args: { action: 'next' } });
    expect(matchOfflineIntent('Agla gana')).toMatchObject({ tool: 'media_control', args: { action: 'next' } });
    expect(matchOfflineIntent('previous song')).toMatchObject({ tool: 'media_control', args: { action: 'previous' } });
    expect(matchOfflineIntent('music pause karo')).toMatchObject({ tool: 'media_control', args: { action: 'pause' } });
    expect(matchOfflineIntent('music resume karo')).toMatchObject({ tool: 'media_control', args: { action: 'play' } });
    expect(matchOfflineIntent('kaunsa gaana chal raha hai')).toMatchObject({ tool: 'now_playing' });

    expect(matchOfflineIntent('Phone peeche karo')).toMatchObject({ tool: 'press_back' });
    expect(matchOfflineIntent('Back jao')).toMatchObject({ tool: 'press_back' });
    expect(matchOfflineIntent('home par jao')).toMatchObject({ tool: 'press_home' });
    expect(matchOfflineIntent('recent apps kholo')).toMatchObject({ tool: 'open_recents' });
    expect(matchOfflineIntent('notification panel kholo')).toMatchObject({ tool: 'open_notifications_shade' });
    expect(matchOfflineIntent('quick settings kholo')).toMatchObject({ tool: 'open_quick_settings' });
    expect(matchOfflineIntent('screenshot lo')).toMatchObject({ tool: 'take_screenshot' });
    expect(matchOfflineIntent('scroll left')).toMatchObject({ tool: 'scroll_screen', args: { direction: 'left' } });
    expect(matchOfflineIntent('upar scroll karo')).toMatchObject({ tool: 'scroll_screen', args: { direction: 'up' } });
    expect(matchOfflineIntent('ruko')).toMatchObject({ tool: 'stop_automation' });

    expect(matchOfflineIntent('brightness kam karo')).toMatchObject({ tool: 'set_brightness', args: { action: 'down' } });
    expect(matchOfflineIntent('roshni 40')).toMatchObject({ tool: 'set_brightness', args: { level: 40 } });
    expect(matchOfflineIntent('alarm volume 80')).toMatchObject({ tool: 'set_volume', args: { level: 80, stream: 'alarm' } });
    expect(matchOfflineIntent('volume badhao')).toMatchObject({ tool: 'set_volume', args: { action: 'up' } });

    expect(matchOfflineIntent('selfie camera kholo')).toMatchObject({ tool: 'open_camera', args: { facing: 'front', mode: 'photo' } });
    expect(matchOfflineIntent('video record camera')).toMatchObject({ tool: 'open_camera', args: { facing: 'back', mode: 'video' } });
    expect(matchOfflineIntent('calculator kholo')).toMatchObject({ tool: 'open_app', args: { name: 'calculator' } });
    expect(matchOfflineIntent('gallery kholo')).toMatchObject({ tool: 'open_app', args: { name: 'gallery' } });
    expect(matchOfflineIntent('downloads kholo')).toMatchObject({ tool: 'open_app', args: { name: 'downloads' } });
    expect(matchOfflineIntent('alarm 7:30 am')).toMatchObject({ tool: 'set_alarm', args: { hour: 7, minute: 30 } });
    expect(matchOfflineIntent('5 minute ka timer')).toMatchObject({ tool: 'set_timer', args: { seconds: 300 } });
    expect(matchOfflineIntent('storage kitni bachi hai')).toMatchObject({ tool: 'device_status' });
    expect(matchOfflineIntent('call 9876543210')).toMatchObject({ tool: 'dial_phone', needsConfirmation: true });
    expect(matchOfflineIntent('10 min baad yaad dilao paani peena')).toMatchObject({ tool: 'reminder_add', args: { in_minutes: 10, title: 'paani peena' } });
  });

  it('classifies requests into local-device, local-knowledge and online-ai correctly', () => {
    expect(classifyCommand('Vani torch on karo').executionClass).toBe('local-device');
    expect(classifyCommand('Battery kitni hai?').requiresInternet).toBe(false);
    expect(classifyCommand('25 * 4 kitna hai').executionClass).toBe('local-knowledge');
    expect(classifyCommand('aaj ki taza khabar batao').executionClass).toBe('online-ai');
    expect(classifyCommand('aaj ki taza khabar batao').requiresInternet).toBe(true);
    expect(classifyCommand('subah ka update do', {
      installedSkills: { 'daily-briefing': { enabled: true, version: '1.0.0', sha256: 'test', installedAt: 1 } },
    }).executionClass).toBe('local-knowledge');
  });

  it('evaluates safe arithmetic locally without eval()', () => {
    expect(evaluateSafeArithmetic('25 * 4 kitna hai')).toBe(100);
    expect(evaluateSafeArithmetic('(10 + 5) * 2')).toBe(30);
    expect(evaluateSafeArithmetic('100 / 0')).toBeNull();
    expect(evaluateSafeArithmetic('alert(1)')).toBeNull();
  });

  it('supports context follow-up, local memory recall, skills & history persistence', async () => {
    const ctx = mockCtx();
    const vol = await runOfflineCommand('volume badhao', ctx);
    expect(vol.handled).toBe(true);
    expect(vol.outcome?.ok).toBe(true);

    const follow = await runOfflineCommand('aur badhao', ctx);
    expect(follow.handled).toBe(true);
    expect(follow.intent?.tool).toBe('set_volume');
    expect(follow.intent?.args).toEqual({ action: 'up' });

    const mem = await runOfflineCommand('kya yaad hai', ctx);
    expect(mem.handled).toBe(true);
    expect(mem.outcome?.summary).toContain('Akash');

    const skill = await runOfflineCommand('subah ka update do', ctx, { allowSkillFallback: true });
    expect(skill.handled).toBe(true);
    expect(skill.intent?.skillName).toBe('daily-briefing');

    const blocked = await runOfflineCommand('girlfriend mode off karo', ctx);
    expect(blocked.handled).toBe(true);
    expect(blocked.outcome?.ok).toBe(false);

    expect(loadCommandHistory().length).toBe(5);
    expect(getSkillExecutionHistory().length).toBe(1);
    expect(getFailedCommands().length).toBe(1);

    clearCommandHistory();
    expect(loadCommandHistory().length).toBe(0);
  });

  it('runs rich battery/storage device status locally with zero API keys', async () => {
    const res = await runOfflineCommand('battery kitni hai?', mockCtx());
    expect(res.handled).toBe(true);
    expect(res.outcome?.ok).toBe(true);
    expect(res.outcome?.summary).toContain('72%');
    expect(res.outcome?.summary).toContain('AC');
    expect(res.outcome?.summary).toContain('33.4°C');
    expect(res.outcome?.summary).toContain('good');
    expect(res.outcome?.summary).toContain('GB free');
  });

  it('wires local-first routing before cloud AI in both Home.tsx and Chat.tsx & ships native bridges + audit docs', () => {
    const home = read('src/screens/Home.tsx');
    expect(home.indexOf('runOfflineCommand(')).toBeGreaterThan(-1);
    expect(home.indexOf('runOfflineCommand(')).toBeLessThan(home.indexOf('runChat('));
    expect(home).toContain("addListener('systemEvent'");
    expect(home).not.toContain("navigate('tools/reminders')");

    const chat = read('src/screens/Chat.tsx');
    expect(chat.indexOf('runOfflineCommand(')).toBeGreaterThan(-1);
    expect(chat.indexOf('runOfflineCommand(')).toBeLessThan(chat.indexOf('runChat('));

    const manifest = read('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('.VaniSystemEventsReceiver');
    expect(manifest).toContain('ACTION_POWER_CONNECTED');
    expect(manifest).toContain('ACTION_POWER_DISCONNECTED');
    expect(manifest).toContain('BLUETOOTH_CONNECT');

    const sysRx = read('android/app/src/main/java/com/akashtyagi/vani/VaniSystemEventsReceiver.java');
    expect(sysRx).toContain('phone charging par lag gaya hai');
    expect(sysRx).toContain('charging disconnect ho gayi hai');
    expect(sysRx).toContain('fully charged ho gaya hai');

    const acc = read('android/app/src/main/java/com/akashtyagi/vani/VaniAccessibilityService.java');
    expect(acc).toContain('GLOBAL_ACTION_QUICK_SETTINGS');
    expect(acc).toContain('GLOBAL_ACTION_TAKE_SCREENSHOT');
    expect(acc).toContain('dispatchHorizontalSwipe');
    expect(acc).toContain('stopAutomation');

    const notif = read('android/app/src/main/java/com/akashtyagi/vani/VaniNotificationListener.java');
    expect(notif).toContain('getNowPlaying');

    const tools = read('android/app/src/main/java/com/akashtyagi/vani/VaniToolsPlugin.java');
    expect(tools).toContain('setBrightness');
    expect(tools).toContain('openCamera');
    expect(tools).toContain('copyToClipboard');
    expect(tools).toContain('KEYCODE_MEDIA_FAST_FORWARD');
    expect(tools).toContain('temperatureC');

    for (const doc of [
      'VANI_COMPLETE_FEATURE_AUDIT.md',
      'VANI_MISSING_FEATURES.md',
      'VANI_OFFLINE_CAPABILITY_MATRIX.md',
      'VANI_GITHUB_SKILLS_AUDIT.md',
      'VANI_FINAL_IMPLEMENTATION_PLAN.md',
    ]) {
      expect(existsSync(resolve(root, doc)), `${doc} should exist`).toBe(true);
    }
  });
});
