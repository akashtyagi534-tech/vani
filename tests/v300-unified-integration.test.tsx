// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VaniCore } from '../src/lib/core';
import { extractTextFromDocxBytes } from '../src/lib/rag/docx';
import {
  approveDraftForPublish,
  critiqueScript,
  devanagariIndianCardinal,
  expandNumbersInText,
  generateSrtSubtitles,
  sanitizeSpeechText,
  stripAllSpeechTags,
} from '../src/lib/marketing';
import { AppProvider } from '../src/store/AppStore';
import { AppDrawer } from '../src/ui/AppDrawer';
import { MarketingStudioScreen } from '../src/screens/MarketingStudioScreen';
import { AutomationCenterScreen } from '../src/screens/AutomationCenterScreen';
import { AvatarHudScreen } from '../src/screens/AvatarHudScreen';
import type { TtsEngine } from '../src/lib/voice/types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeStoreZipDocx(xmlBody: string): Uint8Array {
  const enc = new TextEncoder();
  const name = enc.encode('word/document.xml');
  const data = enc.encode(xmlBody);

  const lfh = new Uint8Array(30 + name.length + data.length);
  const lv = new DataView(lfh.buffer);
  lv.setUint32(0, 0x04034b50, true); // Local header signature
  lv.setUint16(4, 20, true);
  lv.setUint16(8, 0, true); // STORE
  lv.setUint32(18, data.length, true);
  lv.setUint32(22, data.length, true);
  lv.setUint16(26, name.length, true);
  lfh.set(name, 30);
  lfh.set(data, 30 + name.length);

  const cd = new Uint8Array(46 + name.length);
  const cv = new DataView(cd.buffer);
  cv.setUint32(0, 0x02014b50, true); // Central dir signature
  cv.setUint16(4, 20, true);
  cv.setUint16(6, 20, true);
  cv.setUint16(10, 0, true); // STORE
  cv.setUint32(20, data.length, true);
  cv.setUint32(24, data.length, true);
  cv.setUint16(28, name.length, true);
  cv.setUint32(42, 0, true); // Local header offset
  cd.set(name, 46);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, 1, true);
  ev.setUint16(10, 1, true);
  ev.setUint32(12, cd.length, true);
  ev.setUint32(16, lfh.length, true);

  const out = new Uint8Array(lfh.length + cd.length + eocd.length);
  out.set(lfh, 0);
  out.set(cd, lfh.length);
  out.set(eocd, lfh.length + cd.length);
  return out;
}

