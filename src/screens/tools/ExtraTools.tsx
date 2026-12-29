import { useRef, useState } from 'react';
import { BookOpen, Camera, FileText, Languages, Plus, Save, Search, Send, Trash2 } from 'lucide-react';
import { ToolScaffold } from '../Play';
import { useApp } from '../../store/AppStore';
import { makeId } from '../../store/state';
import { runChat } from '../../lib/ai/agent';
import { PROVIDER_LABELS, resolveModel } from '../../lib/ai/catalog';
import { getTransport } from '../../lib/ai/transport';
import { addDocument, loadRagStore, saveRagStore } from '../../lib/rag/engine';

/* ─────────────────────────── Translate Tool ─────────────────────────── */

const PHRASEBOOK = [
  { en: 'How are you?', hi: 'आप कैसे हैं?', hinglish: 'Aap kaise ho?' },
  { en: 'Please wait a moment.', hi: 'कृपया थोड़ा इंतजार करें।', hinglish: 'Thoda ruk jao please.' },
  { en: 'Thank you very much.', hi: 'बहुत धन्यवाद।', hinglish: 'Bahut shukriya.' },
  { en: 'Where is the station?', hi: 'स्टेशन कहाँ है?', hinglish: 'Station kahan hai?' },
  { en: 'Call me later.', hi: 'मुझे बाद में कॉल करें।', hinglish: 'Mujhe baad me call karna.' },
];

export function TranslateTool() {
  const { data } = useApp();
  const [text, setText] = useState('');
  const [target, setTarget] = useState<'Hindi (Devanagari)' | 'Hinglish' | 'English'>('Hindi (Devanagari)');
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);

  const translate = async () => {
    const clean = text.trim();
    if (!clean) return;
    const provider = data.settings.provider;
    const key = (data.secrets[provider] ?? '').trim();
    if (!key) {
      setOut(`Live AI translation ke liye Settings → Brain me ${PROVIDER_LABELS[provider]} key add karo. Neeche offline phrasebook ready hai.`);
      return;
    }
    setBusy(true);
    setOut('');
    try {
      const res = await runChat({
        provider,
        key,
        model: resolveModel(data.settings.models, provider),
        messages: [{ role: 'user', text: `Translate naturally into ${target}. Output only the translation:\n\n${clean}` }],
        system: 'You are a precise translator for Hindi, Hinglish, and English.',
        stream: false,
      });
      setOut(res.text);
    } catch (err) {
      setOut(err instanceof Error ? err.message : 'Translation fail hua.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ToolScaffold title="Translate" icon={<Languages size={17} />}>
      <div className="card grid gap-2.5">
        <div className="flex gap-2 flex-wrap">
          {(['Hindi (Devanagari)', 'Hinglish', 'English'] as const).map((t) => (
            <button key={t} type="button" className="chip" data-active={target === t} onClick={() => setTarget(t)}>
              {t}
            </button>
          ))}
        </div>
        <textarea className="input" rows={4} placeholder="Text likho ya paste karo…" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !text.trim()} onClick={() => void translate()}>
          <Send size={14} /> {busy ? 'Translating…' : `Translate to ${target}`}
        </button>
        {out && <div className="card card-tight text-[0.9rem] whitespace-pre-wrap">{out}</div>}
      </div>

      <div className="mt-4 grid gap-2">
        <div className="tiny px-1 font-semibold">Offline phrasebook</div>
        {PHRASEBOOK.map((p) => (
          <div key={p.en} className="card card-tight text-[0.84rem]">
            <div className="font-semibold">{p.en}</div>
            <div className="mt-0.5">{p.hi}</div>
            <div className="tiny mt-0.5">{p.hinglish}</div>
          </div>
        ))}
      </div>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Camera & OCR Tool ─────────────────────────── */

export function OcrTool() {
  const { data } = useApp();
  const [preview, setPreview] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [fileName, setFileName] = useState<string>('scan.jpg');
  const [result, setResult] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const onPick = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type || 'image/jpeg');
    setResult('');
    const reader = new FileReader();
    reader.onload = () => setPreview(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  };

  const extract = async () => {
    if (!preview) return;
    const key = (data.secrets.gemini ?? '').trim();
    if (!key) {
      setResult('Vision OCR ke liye Settings → Brain me apni Google Gemini API key add karo (image sirf tumhare selected provider par bheji jaati hai).');
      return;
    }
    const base64 = preview.includes(',') ? preview.split(',')[1] : preview;
    const model = resolveModel(data.settings.models, 'gemini');
    setBusy(true);
    setResult('');
    try {
      const transport = getTransport();
      const res = await transport.request({
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model.replace(/^models\//, ''))}:generateContent`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: 'Extract all readable text accurately from this image (preserve Hindi/English lines). If no text is visible, say so honestly.' },
              { inline_data: { mime_type: mimeType, data: base64 } },
            ],
          }],
        }),
        timeoutMs: 30_000,
      });
      if (res.status >= 400) {
        setResult(`OCR request failed (HTTP ${res.status}). Key/model check karo.`);
        return;
      }
      const parsed = JSON.parse(res.body) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = parsed.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
      setResult(text || 'Is image me readable text nahi mila.');
    } catch (err) {
      setResult(err instanceof Error ? err.message : 'OCR error.');
    } finally {
      setBusy(false);
    }
  };

  const saveToRag = () => {
    if (!result.trim()) return;
    const next = addDocument(loadRagStore(), { name: `OCR: ${fileName}`, text: result.trim(), sourceType: 'note' });
    saveRagStore(next);
    setResult((r) => `${r}\n\n✓ Knowledge Base (RAG) me save ho gaya.`);
  };

  return (
    <ToolScaffold title="Camera & OCR" icon={<Camera size={17} />}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          onPick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div className="card grid gap-3">
        <p className="sub">Photo lo ya gallery se chuno — Gemini BYOK vision se text extract karke seedha RAG Knowledge Base me save kar sakte ho.</p>
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => inputRef.current?.click()}>
            <Camera size={14} /> Photo / Gallery
          </button>
          <button type="button" className="btn btn-sm" disabled={!preview || busy} onClick={() => void extract()}>
            {busy ? 'Scanning…' : 'Extract Text'}
          </button>
          {result && (
            <button type="button" className="btn btn-sm" onClick={saveToRag}>
              <BookOpen size={14} /> Save to RAG
            </button>
          )}
        </div>
        {preview && (
          <img
            src={preview}
            alt="OCR preview"
            style={{ width: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 12, background: 'var(--surface-2)' }}
          />
        )}
        {result && (
          <pre className="card card-tight text-[0.82rem] whitespace-pre-wrap break-words" style={{ fontFamily: 'var(--font-mono)' }}>
            {result}
          </pre>
        )}
      </div>
    </ToolScaffold>
  );
}

