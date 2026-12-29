import { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { vaniCore } from '../lib/core';
import type { ContentFormat, ContentLanguage, MarketingDraft } from '../lib/marketing';
import { Section, TopBar } from '../ui/kit';

export function MarketingStudioScreen() {
  const [topic, setTopic] = useState('');
  const [language, setLanguage] = useState<ContentLanguage>('hinglish');
  const [format, setFormat] = useState<ContentFormat>('short-9x16');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<MarketingDraft[]>(() => vaniCore.marketing.listDrafts());
  const [activeId, setActiveId] = useState<string>(() => vaniCore.marketing.listDrafts()[0]?.id ?? '');
  const [scheduleDate, setScheduleDate] = useState('');
  const [publishConsent, setPublishConsent] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    return () => {
      void vaniCore.resources.disposeScope('marketing');
    };
  }, []);

  const active = drafts.find((d) => d.id === activeId) ?? null;

  const refresh = (selectId?: string) => {
    const next = vaniCore.marketing.listDrafts();
    setDrafts(next);
    if (selectId !== undefined) setActiveId(selectId);
    else if (next.length && !next.some((d) => d.id === activeId)) setActiveId(next[0].id);
  };

  const handleResearch = () => {
    const list = vaniCore.marketing.researchTrends(topic || 'AI Assistants', language);
    setIdeas(list);
    setNotice(`Generated ${list.length} trend angles for "${topic || 'AI Assistants'}".`);
  };

  const handleCreate = (chosenTopic?: string) => {
    const t = (chosenTopic ?? topic).trim() || 'AI Voice Productivity';
    const created = vaniCore.marketing.createDraft(t, language, format);
    refresh(created.id);
    setPublishConsent(false);
    setNotice(`Draft ready — critic score ${created.critic?.score ?? 0}/100.`);
  };

  const handleSpeak = async () => {
    if (!active) return;
    try {
      await vaniCore.marketing.speakDraftVoiceover(active);
      setNotice('Speaking voiceover via shared VaniVoiceManager (zero duplicate TTS).');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'TTS playback unavailable in this environment.');
    }
  };

  const handleApprove = () => {
    if (!active) return;
    try {
      vaniCore.marketing.approveDraft(active.id, publishConsent);
      refresh(active.id);
      setNotice('Draft marked approved for manual publish (no automatic social upload).');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Approval required.');
    }
  };

  const downloadText = (filename: string, body: string, mime: string) => {
    if (typeof URL.createObjectURL !== 'function') return;
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="screen pb-10">
      <TopBar title="Marketing Studio" />

      <div className="card tiny mb-3 muted">
        Powered by MIT <strong>Ghost Creator</strong> workflow (Research → Script → Critic → SEO → SRT → Calendar). Voiceover reuses Vani&apos;s shared <strong>VaniVoiceManager</strong>. Social publishing is manual &amp; approval-gated.
      </div>

      <Section title="1. Topic & Trend Research">
        <div className="card grid gap-2.5">
          <input
            className="input"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic ya niche likho (e.g. Offline AI Apps)"
            aria-label="Marketing topic"
          />
          <div className="flex gap-1.5 flex-wrap">
            {(['hi', 'hinglish', 'en'] as const).map((lang) => (
              <button key={lang} type="button" className="chip" data-active={language === lang} onClick={() => setLanguage(lang)}>
                {lang === 'hi' ? 'Hindi' : lang === 'hinglish' ? 'Hinglish' : 'English'}
              </button>
            ))}
            {(['short-9x16', 'long-16x9'] as const).map((fmt) => (
              <button key={fmt} type="button" className="chip" data-active={format === fmt} onClick={() => setFormat(fmt)}>
                {fmt === 'short-9x16' ? 'Short 9:16' : 'Long 16:9'}
              </button>
            ))}
          </div>
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn" onClick={handleResearch}>
              <Sparkles size={15} /> Research Ideas
            </button>
            <button type="button" className="btn btn-primary" onClick={() => handleCreate()}>
              <FileText size={15} /> Generate Draft &amp; SEO
            </button>
          </div>
          {ideas.length > 0 && (
            <div className="grid gap-1.5">
              {ideas.map((idea) => (
                <button key={idea} type="button" className="chip text-left justify-start" onClick={() => handleCreate(idea)}>
                  {idea}
                </button>
              ))}
            </div>
          )}
        </div>
      </Section>

      {drafts.length > 0 && (
        <Section title="2. Saved Drafts" hint={`${drafts.length} draft(s)`}>
          <div className="flex gap-1.5 flex-wrap">
            {drafts.map((d) => (
              <button key={d.id} type="button" className="chip" data-active={d.id === activeId} onClick={() => setActiveId(d.id)}>
                {d.topic.slice(0, 22)} · {d.critic?.score ?? 0}
              </button>
            ))}
          </div>
        </Section>
      )}

      {active && (
        <>
          <Section title="3. Script Critic & Voiceover" hint={`Stage: ${active.stage} · Score ${active.critic?.score ?? 0}/100`}>
            <div className="card grid gap-2.5">
              <textarea
                className="input min-h-[120px]"
                value={active.fullScript}
                onChange={(e) => {
                  vaniCore.marketing.updateDraftScript(active.id, e.target.value);
                  refresh(active.id);
                }}
                aria-label="Draft script"
              />
              {active.critic && active.critic.notes.length > 0 && (
                <div className="tiny muted">Critic tips: {active.critic.notes.join(' · ')}</div>
              )}
              <div className="flex gap-2 flex-wrap">
                <button type="button" className="btn btn-primary" onClick={() => void handleSpeak()}>
                  <Volume2 size={15} /> Speak Voiceover
                </button>
                <button type="button" className="btn" onClick={() => vaniCore.voice.stop()}>
                  <Square size={14} /> Stop
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => downloadText(`${active.id}.srt`, active.srt, 'text/plain')}
                >
                  <Download size={14} /> Export SRT
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    downloadText(
                      `${active.id}.md`,
                      vaniCore.marketing.exportMarkdown(active),
                      'text/markdown',
                    )
                  }
                >
                  <Download size={14} /> Export MD
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Delete draft"
                  onClick={() => {
                    vaniCore.marketing.deleteDraft(active.id);
                    refresh('');
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          </Section>

          <Section title="4. SEO, Thumbnail Prompt & Calendar">
            <div className="card grid gap-2 tiny">
              <div><strong>SEO Title:</strong> {active.seo?.title}</div>
              <div><strong>Tags:</strong> {active.seo?.hashtags.join(' ')}</div>
              <div><strong>Thumbnail Prompt:</strong> {active.seo?.thumbnailPrompt}</div>
              <div className="flex gap-2 items-center mt-1">
                <Calendar size={14} className="accent shrink-0" />
                <input
                  className="input"
                  type="date"
                  value={scheduleDate || active.scheduledDate}
                  onChange={(e) => {
                    setScheduleDate(e.target.value);
                    vaniCore.marketing.scheduleDraft(active.id, e.target.value);
                    refresh(active.id);
                  }}
                  aria-label="Schedule publish date"
                />
              </div>
              <label className="flex items-start gap-2 cursor-pointer mt-1">
                <input
                  type="checkbox"
                  checked={publishConsent}
                  onChange={(e) => setPublishConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>I reviewed script, subtitles &amp; SEO and approve this draft for manual publishing.</span>
              </label>
              <button type="button" className="btn btn-primary" disabled={!publishConsent} onClick={handleApprove}>
                <CheckCircle2 size={15} /> Approve for Publish
              </button>
            </div>
          </Section>
        </>
      )}

      {notice && (
        <div className="card card-tight tiny mt-2 flex items-center gap-2" role="status">
          <CheckCircle2 size={14} className="accent shrink-0" />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