function makeFakeTts(): { engine: TtsEngine; speak: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> } {
  const speak = vi.fn().mockResolvedValue(undefined);
  const stop = vi.fn().mockResolvedValue(undefined);
  const engine: TtsEngine = {
    kind: 'native',
    init: vi.fn().mockResolvedValue({ ready: true, voices: [] }),
    listVoices: vi.fn().mockResolvedValue([]),
    speak,
    stop,
    subscribe: vi.fn().mockReturnValue(() => undefined),
  };
  return { engine, speak, stop };
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('VaniResourceManager & VaniVoiceManager mutex / cleanup', () => {
  it('loads only one heavy voice engine at a time and releases scopes cleanly', async () => {
    const core = new VaniCore(localStorage);
    const releaseA = vi.fn();
    const releaseB = vi.fn();
    const ragCleanup = vi.fn();
    const marketingCleanup = vi.fn();

    await core.voice.selectEngine('sherpa-piper-offline', releaseA);
    expect(core.voice.getActiveEngineId()).toBe('sherpa-piper-offline');
    expect(releaseA).not.toHaveBeenCalled();

    const swap = await core.voice.selectEngine('hunter-pc-bridge', releaseB);
    expect(swap.releasedPrevious).toBe('sherpa-piper-offline');
    expect(releaseA).toHaveBeenCalledTimes(1);
    expect(core.voice.getActiveEngineId()).toBe('hunter-pc-bridge');

    core.resources.registerCleanup('rag', ragCleanup);
    core.resources.registerCleanup('marketing', marketingCleanup);
    await core.disposeAll();

    expect(releaseB).toHaveBeenCalledTimes(1);
    expect(ragCleanup).toHaveBeenCalledTimes(1);
    expect(marketingCleanup).toHaveBeenCalledTimes(1);
    expect(core.voice.getActiveEngineId()).toBeNull();
    expect(core.resources.getStorageReport(localStorage).registeredCleanups).toBe(0);
  });
});

describe('VaniModelManager, VaniSkillManager, VaniPluginManager', () => {
  it('unifies on-device + PC-bridge model disclosures and blocks commercial claim on OmniVoice', () => {
    const core = new VaniCore(localStorage);
    const all = core.models.listAll();
    expect(all.some((m) => m.id === 'voxcpm2' && m.placement === 'pc-bridge-only')).toBe(true);
    const omni = core.models.getSizeDisclosure('omnivoice');
    expect(omni.found).toBe(true);
    expect(omni.nonCommercial).toBe(true);
    expect(all.every((m) => m.downloadOnDemandOnly)).toBe(true);
  });

  it('installs, resolves mobile-maya-skills aliases, builds prompt context, and uninstalls cleanly', () => {
    const core = new VaniCore(localStorage);
    expect(core.skills.list().length).toBeGreaterThanOrEqual(22);
    const installed = core.skills.install('whatsapp-pro');
    expect(installed?.name).toBe('whatsapp-assistant');
    expect(core.skills.getAgentPromptBlock()).toContain('whatsapp-assistant');
    expect(core.skills.setEnabled('whatsapp-pro', false)).toBe(true);
    expect(core.skills.getAgentPromptBlock()).toBe('');
    expect(core.skills.uninstall('whatsapp-assistant')).toBe(true);
  });

  it('runs plugin health checks, install/enable/remove lifecycle', () => {
    const core = new VaniCore(localStorage);
    const list = core.plugins.list();
    expect(list.length).toBeGreaterThanOrEqual(6);
    const first = list[0];
    expect(core.plugins.install(first.id)?.id).toBe(first.id);
    const health = core.plugins.healthCheckAll().find((h) => h.id === first.id);
    expect(health?.healthy).toBe(true);
    expect(health?.enabled).toBe(true);
    expect(core.plugins.remove(first.id)).toBe(true);
  });
});

describe('VaniRAGManager pure-TS DOCX extractor & dedup', () => {
  it('extracts paragraphs and XML entities from a real STORE ZIP DOCX', async () => {
    const docx = makeStoreZipDocx(
      '<w:document><w:body><w:p><w:r><w:t>Hello &amp; Namaste</w:t></w:r></w:p><w:p><w:r><w:t>Offline RAG Test</w:t></w:r></w:p></w:body></w:document>',
    );
    const parsed = await extractTextFromDocxBytes(docx);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.paragraphs).toBe(2);
      expect(parsed.text).toContain('Hello & Namaste');
      expect(parsed.text).toContain('Offline RAG Test');
    }

    const core = new VaniCore(localStorage);
    const first = await core.rag.importFile({ name: 'notes.docx', bytes: docx });
    expect(first.ok).toBe(true);
    expect(first.duplicate).toBeUndefined();

    const dup = await core.rag.importFile({ name: 'notes-copy.docx', bytes: docx });
    expect(dup.duplicate).toBe(true);

    const ctx = core.rag.buildDocumentChatContext('Namaste');
    expect(ctx.hits.length).toBeGreaterThanOrEqual(1);
    expect(ctx.promptContext).toContain('[Source:');
  });
});

