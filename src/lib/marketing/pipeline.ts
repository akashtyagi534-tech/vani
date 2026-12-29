/**
 * Ghost Creator Marketing Studio pipeline (adapted from MIT `ghost-creator-vani`).
 *
 * Implements Research -> Script -> Critic -> Human Approval -> SEO -> SRT Subtitles
 * -> Content Calendar -> Export. Voiceover synthesis is delegated strictly to
 * `VaniVoiceManager` (zero duplicate TTS engines). Social publishing ALWAYS
 * requires explicit user approval and never logs into third-party accounts automatically.
 */

import { expandNumbersInText } from './numberNormalize';
import { stripAllSpeechTags } from './speechSanitizer';

export const MARKETING_STORAGE_KEY = 'vani.marketing.v1';

export type ContentFormat = 'short-9x16' | 'long-16x9';
export type ContentLanguage = 'hi' | 'hinglish' | 'en';
export type PipelineStage =
  | 'draft'
  | 'researched'
  | 'scripted'
  | 'critiqued'
  | 'approved-for-publish';

export type ScriptSegment = {
  index: number;
  label: string;
  voiceover: string;
  visualPrompt: string;
  durationSeconds: number;
};

export type CriticReport = {
  score: number;
  passed: boolean;
  hookScore: number;
  pacingScore: number;
  clarityScore: number;
  ctaScore: number;
  notes: string[];
};

export type SeoPack = {
  title: string;
  description: string;
  keywords: string[];
  hashtags: string[];
  thumbnailPrompt: string;
};

export type MarketingDraft = {
  id: string;
  topic: string;
  format: ContentFormat;
  language: ContentLanguage;
  stage: PipelineStage;
  researchAngles: string[];
  segments: ScriptSegment[];
  fullScript: string;
  ttsReadyScript: string;
  critic: CriticReport | null;
  seo: SeoPack | null;
  srt: string;
  scheduledDate: string;
  approvalConfirmed: boolean;
  updatedAt: string;
};

export type MarketingStore = {
  version: 1;
  drafts: MarketingDraft[];
};

