import { useMemo, useState } from 'react';
import {
  AlertTriangle, Check, Copy, FileText, Plus, RefreshCw, Send, Share2, Trash2,
} from 'lucide-react';
import { ToolScaffold } from '../Play';
import { useApp } from '../../store/AppStore';
import { VaniAutomation, VaniTools, isNativeAndroid } from '../../lib/native';
import {
  MAX_REPORT_OUTPUT,
  defaultReportTemplates,
  extractPlaceholders,
  makeReportTemplateId,
  missingPlaceholders,
  normalisePhone,
  renderTemplate,
  validateReportTemplate,
  whatsappShareUrl,
  type ReportTemplate,
} from '../../lib/reports';

type PendingAction = 'whatsapp' | 'share';

const NEW_TEMPLATE_BODY = '📢 {title}\n\n{message}\n\n— {sender}';

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through */
  }
  return false;
}

export function ReportsTool() {
  const { data, dispatch } = useApp();
  const native = isNativeAndroid();
  const first = data.reportTemplates[0];

  const [selectedId, setSelectedId] = useState<string>(() => first?.id ?? '');
  const [name, setName] = useState(() => first?.name ?? '');
  const [body, setBody] = useState(() => first?.body ?? '');
  const [isNew, setIsNew] = useState(!first);
  const [values, setValues] = useState<Record<string, string>>({});
  const [phone, setPhone] = useState('');
  const [confirmAction, setConfirmAction] = useState<PendingAction | null>(null);
  const [notice, setNotice] = useState('');
  const [tone, setTone] = useState<'ok' | 'warn'>('ok');
  const [busy, setBusy] = useState(false);

  const placeholders = useMemo(() => extractPlaceholders(body), [body]);
  const rendered = useMemo(() => renderTemplate(body, values), [body, values]);
  const missing = useMemo(() => missingPlaceholders(body, values), [body, values]);
  const cleanPhone = normalisePhone(phone);

  const say = (message: string, nextTone: 'ok' | 'warn' = 'ok') => {
    setNotice(message);
    setTone(nextTone);
  };

  const selectTemplate = (template: ReportTemplate) => {
    setSelectedId(template.id);
    setName(template.name);
    setBody(template.body);
    setIsNew(false);
    setConfirmAction(null);
    setNotice('');
  };

  const startNewTemplate = () => {
    setSelectedId('');
    setName('');
    setBody(NEW_TEMPLATE_BODY);
    setIsNew(true);
    setConfirmAction(null);
    setNotice('');
  };

  const saveTemplate = () => {
    const err = validateReportTemplate(name, body);
    if (err) {
      say(err, 'warn');
      return;
    }
    const id = isNew || !selectedId ? makeReportTemplateId() : selectedId;
    const existing = data.reportTemplates.find((tpl) => tpl.id === id);
    const template: ReportTemplate = {
      id,
      name: name.trim(),
      body: body.trim(),
      updatedAt: Date.now(),
      builtIn: existing?.builtIn ?? false,
    };
    dispatch({ type: 'SAVE_REPORT_TEMPLATE', template });
    setSelectedId(id);
    setName(template.name);
    setBody(template.body);
    setIsNew(false);
    setConfirmAction(null);
    say(`Template “${template.name}” save ho gaya — sirf is device par.`);
  };

  const deleteTemplate = () => {
    if (!selectedId) return;
    const removedName = name.trim() || 'Template';
    const remaining = data.reportTemplates.filter((tpl) => tpl.id !== selectedId);
    dispatch({ type: 'DELETE_REPORT_TEMPLATE', id: selectedId });
    setConfirmAction(null);
    if (remaining[0]) {
      selectTemplate(remaining[0]);
    } else {
      setSelectedId('');
      setName('');
      setBody('');
      setIsNew(true);
    }
    say(`“${removedName}” delete ho gaya.`);
  };

  const resetDefaults = () => {
    const defaults = defaultReportTemplates();
    dispatch({ type: 'RESET_REPORT_TEMPLATES' });
    if (defaults[0]) selectTemplate(defaults[0]);
    setConfirmAction(null);
    say('Default templates wapas aa gaye.');
  };

  const askAction = (action: PendingAction) => {
    if (!body.trim()) {
      say('Pehle template ka message body likho.', 'warn');
      return;
    }
    if (!rendered.trim()) {
      say('Message khaali hai — kuch likho.', 'warn');
      return;
    }
    setNotice('');
    setConfirmAction(action);
  };

  const runWhatsApp = async () => {
    if (busy) return;
    setBusy(true);
    setConfirmAction(null);
    const url = whatsappShareUrl(rendered, phone);
    try {
      if (native) {
        await VaniTools.openUrl({ url });
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      say('WhatsApp khul gaya — message pre-filled hai. Send dabana tumhari zimmedari hai.');
    } catch (err) {
      say(err instanceof Error ? err.message : 'WhatsApp open nahi ho paya.', 'warn');
    } finally {
      setBusy(false);
    }
  };

  const runShare = async () => {
    if (busy) return;
    setBusy(true);
    setConfirmAction(null);
    const title = name.trim() || 'Group report';
    try {
      if (native) {
        await VaniAutomation.shareText({ text: rendered, title });
        say('Share sheet khul gaya — wahan app choose karke bhejo.');
      } else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ text: rendered, title });
        say('Share sheet khul gaya.');
      } else if (await copyToClipboard(rendered)) {
        say('Share sheet is browser me nahi hai — final message clipboard me copy ho gaya.');
      } else {
        say('Share is device par available nahi — message manually copy karo.', 'warn');
      }
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      say(aborted ? 'Share cancel ho gaya.' : err instanceof Error ? err.message : 'Share nahi ho paya.', aborted ? 'ok' : 'warn');
    } finally {
      setBusy(false);
    }
  };

  const copyRendered = async () => {
    if (!rendered.trim()) {
      say('Copy karne ke liye pehle message likho.', 'warn');
      return;
    }
    if (await copyToClipboard(rendered.slice(0, MAX_REPORT_OUTPUT))) {
      say('Final message clipboard me copy ho gaya.');
    } else {
      say('Clipboard available nahi — preview se manually copy karo.', 'warn');
    }
  };

  return (
    <ToolScaffold title="Group Reports" icon={<FileText size={17} />}>
      <div className="card mb-3">
        <div className="eyebrow">Saved templates</div>
        <div className="flex gap-2 flex-wrap mt-2">
          {data.reportTemplates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              className="chip"
              data-active={tpl.id === selectedId}
              aria-pressed={tpl.id === selectedId}
              onClick={() => selectTemplate(tpl)}
            >
              {tpl.name}
            </button>
          ))}
          <button type="button" className="chip" onClick={startNewTemplate}>
            <Plus size={12} /> Naya template
          </button>
        </div>
        {data.reportTemplates.length === 0 && (
          <p className="tiny muted mt-2">Koi template saved nahi hai — “Naya template” ya “Default wapas lao” use karo.</p>
        )}
      </div>

      <div className="card mb-3 grid gap-2.5">
        <div className="eyebrow">{isNew ? 'Naya template' : 'Template edit karo'}</div>
        <label className="grid gap-1.5">
          <span className="tiny font-semibold">Template ka naam</span>
          <input
            className="input"
            value={name}
            maxLength={60}
            placeholder="Jaise: Daily Update"
            aria-label="Template ka naam"
            onChange={(e) => {
              setName(e.target.value);
              setConfirmAction(null);
            }}
          />
        </label>
        <label className="grid gap-1.5">
          <span className="tiny font-semibold">Message body — {'{placeholder}'} use karo</span>
          <textarea
            className="textarea"
            rows={5}
            value={body}
            maxLength={2000}
            placeholder={'📢 {title}\n\n{message}\n\n— {sender}'}
            aria-label="Template ka body"
            onChange={(e) => {
              setBody(e.target.value);
              setConfirmAction(null);
            }}
          />
        </label>
        <div className="tiny muted" data-testid="report-placeholders">
          {placeholders.length > 0
            ? <>Placeholders: {placeholders.map((key) => <code key={key} className="report-token">{`{${key}}`}</code>)}</>
            : <>Koi placeholder nahi — body me <code className="report-token">{'{naam}'}</code> likh ke add karo.</>}
        </div>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary btn-sm" onClick={saveTemplate}>
            <Check size={14} /> Template save karo
          </button>
          {selectedId && (
            <button type="button" className="btn btn-danger btn-sm" onClick={deleteTemplate}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={resetDefaults}>
            <RefreshCw size={14} /> Default templates wapas lao
          </button>
        </div>
      </div>

      <div className="card mb-3 grid gap-2.5">
        <div className="eyebrow">Values bharo</div>
        {placeholders.length === 0 ? (
          <p className="tiny muted">Placeholder add karte hi yahan unki values ke box dikhenge.</p>
        ) : (
          placeholders.map((key) => (
            <label key={key} className="grid gap-1.5">
              <span className="tiny font-semibold">{key}</span>
              <input
                className="input"
                value={values[key] ?? ''}
                placeholder={`{${key}}`}
                aria-label={`Value ${key}`}
                onChange={(e) => {
                  const next = e.target.value;
                  setValues((prev) => ({ ...prev, [key]: next }));
                  setConfirmAction(null);
                }}
              />
            </label>
          ))
        )}
        {placeholders.length > 0 && missing.length > 0 && (
          <p className="tiny flex items-start gap-1.5" style={{ color: 'var(--warn)' }} data-testid="report-missing">
            <AlertTriangle size={13} style={{ flex: 'none', marginTop: 2 }} />
            <span>Khaali placeholders: {missing.map((key) => `{${key}}`).join(', ')} — preview me waise hi dikhenge.</span>
          </p>
        )}
      </div>

      <div className="card mb-3">
        <div className="eyebrow">Live preview</div>
        <pre className="report-preview" data-testid="report-preview">{rendered || 'Preview yahan dikhega…'}</pre>
      </div>

      <div className="card mb-3 grid gap-2.5">
        <label className="grid gap-1.5">
          <span className="tiny font-semibold">WhatsApp number (optional)</span>
          <input
            className="input"
            value={phone}
            inputMode="tel"
            placeholder="91XXXXXXXXXX — country code ke saath"
            aria-label="WhatsApp number"
            onChange={(e) => {
              setPhone(e.target.value);
              setConfirmAction(null);
            }}
          />
          <span className="tiny muted">
            {cleanPhone ? `Recipient: +${cleanPhone}` : 'Khaali chhodo to WhatsApp me tum khud group/chat choose karoge.'}
          </span>
        </label>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => askAction('whatsapp')}>
            <Send size={14} /> WhatsApp par bhejo
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => askAction('share')}>
            <Share2 size={14} /> Share karo
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void copyRendered()}>
            <Copy size={14} /> Copy karo
          </button>
        </div>

        {confirmAction && (
          <div className="report-confirm" role="alertdialog" aria-label="Bhejne se pehle confirm karo" data-testid="report-confirm">
            <div className="font-bold text-[0.92rem]">
              {confirmAction === 'whatsapp' ? 'Confirm karo — WhatsApp khulega' : 'Confirm karo — share sheet khulega'}
            </div>
            <p className="tiny muted">
              Vani khud message send nahi karti. Niche exact final text hai jo pre-filled jayega — bhejne se pehle padh lo.
            </p>
            <pre className="report-preview">{rendered}</pre>
            <p className="tiny">
              Recipient: {confirmAction === 'whatsapp'
                ? (cleanPhone ? `+${cleanPhone}` : 'WhatsApp me tum khud chat choose karoge')
                : (native ? 'Android share sheet' : 'Browser share / clipboard')}
            </p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-sm flex-1" onClick={() => setConfirmAction(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm flex-1"
                onClick={() => { if (confirmAction === 'whatsapp') void runWhatsApp(); else void runShare(); }}
              >
                {confirmAction === 'whatsapp' ? 'Haan, WhatsApp kholo' : 'Haan, share karo'}
              </button>
            </div>
          </div>
        )}

        {notice && (
          <div className="tiny" role="status" style={{ color: tone === 'warn' ? 'var(--warn)' : 'var(--ok)' }}>
            {notice}
          </div>
        )}
      </div>

      <p className="tiny muted">
        Templates sirf is device par save hote hain. Placeholder format <code className="report-token">{'{naam}'}</code> hai. WhatsApp ya share sheet sirf
        tumhare confirm karne ke baad khulta hai — Vani background se kuch bhejti nahi.
      </p>
    </ToolScaffold>
  );
}