describe('Ghost Creator Marketing Studio (VaniMarketingManager)', () => {
  it('normalizes Hindi/English numerals, strips speech tags, generates SRT & enforces publish approval', async () => {
    expect(devanagariIndianCardinal(105)).toBe('एक सौ पाँच');
    expect(expandNumbersInText('साल 2026 में 3.5 करोड़', 'hi')).toContain('दो हज़ार छब्बीस');
    expect(expandNumbersInText('In 2026 we saved 42 hours', 'en')).toContain('forty two');
    expect(sanitizeSpeechText('Hi [happy] [laughter] *friend*!', true)).toBe('Hi [laughter] friend!');
    expect(stripAllSpeechTags('Hi [laughter] *friend*!')).toBe('Hi friend!');

    const core = new VaniCore(localStorage);
    const draft = core.marketing.createDraft('Offline AI Apps', 'hinglish', 'short-9x16');
    expect(draft.critic?.passed).toBe(true);
    expect(draft.seo?.title.length).toBeGreaterThan(5);
    expect(draft.srt).toContain('00:00:00,000 -->');
    expect(draft.approvalConfirmed).toBe(false);

    expect(() => approveDraftForPublish(draft, false)).toThrow(/approval/i);
    const approved = core.marketing.approveDraft(draft.id, true);
    expect(approved?.stage).toBe('approved-for-publish');

    const fake = makeFakeTts();
    await core.voice.speak({ text: draft.ttsReadyScript, engine: fake.engine });
    expect(fake.speak).toHaveBeenCalledTimes(1);

    const srt = generateSrtSubtitles([{ index: 1, label: 'Hook', voiceover: 'Hi [sigh] world!', visualPrompt: '', durationSeconds: 4 }]);
    expect(srt).toBe('1\n00:00:00,000 --> 00:00:04,000\nHi world!\n');
    expect(critiqueScript('short', 'long-16x9').passed).toBe(false);
  });
});

describe('VaniAgentManager stateful checkpoint, retry & approval interrupts', () => {
  it('pauses on sensitive actions, resumes after approval, retries failures & keeps history', async () => {
    const core = new VaniCore(localStorage);
    const task = core.agent.createTask(
      'Research then send message',
      [
        { title: 'Search docs', kind: 'rag-search', payload: { query: 'test' } },
        { title: 'Send WhatsApp message', kind: 'sensitive-action', sensitive: true, payload: { summary: 'Ping' } },
      ],
      1,
    );

    let flakyCount = 0;
    const paused = await core.agent.runTask(task.id, async (step) => {
      if (step.id === 's1') {
        flakyCount += 1;
        return flakyCount === 1 ? { ok: false, output: 'transient error' } : { ok: true, output: 'ok' };
      }
      return { ok: true, output: 'sent' };
    });

    expect(flakyCount).toBe(2);
    expect(paused.status).toBe('awaiting_approval');
    expect(paused.currentStepIndex).toBe(1);

    core.agent.approveCurrentStep(task.id, true);
    const done = await core.agent.runTask(task.id, async () => ({ ok: true, output: 'done' }));
    expect(done.status).toBe('completed');
    expect(done.currentStepIndex).toBe(2);
    expect(core.agent.listTasks()[0].status).toBe('completed');
  });
});

describe('Unified Vani Ultra screens & AppDrawer (10 destinations)', () => {
  it('renders AppDrawer with all 10 unified destinations plus new screens cleanly', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <AppProvider>
          <AppDrawer open onClose={() => undefined} />
          <MarketingStudioScreen />
          <AutomationCenterScreen />
          <AvatarHudScreen />
        </AppProvider>,
      );
    });

    const text = host.textContent || '';
    for (const label of [
      'Home',
      'AI Chat',
      'Voice Studio',
      'Maya Skills',
      'Plugin Marketplace',
      'Knowledge Brain',
      'Marketing Studio',
      'Automation Center',
      'Avatar / HUD',
      'Settings',
    ]) {
      expect(text).toContain(label);
    }
    expect(text).toContain('VaniAgentManager');
    expect(text).toContain('Avatar & HUD');

    await act(async () => {
      root.unmount();
    });
    host.remove();
  });
});