function makeId(prefix = 'mk'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function targetSecondsFor(format: ContentFormat): number {
  return format === 'short-9x16' ? 45 : 180;
}

export function buildTrendIdeas(niche: string, language: ContentLanguage): string[] {
  const clean = (niche || 'AI Productivity').trim();
  if (language === 'hi') {
    return [
      `${clean}: 5 सबसे बड़े मिथक जिनका सच आपको जानना चाहिए`,
      `${clean} की शुरुआत कैसे करें (2026 पूरा गाइड)`,
      `${clean} में 90% लोग क्या गलती करते हैं?`,
      `30 सेकंड में समझिए ${clean} कैसे काम करता है`,
    ];
  }
  if (language === 'hinglish') {
    return [
      `${clean}: 5 hidden tricks jo koi nahi batata`,
      `${clean} beginners guide — zero se pro tak`,
      `${clean} me 90% log ye galti karte hain`,
      `2026 me ${clean} ka future kya hoga?`,
    ];
  }
  return [
    `${clean}: 5 mistakes beginners still make in 2026`,
    `How ${clean} actually works (explained simply)`,
    `The complete ${clean} workflow in under 5 minutes`,
    `Why everyone is talking about ${clean} right now`,
  ];
}

export function buildOfflineDraft(
  topic: string,
  language: ContentLanguage,
  format: ContentFormat,
): MarketingDraft {
  const cleanTopic = topic.trim() || 'AI Voice Assistants';
  const targetSec = targetSecondsFor(format);
  const segSec = Math.round(targetSec / 4);

  const angles =
    language === 'hi'
      ? [
          `${cleanTopic} से आम यूज़र को क्या असली फायदा मिलता है`,
          `सबसे बड़ी गलती जो नए लोग करते हैं`,
          `तुरंत आजमाने लायक 3 आसान कदम`,
        ]
      : language === 'hinglish'
        ? [
            `${cleanTopic} se daily life me real time kaise bachayein`,
            `Common mistake jo 90% beginners karte hain`,
            `Actionable 3-step checklist`,
          ]
        : [
            `Why ${cleanTopic} matters right now`,
            `The common pitfall holding most people back`,
            `A practical 3-step playbook you can run today`,
          ];

  const segments: ScriptSegment[] =
    language === 'hi'
      ? [
          {
            index: 1,
            label: 'Hook',
            voiceover: `क्या आप जानते हैं ${cleanTopic} के बारे में ज्यादातर लोग एक बड़ी बात मिस कर देते हैं? आइए 45 सेकंड में समझते हैं।`,
            visualPrompt: `Bold minimalist title card about ${cleanTopic}, soft blue lighting, clean kinetic typography`,
            durationSeconds: segSec,
          },
          {
            index: 2,
            label: 'Context',
            voiceover: `${angles[0]}। जब सही तरीका अपनाया जाता है तो समय और मेहनत दोनों की बचत होती है।`,
            visualPrompt: `Split screen before/after comparison visualizing ${cleanTopic}`,
            durationSeconds: segSec,
          },
          {
            index: 3,
            label: 'Actionable Steps',
            voiceover: `सबसे पहले लक्ष्य तय करें, दूसरा छोटे स्तर पर टेस्ट करें, और तीसरा नतीजों को हर सप्ताह सुधारें।`,
            visualPrompt: `Three numbered animated checklist cards appearing smoothly`,
            durationSeconds: segSec,
          },
          {
            index: 4,
            label: 'CTA',
            voiceover: `अगर यह जानकारी उपयोगी लगी तो वीडियो को सेव करें और अपने सवाल कमेंट में लिखें।`,
            visualPrompt: `Clean end card with subtle pulse wave and Save/Comment cue`,
            durationSeconds: segSec,
          },
        ]
      : language === 'hinglish'
        ? [
            {
              index: 1,
              label: 'Hook',
              voiceover: `Ruko! ${cleanTopic} ko lekar 90% log ek simple si galti karte hain. Chalo jaldi samajhte hain.`,
              visualPrompt: `High-contrast opening hook card featuring ${cleanTopic}, subtle zoom`,
              durationSeconds: segSec,
            },
            {
              index: 2,
              label: 'Insight',
              voiceover: `${angles[0]}. Sahi setup se aapko fast aur reliable result milta hai.`,
              visualPrompt: `Clean diagram showing workflow speed-up for ${cleanTopic}`,
              durationSeconds: segSec,
            },
            {
              index: 3,
              label: 'Steps',
              voiceover: `Step 1: chhota goal set karo. Step 2: test run karo. Step 3: jo kaam kare usi ko repeat karo.`,
              visualPrompt: `Animated 3-step roadmap overlay with crisp icons`,
              durationSeconds: segSec,
            },
            {
              index: 4,
              label: 'CTA',
              voiceover: `Pasand aaya to save kar lo aur comment me apna next topic batao!`,
              visualPrompt: `Minimalist outro card inviting comments and saves`,
              durationSeconds: segSec,
            },
          ]
        : [
            {
              index: 1,
              label: 'Hook',
              voiceover: `Most people get ${cleanTopic} completely backwards. Here is what actually works in 2026.`,
              visualPrompt: `Crisp editorial hook frame illustrating ${cleanTopic} with subtle motion`,
              durationSeconds: segSec,
            },
            {
              index: 2,
              label: 'Insight',
              voiceover: `${angles[0]}. Focusing on one reliable workflow beats chasing ten random shortcuts.`,
              visualPrompt: `Minimal comparison graphic contrasting clutter vs focused workflow`,
              durationSeconds: segSec,
            },
            {
              index: 3,
              label: 'Steps',
              voiceover: `First, define one measurable outcome. Second, test it on a tiny sample. Third, automate only what passes.`,
              visualPrompt: `Three clean numbered step cards fading in sequentially`,
              durationSeconds: segSec,
            },
            {
              index: 4,
              label: 'CTA',
              voiceover: `Save this checklist for later and comment which topic we should break down next.`,
              visualPrompt: `Clean closing card with subtle waveform animation`,
              durationSeconds: segSec,
            },
          ];

  const fullScript = segments.map((s) => s.voiceover).join(' ');
  const ttsReadyScript = expandNumbersInText(stripAllSpeechTags(fullScript), language);
  const critic = critiqueScript(fullScript, format);
  const seo = generateSeoPack(cleanTopic, fullScript, language, format);
  const srt = generateSrtSubtitles(segments);

  return {
    id: makeId(),
    topic: cleanTopic,
    format,
    language,
    stage: critic.passed ? 'critiqued' : 'scripted',
    researchAngles: angles,
    segments,
    fullScript,
    ttsReadyScript,
    critic,
    seo,
    srt,
    scheduledDate: '',
    approvalConfirmed: false,
    updatedAt: new Date().toISOString(),
  };
}

export function critiqueScript(script: string, format: ContentFormat): CriticReport {
  const clean = stripAllSpeechTags(script).trim();
  const words = clean ? clean.split(/\s+/).length : 0;
  const firstSentence = clean.split(/[.!?।॥]/)[0] || '';
  const notes: string[] = [];

  let hookScore = 15;
  if (/[?]|ruko|stop|secret|mistake|गलती|क्या आप|90%|backwards/i.test(firstSentence)) {
    hookScore = 25;
  } else {
    notes.push('Strengthen the opening hook with a question, surprising fact, or common mistake.');
  }

  const idealWords = format === 'short-9x16' ? 90 : 280;
  let pacingScore = 25;
  if (words < Math.round(idealWords * 0.4)) {
    pacingScore = 12;
    notes.push(`Script is short (${words} words); add concrete detail or an example.`);
  } else if (words > Math.round(idealWords * 1.6)) {
    pacingScore = 16;
    notes.push(`Script is long (${words} words); tighten sentences for better retention.`);
  }

  const clarityScore = /step|पहला|दूसरा|first|second|1\b/i.test(clean) ? 25 : 17;
  if (clarityScore < 25) {
    notes.push('Add numbered steps or signposts so viewers follow along effortlessly.');
  }

  const ctaScore = /save|comment|subscribe|follow|सेव|कमेंट|batao/i.test(clean) ? 25 : 14;
  if (ctaScore < 25) {
    notes.push('End with one clear CTA (save, comment, or follow).');
  }

  const score = hookScore + pacingScore + clarityScore + ctaScore;
  return {
    score,
    passed: score >= 70,
    hookScore,
    pacingScore,
    clarityScore,
    ctaScore,
    notes,
  };
}

export function generateSeoPack(
  topic: string,
  script: string,
  language: ContentLanguage,
  format: ContentFormat,
): SeoPack {
  const cleanTopic = topic.trim() || 'AI Guide';
  const suffix = format === 'short-9x16' ? ' #Shorts' : '';
  const titleBase =
    language === 'hi'
      ? `${cleanTopic}: पूरा गाइड और आसान ट्रिक्स${suffix}`
      : language === 'hinglish'
        ? `${cleanTopic} Explained — Sahi Tarika (2026)${suffix}`
        : `${cleanTopic}: Complete Practical Guide (2026)${suffix}`;

  const title = titleBase.slice(0, 70);
  const summary = stripAllSpeechTags(script).slice(0, 180);
  const keywords = Array.from(
    new Set(
      cleanTopic
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3)
        .concat(['ai', 'guide', 'tutorial', language === 'en' ? 'tips' : 'hindi']),
    ),
  ).slice(0, 10);

  const hashtags = keywords.slice(0, 5).map((k) => `#${k}`);
  if (format === 'short-9x16' && !hashtags.includes('#Shorts')) hashtags.unshift('#Shorts');

  return {
    title,
    description: `${summary}\n\n${hashtags.join(' ')}`,
    keywords,
    hashtags,
    thumbnailPrompt: `Clean editorial YouTube thumbnail for "${cleanTopic}", expressive focal subject, crisp 3-word bold contrast text, soft ice-blue & deep-navy lighting, high legibility on mobile, no watermarks, aspect ${format === 'short-9x16' ? '9:16' : '16:9'}.`,
  };
}

