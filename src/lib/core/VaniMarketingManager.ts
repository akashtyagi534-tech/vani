/**
 * VaniMarketingManager — Unified facade over Ghost Creator Marketing Studio
 * (`src/lib/marketing/`). All voiceover synthesis routes exclusively through
 * `VaniVoiceManager` (NO duplicate TTS engine!).
 */

import {
  approveDraftForPublish,
  buildOfflineDraft,
  buildTrendIdeas,
  critiqueScript,
  exportDraftMarkdown,
  generateSeoPack,
  generateSrtSubtitles,
  loadMarketingStore,
  saveMarketingStore,
  type ContentFormat,
  type ContentLanguage,
  type MarketingDraft,
} from '../marketing';
import { expandNumbersInText } from '../marketing/numberNormalize';
import { stripAllSpeechTags } from '../marketing/speechSanitizer';
import type { VaniVoiceManager } from './VaniVoiceManager';

export class VaniMarketingManager {
  private readonly voice: VaniVoiceManager;
  private readonly storage?: Storage;

  constructor(voice: VaniVoiceManager, storage: Storage | undefined = globalThis.localStorage) {
    this.voice = voice;
    this.storage = storage;
  }

  listDrafts(): MarketingDraft[] {
    return loadMarketingStore(this.storage).drafts;
  }

  researchTrends(niche: string, language: ContentLanguage): string[] {
    return buildTrendIdeas(niche, language);
  }

  createDraft(topic: string, language: ContentLanguage, format: ContentFormat): MarketingDraft {
    const draft = buildOfflineDraft(topic, language, format);
    const store = loadMarketingStore(this.storage);
    saveMarketingStore({ version: 1, drafts: [draft, ...store.drafts] }, this.storage);
    return draft;
  }

  updateDraftScript(draftId: string, script: string): MarketingDraft | null {
    const store = loadMarketingStore(this.storage);
    let updated: MarketingDraft | null = null;
    const drafts = store.drafts.map((d) => {
      if (d.id !== draftId) return d;
      const clean = script.trim();
      const critic = critiqueScript(clean, d.format);
      const segments = d.segments.length
        ? d.segments.map((s, idx) => (idx === 0 ? { ...s, voiceover: clean } : s))
        : [{ index: 1, label: 'Narration', voiceover: clean, visualPrompt: d.topic, durationSeconds: 30 }];
      updated = {
        ...d,
        fullScript: clean,
        ttsReadyScript: expandNumbersInText(stripAllSpeechTags(clean), d.language),
        critic,
        seo: generateSeoPack(d.topic, clean, d.language, d.format),
        srt: generateSrtSubtitles(segments),
        stage: critic.passed ? 'critiqued' : 'scripted',
        approvalConfirmed: false,
        updatedAt: new Date().toISOString(),
      };
      return updated;
    });
    if (updated) saveMarketingStore({ version: 1, drafts }, this.storage);
    return updated;
  }

  scheduleDraft(draftId: string, isoDate: string): MarketingDraft | null {
    const store = loadMarketingStore(this.storage);
    let updated: MarketingDraft | null = null;
    const drafts = store.drafts.map((d) => {
      if (d.id !== draftId) return d;
      updated = { ...d, scheduledDate: isoDate.trim(), updatedAt: new Date().toISOString() };
      return updated;
    });
    if (updated) saveMarketingStore({ version: 1, drafts }, this.storage);
    return updated;
  }

  /** Explicit user approval required before marking any content ready to publish. */
  approveDraft(draftId: string, confirmed: boolean): MarketingDraft | null {
    const store = loadMarketingStore(this.storage);
    let updated: MarketingDraft | null = null;
    const drafts = store.drafts.map((d) => {
      if (d.id !== draftId) return d;
      updated = approveDraftForPublish(d, confirmed);
      return updated;
    });
    if (updated) saveMarketingStore({ version: 1, drafts }, this.storage);
    return updated;
  }

  deleteDraft(draftId: string): MarketingDraft[] {
    const store = loadMarketingStore(this.storage);
    const drafts = store.drafts.filter((d) => d.id !== draftId);
    saveMarketingStore({ version: 1, drafts }, this.storage);
    return drafts;
  }

  exportMarkdown(draft: MarketingDraft): string {
    return exportDraftMarkdown(draft);
  }

  /** Speaks draft voiceover using Vani's single shared `VaniVoiceManager` (NO duplicate TTS). */
  async speakDraftVoiceover(draft: MarketingDraft): Promise<void> {
    const locale = draft.language === 'en' ? 'en-IN' : 'hi-IN';
    await this.voice.speak({
      text: draft.ttsReadyScript || stripAllSpeechTags(draft.fullScript),
      id: `marketing-${draft.id}`,
      lang: locale,
    });
  }
}
