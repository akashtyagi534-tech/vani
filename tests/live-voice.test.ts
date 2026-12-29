import { afterEach, describe, expect, it } from 'vitest';
import {
  SentenceStreamBuffer,
  assessTurnEnd,
  cleanForSpeech,
  enqueueSpeechChunk,
  finishSpeechQueue,
  getTtsSnapshot,
  isVoiceStopCommand,
  setTtsEngineForTests,
  stopSpeaking,
  type SpeakOptions,
  type TtsEngine,
  type TtsEvent,
} from '../src/lib/voice';
import { BUILTIN_MACROS } from '../src/lib/macros/engine';
import { TOOLS, runTool, type ToolContext } from '../src/lib/tools';

class QueueFakeTts implements TtsEngine {
  readonly kind = 'native' as const;
  listeners = new Set<(ev: TtsEvent) => void>();
  calls: SpeakOptions[] = [];
  stops = 0;
  async init() { return { ready: true, voices: [] }; }
  async listVoices() { return []; }
  async speak(opts: SpeakOptions) { this.calls.push(opts); }
  async stop() { this.stops += 1; }
  subscribe(l: (ev: TtsEvent) => void) {
    this.listeners.add(l);
    return () => { this.listeners.delete(l); };
  }
  emit(ev: TtsEvent) {
    for (const l of Array.from(this.listeners)) l(ev);
  }
}

afterEach(() => {
  setTtsEngineForTests(null);
});

describe('SentenceStreamBuffer (streaming TTS splitter)', () => {
  it('splits English, Hinglish, and Hindi danda sentences while skipping abbreviations and decimals', () => {
    const buf = new SentenceStreamBuffer();
    const out1 = buf.push('Dr. Sharma ne 3.14 kg chai mangayi. ');
    expect(out1).toEqual(['Dr. Sharma ne 3.14 kg chai mangayi.']);
    const out2 = buf.push('Aaj mausam achha hai। ');
    expect(out2).toEqual(['Aaj mausam achha hai।']);
    const out3 = buf.push('**Chalo** `test` karte hain');
    expect(out3).toEqual([]);
    expect(buf.flush()).toEqual(['Chalo test karte hain']);
  });

  it('strips markdown, citations, and URLs for natural speech', () => {
    expect(cleanForSpeech('Check **this** [Source: doc.pdf, Page 2] https://example.com/a')).toBe('Check this link');
  });
});

describe('Turn detector (Hinglish / Hindi / English)', () => {
  it('waits longer on incomplete clauses and snaps quickly on complete questions or stop commands', () => {
    expect(assessTurnEnd('mera matlab hai aur').state).toBe('incomplete');
    expect(assessTurnEnd('what about...').state).toBe('incomplete');
    expect(assessTurnEnd('Aaj Delhi ka mausam kaisa hai?').state).toBe('complete');
    expect(assessTurnEnd('band karo').isStopCommand).toBe(true);
    expect(isVoiceStopCommand('Stop listening')).toBe(true);
    expect(isVoiceStopCommand('chai banao')).toBe(false);
  });
});

describe('Queued streaming TTS playback controller', () => {
  it('uses flush for chunk 1 and add for chunk 2+, keeping speaking true until stream ends and last chunk finishes', async () => {
    const tts = new QueueFakeTts();
    setTtsEngineForTests(tts);

    await enqueueSpeechChunk({ sessionId: 's1', text: 'Pehla sentence.', lang: 'hi-IN' });
    await enqueueSpeechChunk({ sessionId: 's1', text: 'Doosra sentence.', lang: 'hi-IN' });
    expect(tts.calls).toHaveLength(2);
    expect(tts.calls[0].queue).toBe('flush');
    expect(tts.calls[1].queue).toBe('add');
    expect(getTtsSnapshot().speaking).toBe(true);

    // Chunk 1 finishes — stream is still open & chunk 2 pending, so speaking MUST stay true.
    tts.emit({ type: 'done', id: tts.calls[0].id });
    expect(getTtsSnapshot().speaking).toBe(true);

    // Chunk 2 finishes before finishSpeechQueue — still stay true until finishSpeechQueue closes stream.
    tts.emit({ type: 'done', id: tts.calls[1].id });
    expect(getTtsSnapshot().speaking).toBe(true);

    finishSpeechQueue('s1');
    expect(getTtsSnapshot().speaking).toBe(false);

    // Stop clears an active queue immediately.
    await enqueueSpeechChunk({ sessionId: 's2', text: 'Teesra.', lang: 'hi-IN' });
    expect(getTtsSnapshot().speaking).toBe(true);
    stopSpeaking();
    expect(getTtsSnapshot().speaking).toBe(false);
    expect(tts.stops).toBe(1);
  });
});

describe('v1.0.0 Macros & Messaging/Device tools', () => {
  it('ships 9 built-in clean-room macros including WhatsApp/Telegram drafts and Scroll & Read', () => {
    const ids = BUILTIN_MACROS.map((m) => m.id);
    expect(ids).toContain('whatsapp-draft-message');
    expect(ids).toContain('telegram-draft-message');
    expect(ids).toContain('scroll-and-read');
    expect(BUILTIN_MACROS.length).toBeGreaterThanOrEqual(9);
  });

  it('registers all expanded device/messaging tools and opens safe WhatsApp/Telegram draft URLs', async () => {
    const names = TOOLS.map((t) => t.name);
    for (const req of [
      'scroll_screen', 'open_recents', 'open_notifications_shade', 'reply_notification',
      'dial_phone', 'compose_sms', 'compose_email', 'compose_whatsapp', 'compose_telegram',
      'open_device_setting', 'find_my_phone',
    ]) {
      expect(names).toContain(req);
    }

    const opened: string[] = [];
    const ctx: ToolContext = {
      agentEnabled: () => true,
      saveMemory: () => {},
      addStudyCard: () => {},
      device: {
        kind: 'web',
        ensureNotifications: async () => 'granted',
        status: async () => ({ battery: 80, charging: false, online: true, network: 'wifi', sdk: 35, model: 'test' }),
        setVolume: async () => ({ level: 5, max: 15, percent: 33 }),
        setRinger: async (mode) => ({ ringer: mode }),
        mediaControl: async (action) => ({ action }),
        vibrate: async (ms) => ({ ms }),
        openApp: async (name) => ({ opened: name }),
        openUrl: async (url) => { opened.push(url); return { url }; },
        addReminder: async (r) => ({ id: 'r1', title: r.title, body: r.body ?? '', triggerAt: r.triggerAt }),
        listReminders: async () => [],
        cancelReminder: async () => true,
        cancelAllReminders: async () => 0,
      },
    };
    const wa = await runTool('compose_whatsapp', { phone: '+91 98765 43210', text: 'Main aa raha hoon' }, ctx);
    expect(wa.ok).toBe(true);
    expect(opened[0]).toBe('https://wa.me/919876543210?text=Main%20aa%20raha%20hoon');

    const tg = await runTool('compose_telegram', { username: '@rahul', text: 'Hello' }, ctx);
    expect(tg.ok).toBe(true);
    expect(opened[1]).toBe('https://t.me/rahul?text=Hello');
  });
});