function formatSrtTime(totalSeconds: number): string {
  const ms = Math.max(0, Math.round(totalSeconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const remMs = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(remMs).padStart(3, '0')}`;
}

export function generateSrtSubtitles(segments: ScriptSegment[]): string {
  let cursor = 0;
  const blocks: string[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const start = cursor;
    const dur = Math.max(1, seg.durationSeconds || 5);
    const end = start + dur;
    cursor = end;
    const cleanText = stripAllSpeechTags(seg.voiceover);
    blocks.push(`${i + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${cleanText}`);
  }
  return blocks.join('\n\n') + (blocks.length ? '\n' : '');
}

export function exportDraftMarkdown(draft: MarketingDraft): string {
  const lines = [
    `# ${draft.seo?.title || draft.topic}`,
    '',
    `- **Format:** ${draft.format}`,
    `- **Language:** ${draft.language}`,
    `- **Stage:** ${draft.stage}`,
    `- **Scheduled:** ${draft.scheduledDate || 'Unscheduled'}`,
    `- **Approved for Publish:** ${draft.approvalConfirmed ? 'Yes (user approved)' : 'No (requires approval)'}`,
    '',
    '## Script',
    draft.fullScript,
    '',
    '## TTS-Ready Script (Numbers Expanded)',
    draft.ttsReadyScript,
    '',
    '## Thumbnail Prompt',
    draft.seo?.thumbnailPrompt || '',
    '',
    '## SEO Description',
    draft.seo?.description || '',
    '',
    '## Subtitles (SRT)',
    '```srt',
    draft.srt.trim(),
    '```',
  ];
  return lines.join('\n');
}

export function approveDraftForPublish(draft: MarketingDraft, confirmed: boolean): MarketingDraft {
  if (!confirmed) {
    throw new Error('Explicit user approval is required before approving content for publishing.');
  }
  return {
    ...draft,
    approvalConfirmed: true,
    stage: 'approved-for-publish',
    updatedAt: new Date().toISOString(),
  };
}

export function loadMarketingStore(storage: Storage | undefined = globalThis.localStorage): MarketingStore {
  if (!storage) return { version: 1, drafts: [] };
  try {
    const raw = storage.getItem(MARKETING_STORAGE_KEY);
    if (!raw) return { version: 1, drafts: [] };
    const parsed = JSON.parse(raw) as Partial<MarketingStore>;
    if (parsed.version !== 1 || !Array.isArray(parsed.drafts)) return { version: 1, drafts: [] };
    return { version: 1, drafts: parsed.drafts };
  } catch {
    return { version: 1, drafts: [] };
  }
}

export function saveMarketingStore(
  store: MarketingStore,
  storage: Storage | undefined = globalThis.localStorage,
): void {
  if (!storage) return;
  storage.setItem(MARKETING_STORAGE_KEY, JSON.stringify(store));
}