/* ─────────────────────────── Files & Notes Tool ─────────────────────────── */

export function FilesTool() {
  const { data, dispatch } = useApp();
  const [search, setSearch] = useState('');
  const [activeId, setActiveId] = useState<string | null>(data.localFiles[0]?.id ?? null);
  const [name, setName] = useState(data.localFiles[0]?.name ?? '');
  const [content, setContent] = useState(data.localFiles[0]?.content ?? '');
  const [notice, setNotice] = useState('');

  const filtered = data.localFiles.filter((f) => {
    const q = search.trim().toLowerCase();
    return !q || f.name.toLowerCase().includes(q) || f.content.toLowerCase().includes(q);
  });

  const selectFile = (id: string) => {
    const found = data.localFiles.find((f) => f.id === id);
    if (!found) return;
    setActiveId(found.id);
    setName(found.name);
    setContent(found.content);
    setNotice('');
  };

  const newFile = () => {
    setActiveId(null);
    setName(`note-${data.localFiles.length + 1}.md`);
    setContent('');
    setNotice('');
  };

  const save = () => {
    if (!name.trim()) return;
    const id = activeId ?? makeId('file');
    dispatch({
      type: 'SAVE_LOCAL_FILE',
      file: { id, name: name.trim(), content, updatedAt: Date.now() },
    });
    setActiveId(id);
    setNotice(`Saved locally: ${name.trim()}`);
  };

  const sendToRag = () => {
    if (!content.trim()) return;
    const next = addDocument(loadRagStore(), { name: name.trim() || 'note.md', text: content, sourceType: 'file' });
    saveRagStore(next);
    setNotice(`Indexed in RAG Knowledge Base: ${name.trim()}`);
  };

  return (
    <ToolScaffold title="Files & Notes" icon={<FileText size={17} />}>
      <div className="relative mb-2.5">
        <Search size={16} className="muted" style={{ position: 'absolute', left: 13, top: 14 }} />
        <input className="input" style={{ paddingLeft: 38 }} placeholder="Files search karo…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-2">
        <button type="button" className="btn btn-sm shrink-0" onClick={newFile}><Plus size={14} /> New</button>
        {filtered.map((f) => (
          <button key={f.id} type="button" className="chip shrink-0" data-active={activeId === f.id} onClick={() => selectFile(f.id)}>
            {f.name}
          </button>
        ))}
      </div>

      <div className="card grid gap-2.5">
        <input className="input" placeholder="Filename (e.g. notes.md)" value={name} onChange={(e) => setName(e.target.value)} />
        <textarea className="input" rows={8} placeholder="Offline markdown note…" value={content} onChange={(e) => setContent(e.target.value)} style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }} />
        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary btn-sm" onClick={save}><Save size={14} /> Save</button>
          <button type="button" className="btn btn-sm" onClick={sendToRag}><BookOpen size={14} /> Index in RAG</button>
          {activeId && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                dispatch({ type: 'DELETE_LOCAL_FILE', id: activeId });
                newFile();
                setNotice('Note delete ho gaya.');
              }}
            >
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
        {notice && <div className="tiny accent">{notice}</div>}
      </div>
    </ToolScaffold>
  );
}
