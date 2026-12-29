import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen, CheckCircle2, FileText, Pause, Play, Square, Timer, Trash2,
} from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { makeId } from '../../store/state';
import { Section } from '../../ui/kit';
import { addDocument, loadRagStore, saveRagStore } from '../../lib/rag/engine';
import {
  DEFAULT_STUDY_MIN,
  SESSION_KEY as STUDY_SESSION_KEY,
  STUDY_MAX_MINUTES,
  STUDY_MIN_MINUTES,
  STUDY_PRESETS,
  createStudySession,
  finishStudySession,
  focusedMs,
  formatStudyClock,
  formatStudyDuration,
  normaliseStudyMinutes,
  parseStudySessionValue,
  pauseStudySession,
  remainingMs,
  resumeStudySession,
  studySummaryText,
  totalsFromLog,
  type StudyLogEntry,
} from '../../lib/study';
import { SettingsPageShell } from './Page';

/**
 * Real Study Mode timer: persisted countdown session, pause/resume, early finish, completion
 * summary, and optional notes that can be saved to local files or indexed in the RAG store.
 */
export function StudyModePage() {
  const { data, dispatch, setFlag, setValue } = useApp();
  const session = useMemo(() => parseStudySessionValue(data.values[STUDY_SESSION_KEY]), [data.values]);
  const storedMinutes = Number(data.values['study.sessionMin']);

  const [minutes, setMinutes] = useState<number>(() =>
    Number.isFinite(storedMinutes) && storedMinutes > 0 ? normaliseStudyMinutes(storedMinutes) : DEFAULT_STUDY_MIN,
  );
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [finishRecord, setFinishRecord] = useState<StudyLogEntry | null>(null);
  const [note, setNote] = useState('');
  const finalizedRef = useRef('');

  const remaining = session ? remainingMs(session, now) : 0;
  const focused = session ? focusedMs(session, now) : 0;
  const plannedMs = session ? session.plannedSec * 1000 : 0;
  const progress = session && plannedMs > 0 ? Math.min(100, Math.max(0, 100 - (remaining / plannedMs) * 100)) : 0;

  // Tick while the session is running. `now` drives the countdown text and progress bar.
  useEffect(() => {
    if (!session || session.status !== 'running') return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [session?.id, session?.status, session?.endsAt]);

  // Close the session exactly once when the countdown reaches zero (also on reopen after it ended).
  useEffect(() => {
    if (!session || remaining > 0) return;
    const key = `${session.id}:done`;
    if (finalizedRef.current === key) return;
    finalizedRef.current = key;
    const entry = finishStudySession(session, Date.now(), true);
    dispatch({ type: 'ADD_STUDY_LOG', entry });
    setValue(STUDY_SESSION_KEY, '');
    setFlag('safety.studyMode', false);
    setFinishRecord(entry);
    setConfirmEnd(false);
    setNote('');
    setNow(Date.now());
  }, [session, remaining, dispatch, setValue, setFlag]);

  const startSession = () => {
    if (session) return;
    const chosen = normaliseStudyMinutes(minutes);
    const next = createStudySession(chosen, Date.now());
    finalizedRef.current = '';
    setMinutes(chosen);
    setFinishRecord(null);
    setNote('');
    setConfirmEnd(false);
    setNotice(`Session shuru — ${chosen} minute ka focus timer chal raha hai.`);
    setNow(Date.now());
    setValue('study.sessionMin', chosen);
    setValue(STUDY_SESSION_KEY, JSON.stringify(next));
    setFlag('safety.studyMode', true);
  };

  const pauseSession = () => {
    if (!session || session.status !== 'running') return;
    const paused = pauseStudySession(session, Date.now());
    if (paused === session) return;
    setNow(Date.now());
    setValue(STUDY_SESSION_KEY, JSON.stringify(paused));
    setNotice('Session paused — Resume dabane par wahi se countdown chalega.');
  };

  const resumeSession = () => {
    if (!session || session.status !== 'paused') return;
    const resumed = resumeStudySession(session, Date.now());
    setNow(Date.now());
    setValue(STUDY_SESSION_KEY, JSON.stringify(resumed));
    setNotice('Session resume ho gaya — countdown phir se chal raha hai.');
  };

  const endEarly = () => {
    if (!session) return;
    const entry = finishStudySession(session, Date.now(), false);
    dispatch({ type: 'ADD_STUDY_LOG', entry });
    setValue(STUDY_SESSION_KEY, '');
    setFlag('safety.studyMode', false);
    finalizedRef.current = `${session.id}:done`;
    setFinishRecord(entry);
    setConfirmEnd(false);
    setNote('');
    setNow(Date.now());
    setNotice('Session early khatam — jitna focus hua wo history me save ho gaya.');
  };

  const buildRecordText = (entry: StudyLogEntry): string => {
    const lines = [
      studySummaryText(entry),
      `Started: ${new Date(entry.startedAt).toLocaleString()}`,
      `Ended: ${new Date(entry.endedAt).toLocaleString()}`,
      `Focused: ${formatStudyDuration(entry.focusedMs)} of ${formatStudyDuration(entry.plannedSec * 1000)}`,
      `Pauses: ${entry.pauses}`,
    ];
    if (note.trim()) lines.push('', 'Note:', note.trim());
    return lines.join('\n');
  };

  const saveNote = () => {
    if (!finishRecord) return;
    const count = data.localFiles.filter((file) => file.name.startsWith('study-note-')).length + 1;
    const fileName = `study-note-${count}.md`;
    dispatch({
      type: 'SAVE_LOCAL_FILE',
      file: { id: makeId('file'), name: fileName, content: buildRecordText(finishRecord), updatedAt: Date.now() },
    });
    setNotice(`Note save ho gaya: ${fileName}`);
  };

  const indexInRag = () => {
    if (!finishRecord) return;
    const text = `Study Mode session\n${buildRecordText(finishRecord)}`;
    const next = addDocument(loadRagStore(), { name: `study-${finishRecord.id}.md`, text, sourceType: 'file' });
    saveRagStore(next);
    setNotice('Session summary aur note RAG Knowledge Base me index ho gaye.');
  };

  const totals = useMemo(() => totalsFromLog(data.studyLog), [data.studyLog]);
  const summaryToShow = finishRecord;

  return (
    <SettingsPageShell title="Study Mode">
      <div className="card flex items-start gap-3" style={{ background: 'linear-gradient(150deg, var(--accent-soft), transparent 75%)' }}>
        <span className="w-10 h-10 rounded-xl grid place-items-center shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
          <Timer size={19} />
        </span>
        <div className="min-w-0">
          <div className="font-bold text-[0.95rem]">Asli Study Mode timer — countdown, pause/resume aur session summary</div>
          <p className="sub mt-1">
            Timer app band hone par bhi yaad rehta hai. Session khatam hone par summary banti hai; chaho to note likh kar local file ya RAG Knowledge Base me
            save kar sakte ho. Focus session ke dauran Vani ka Study Mode flag ON rehta hai.
          </p>
        </div>
      </div>

      {notice && (
        <div className="card card-tight mt-3 tiny" role="status" data-testid="study-notice">
          {notice}
        </div>
      )}

      {session ? (
        <Section title="Chal raha session">
          <div className="card grid gap-3" data-testid="study-active">
            <div className="flex items-center justify-between gap-2">
              <span className={session.status === 'paused' ? 'pill pill-warn' : 'pill pill-ok'}>
                {session.status === 'paused' ? 'Paused' : 'Running'}
              </span>
              <span className="tiny muted">{Math.round(session.plannedSec / 60)} min planned</span>
            </div>

            <div className="text-center py-2">
              <div className="study-clock" data-testid="study-clock" aria-live="polite">
                {formatStudyClock(remaining)}
              </div>
              <div className="tiny muted mt-1">
                Focused {formatStudyDuration(focused)} · {session.pauses} pause{session.pauses === 1 ? '' : 's'}
              </div>
            </div>

            <div className="study-progress" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>

            <div className="flex gap-2 flex-wrap">
              {session.status === 'running' ? (
                <button type="button" className="btn btn-primary flex-1" onClick={pauseSession}>
                  <Pause size={15} /> Pause
                </button>
              ) : (
                <button type="button" className="btn btn-primary flex-1" onClick={resumeSession}>
                  <Play size={15} /> Resume
                </button>
              )}
              {!confirmEnd && (
                <button type="button" className="btn btn-danger" onClick={() => setConfirmEnd(true)}>
                  <Square size={14} /> Early khatam karo
                </button>
              )}
            </div>

            {confirmEnd && (
              <div className="grid gap-2">
                <p className="tiny" style={{ color: 'var(--danger)' }}>
                  Pakka? Abhi tak ka focus history me save ho jayega, baaki time count nahi hoga.
                </p>
                <div className="flex gap-2">
                  <button type="button" className="btn flex-1" onClick={() => setConfirmEnd(false)}>Rehne do</button>
                  <button type="button" className="btn btn-danger flex-1" onClick={endEarly}>Haan, khatam karo</button>
                </div>
              </div>
            )}
          </div>
        </Section>
      ) : (
        <Section title="Naya session" hint="Timer kholne ke baad bhi chalta rahega — wapas aane par wahi countdown milega.">
          <div className="card grid gap-3">
            <div className="flex gap-2 flex-wrap" role="group" aria-label="Session length">
              {STUDY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="chip"
                  data-active={minutes === preset}
                  aria-pressed={minutes === preset}
                  onClick={() => {
                    setMinutes(preset);
                    setNotice('');
                  }}
                >
                  {preset} min
                </button>
              ))}
            </div>
            <label className="grid gap-1.5">
              <span className="tiny font-semibold">Custom minutes ({STUDY_MIN_MINUTES}–{STUDY_MAX_MINUTES})</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min={STUDY_MIN_MINUTES}
                max={STUDY_MAX_MINUTES}
                value={minutes}
                aria-label="Custom minutes"
                onChange={(e) => {
                  const num = Number(e.target.value);
                  setMinutes(Number.isFinite(num) && num > 0 ? Math.min(STUDY_MAX_MINUTES, Math.round(num)) : STUDY_MIN_MINUTES);
                }}
              />
            </label>
            <button type="button" className="btn btn-primary" onClick={startSession}>
              <Play size={15} /> Session shuru karo ({normaliseStudyMinutes(minutes)} min)
            </button>
            <p className="tiny muted">
              Session start hote hi Vani ka Study Mode flag ON ho jaata hai aur khatam hote hi OFF. Ye timer Android notifications block nahi karta — wo
              system settings se alag se control hota hai.
            </p>
          </div>
        </Section>
      )}

      {summaryToShow && (
        <Section title="Session summary">
          <div className="card grid gap-2.5" data-testid="study-summary">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[0.95rem]">
                <CheckCircle2 size={17} style={{ color: summaryToShow.completed ? 'var(--ok)' : 'var(--warn)' }} />
                {summaryToShow.completed ? 'Session complete' : 'Session early khatam'}
              </div>
              <span className={summaryToShow.completed ? 'pill pill-ok' : 'pill pill-warn'}>
                {formatStudyDuration(summaryToShow.focusedMs)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 tiny">
              <div className="card card-tight">
                <div className="muted">Planned</div>
                <div className="font-semibold mt-0.5">{formatStudyDuration(summaryToShow.plannedSec * 1000)}</div>
              </div>
              <div className="card card-tight">
                <div className="muted">Focused</div>
                <div className="font-semibold mt-0.5">{formatStudyDuration(summaryToShow.focusedMs)}</div>
              </div>
              <div className="card card-tight">
                <div className="muted">Pauses</div>
                <div className="font-semibold mt-0.5">{summaryToShow.pauses}</div>
              </div>
              <div className="card card-tight">
                <div className="muted">Paused time</div>
                <div className="font-semibold mt-0.5">{formatStudyDuration(summaryToShow.pausedMs)}</div>
              </div>
              <div className="card card-tight">
                <div className="muted">Started</div>
                <div className="font-semibold mt-0.5">{new Date(summaryToShow.startedAt).toLocaleTimeString()}</div>
              </div>
              <div className="card card-tight">
                <div className="muted">Ended</div>
                <div className="font-semibold mt-0.5">{new Date(summaryToShow.endedAt).toLocaleTimeString()}</div>
              </div>
            </div>

            {finishRecord && (
              <>
                <label className="grid gap-1.5">
                  <span className="tiny font-semibold">Session note (optional)</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={note}
                    placeholder="Aaj kya padha, kahan atka, next target…"
                    aria-label="Session note"
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <div className="flex gap-2 flex-wrap">
                  <button type="button" className="btn btn-sm" onClick={saveNote}>
                    <FileText size={14} /> Note save karo
                  </button>
                  <button type="button" className="btn btn-sm" onClick={indexInRag}>
                    <BookOpen size={14} /> RAG me index karo
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => { setFinishRecord(null); setNote(''); setNotice(''); }}>
                    Naya session shuru karo
                  </button>
                </div>
              </>
            )}
          </div>
        </Section>
      )}

      {data.studyLog.length > 0 && (
        <Section
          title="Recent sessions"
          hint={`${totals.sessions} sessions · ${totals.completed} complete · ${formatStudyDuration(totals.focusedMs)} total focus`}
          action={(
            <button type="button" className="btn btn-sm" onClick={() => { dispatch({ type: 'CLEAR_STUDY_LOG' }); setNotice('Session history saaf ho gayi.'); }}>
              <Trash2 size={13} /> Clear
            </button>
          )}
        >
          <div className="list">
            {data.studyLog.slice(0, 5).map((entry) => (
              <div key={entry.id} className="list-row">
                <span className="row-icon"><Timer size={16} /></span>
                <span className="row-body">
                  <span className="row-title">{entry.completed ? 'Complete session' : 'Early ended'}</span>
                  <span className="row-sub">{studySummaryText(entry)}</span>
                </span>
                <span className={entry.completed ? 'pill pill-ok' : 'pill pill-warn'}>{formatStudyClock(entry.focusedMs)}</span>
              </div>
            ))}
          </div>
        </Section>
      )}

    </SettingsPageShell>
  );
}
