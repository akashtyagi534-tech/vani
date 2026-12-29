import { useMemo, useRef, useState } from 'react';
import {
  BookOpen, Check, CheckCircle2, Download, ExternalLink, FileText, GitBranch, Package, Play, Plus, RefreshCw,
  Search, ShieldCheck, Sparkles, Trash2, Upload, X,
} from 'lucide-react';
import { useApp } from '../../store/AppStore';
import { makeId, type UpgradeProposal } from '../../store/state';
import { Section, Sheet, Toggle } from '../../ui/kit';
import { SettingsPageShell } from './Page';
import { BUNDLED_SKILLS, SKILLS_CATALOG_REPO } from '../../lib/skills/catalog';
import { checkCatalogUpdates, filterSkills } from '../../lib/skills/engine';
import { SKILL_CATEGORIES, type SkillCategory, type SkillEntry, type SkillUpdateCheckResult } from '../../lib/skills/types';
import { BUILTIN_PLUGINS, runPluginTool } from '../../lib/plugins';
import type { PluginManifest } from '../../lib/plugins/types';
import { extractTextFromDocxBytes } from '../../lib/rag/docx';
import {
  addDocument, createEmptyRagStore, extractTextFromPdfBytes, loadRagStore, removeDocument, saveRagStore, searchRag,
  type RagStore,
} from '../../lib/rag/engine';
import { OWNED_SOURCES, SKIPPED_SOURCES, checkRuntimeIndependence } from '../../lib/sources/manifest';
import { getTransport } from '../../lib/ai/transport';
import { isNativeAndroid } from '../../lib/native';

/* ─────────────────────────── Skills Marketplace ─────────────────────────── */

export function SkillsMarketplacePage() {
  const { data, dispatch } = useApp();
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState<'all' | SkillCategory>('all');
  const [viewing, setViewing] = useState<SkillEntry | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkRes, setCheckRes] = useState<SkillUpdateCheckResult | null>(null);

  const list = useMemo(() => filterSkills({ query, category: cat }), [query, cat]);
  const installedCount = Object.keys(data.installedSkills).length;
  const enabledCount = Object.values(data.installedSkills).filter((s) => s.enabled).length;

  const runCheck = async () => {
    setChecking(true);
    setCheckRes(null);
    const res = await checkCatalogUpdates(data.installedSkills, getTransport());
    setCheckRes(res);
    setChecking(false);
  };

  return (
    <SettingsPageShell
      title="Skills Marketplace"
      right={
        <button type="button" className="icon-btn" onClick={() => void runCheck()} aria-label="Check own catalog updates" disabled={checking}>
          <RefreshCw size={17} className={checking ? 'animate-spin' : ''} />
        </button>
      }
    >
      <div className="card mb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="font-bold text-[0.95rem]">Local Offline Catalog</div>
            <div className="tiny mt-0.5">
              {BUNDLED_SKILLS.length} bundled · {installedCount} installed · {enabledCount} enabled (MIT)
            </div>
          </div>
          <span className="pill pill-ok">Offline-first</span>
        </div>
        <div className="tiny mt-2 break-all">
          Owned mirror: <span className="font-mono">{SKILLS_CATALOG_REPO}</span>
        </div>
        <div className="tiny mt-1">
          Optional check kabhi local skills ko auto-overwrite nahi karta — sirf diff dikhata hai.
        </div>
      </div>

      {checkRes && (
        <div className="card card-tight mb-3" style={{ borderColor: checkRes.ok ? 'var(--ok)' : 'var(--warn)' }}>
          {checkRes.ok ? (
            <div className="text-[0.84rem]">
              <div className="font-semibold">Catalog check complete ({checkRes.updated || 'latest'})</div>
              <div className="tiny mt-0.5">
                {checkRes.updates.length} updates available · {checkRes.newSkills.length} new skills on your repo.
              </div>
            </div>
          ) : (
            <div className="tiny" style={{ color: 'var(--warn)' }}>{checkRes.error}</div>
          )}
        </div>
      )}

      <div className="relative mb-3">
        <Search size={16} className="muted" style={{ position: 'absolute', left: 13, top: 14 }} />
        <input
          className="input"
          style={{ paddingLeft: 38 }}
          placeholder="Skills search karo (briefing, whatsapp, study…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2 mb-2">
        {SKILL_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            className="chip shrink-0"
            data-active={cat === c.id}
            onClick={() => setCat(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid gap-2.5">
        {list.map((s) => {
          const inst = data.installedSkills[s.name];
          return (
            <div key={s.name} className="card card-tight">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[0.94rem] flex items-center gap-2 flex-wrap">
                    <span>{s.title}</span>
                    <span className="pill">v{s.version}</span>
                    <span className="pill">{s.category}</span>
                  </div>
                  <p className="sub mt-1">{s.description}</p>
                  <div className="tiny font-mono mt-1.5">
                    {s.name} · sha256 {s.sha256.slice(0, 10)}…
                    {s.permissions.length > 0 ? ` · perms: ${s.permissions.join(', ')}` : ' · perms: none'}
                  </div>
                </div>
                {inst && (
                  <Toggle
                    on={inst.enabled}
                    label={`${s.title} enable`}
                    onChange={(enabled) => dispatch({ type: 'TOGGLE_SKILL', name: s.name, enabled })}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <button type="button" className="btn btn-sm" onClick={() => setViewing(s)}>
                  <FileText size={14} /> Playbook
                </button>
                {!inst ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() =>
                      dispatch({
                        type: 'INSTALL_SKILL',
                        name: s.name,
                        state: { version: s.version, enabled: true, sha256: s.sha256, installedAt: Date.now() },
                      })
                    }
                  >
                    <Download size={14} /> Install
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => dispatch({ type: 'REMOVE_SKILL', name: s.name })}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {list.length === 0 && (
          <div className="card text-center py-6">
            <p className="sub">Is search se koi skill match nahi hui.</p>
          </div>
        )}
      </div>

      <Sheet open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing?.title ?? 'Skill'}>
        {viewing && (
          <div className="grid gap-3">
            <div className="tiny font-mono">
              {viewing.name} · v{viewing.version} · updated {viewing.updated} · MIT
            </div>
            <div className="tiny font-mono break-all">SHA-256: {viewing.sha256}</div>
            <pre
              className="card card-tight text-[0.8rem] leading-relaxed whitespace-pre-wrap break-words"
              style={{ fontFamily: 'var(--font-mono)', maxHeight: 360, overflowY: 'auto' }}
            >
              {viewing.body}
            </pre>
          </div>
        )}
      </Sheet>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Plugin Marketplace ─────────────────────────── */

export function PluginMarketplacePage() {
  const { data, dispatch } = useApp();
  const [selected, setSelected] = useState<PluginManifest | null>(null);
  const [testOutput, setTestOutput] = useState<string>('');
  const [running, setRunning] = useState(false);

  const runSample = async (plugin: PluginManifest, toolIdx = 0) => {
    const tool = plugin.tools[toolIdx];
    if (!tool) return;
    setRunning(true);
    setTestOutput('Running…');
    const res = await runPluginTool(tool.name, tool.sampleArgs, getTransport());
    setTestOutput(`${tool.name}(${JSON.stringify(tool.sampleArgs)}) → ${res.output}`);
    setRunning(false);
  };

  return (
    <SettingsPageShell title="Plugin Marketplace">
      <div className="card mb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-[0.95rem]">Android-Safe TypeScript Plugins</div>
          <span className="pill pill-ok">No Python exec</span>
        </div>
        <p className="sub mt-1">
          6 plugins MIT <span className="font-mono">maya-plugins-marketplace</span> mirror se safely TypeScript me port kiye gaye hain, plus 2 Vani utilities. Unsafe desktop Python plugins Android par kabhi execute nahi hote.
        </p>
      </div>

      <div className="grid gap-2.5">
        {BUILTIN_PLUGINS.map((p) => {
          const inst = data.installedPlugins[p.id];
          return (
            <div key={p.id} className="card card-tight">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[0.94rem] flex items-center gap-2 flex-wrap">
                    <Package size={15} className="accent" />
                    <span>{p.name}</span>
                    <span className="pill">v{p.version}</span>
                    <span className={p.permission === 'network' ? 'pill pill-warn' : 'pill pill-ok'}>
                      {p.permission === 'network' ? 'network' : 'offline'}
                    </span>
                  </div>
                  <p className="sub mt-1">{p.description}</p>
                  <div className="tiny mt-1.5">{p.sourceNote} · {p.license}</div>
                  <div className="tiny font-mono mt-0.5">
                    tools: {p.tools.map((t) => t.name).join(', ')}
                  </div>
                </div>
                {inst && (
                  <Toggle
                    on={inst.enabled}
                    label={`${p.name} enable`}
                    onChange={(enabled) => dispatch({ type: 'TOGGLE_PLUGIN', id: p.id, enabled })}
                  />
                )}
              </div>
              <div className="flex items-center gap-2 mt-3 flex-wrap">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSelected(p);
                    setTestOutput('');
                  }}
                >
                  <Play size={14} /> Try plugin
                </button>
                {!inst ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() =>
                      dispatch({
                        type: 'INSTALL_PLUGIN',
                        id: p.id,
                        state: { version: p.version, enabled: true, installedAt: Date.now() },
                      })
                    }
                  >
                    <Download size={14} /> Install
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => dispatch({ type: 'REMOVE_PLUGIN', id: p.id })}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Sheet open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.name ?? 'Plugin'}>
        {selected && (
          <div className="grid gap-3">
            <p className="sub">{selected.description}</p>
            <div className="tiny">Author: {selected.author} · Permission: {selected.permission}</div>
            <div className="flex gap-2 flex-wrap">
              {selected.tools.map((t, i) => (
                <button
                  key={t.name}
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={running}
                  onClick={() => void runSample(selected, i)}
                >
                  <Play size={13} /> {t.name}
                </button>
              ))}
            </div>
            {testOutput && (
              <div className="card card-tight font-mono text-[0.8rem] break-words" style={{ whiteSpace: 'pre-wrap' }}>
                {testOutput}
              </div>
            )}
          </div>
        )}
      </Sheet>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Local RAG Knowledge Base ─────────────────────────── */

export function RagKnowledgePage() {
  const [store, setStore] = useState<RagStore>(() => loadRagStore());
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const hits = useMemo(() => (query.trim() ? searchRag(store, query, 6) : []), [store, query]);

  const persist = (next: RagStore) => {
    setStore(next);
    saveRagStore(next);
  };

  const addNote = () => {
    if (!title.trim() || !body.trim()) {
      setNotice('Title aur content dono likho.');
      return;
    }
    const next = addDocument(store, { name: title.trim(), text: body.trim(), sourceType: 'note' });
    persist(next);
    setTitle('');
    setBody('');
    setNotice('Document local Knowledge Base me index ho gaya.');
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (/\.docx$/i.test(file.name)) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const parsed = await extractTextFromDocxBytes(buf);
      if (!parsed.ok) {
        setNotice(parsed.note);
        return;
      }
      persist(addDocument(store, { name: file.name, text: parsed.text, sourceType: 'file' }));
      setNotice(`DOCX indexed (${parsed.paragraphs} paragraphs): ${file.name}`);
      return;
    }
    if (/\.pdf$/i.test(file.name)) {
      const buf = new Uint8Array(await file.arrayBuffer());
      const parsed = extractTextFromPdfBytes(buf);
      if (!parsed.ok) {
        setNotice(parsed.note ?? 'PDF extract nahi hua.');
        return;
      }
      persist(addDocument(store, { name: file.name, text: parsed.pages.join('\n'), pages: parsed.pages, sourceType: 'pdf' }));
      setNotice(`PDF indexed: ${file.name}`);
      return;
    }
    const text = await file.text();
    if (!text.trim()) {
      setNotice('File khali hai.');
      return;
    }
    persist(addDocument(store, { name: file.name, text, sourceType: 'file' }));
    setNotice(`File indexed: ${file.name}`);
  };

  return (
    <SettingsPageShell
      title="Knowledge Base (RAG)"
      right={
        <button
          type="button"
          className="icon-btn"
          aria-label="Upload document"
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={17} />
        </button>
      }
    >
      <input
        ref={fileRef}
        type="file"
        accept=".txt,.md,.csv,.json,.pdf,.docx"
        className="hidden"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      <div className="card mb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-[0.95rem] flex items-center gap-2">
            <BookOpen size={16} className="accent" /> Local Offline RAG
          </div>
          <span className="pill pill-ok">{store.docs.length} docs · {store.chunks.length} chunks</span>
        </div>
        <p className="sub mt-1">
          Chunking aur <span className="font-mono">[Source, Page]</span> citations MIT <span className="font-mono">Maya-RAG</span> reference se inspired hain. Poora search offline phone par chalta hai (TF-IDF + trigram cosine).
        </p>
      </div>

      {notice && (
        <div className="card card-tight mb-3 text-[0.83rem]" style={{ borderColor: 'var(--accent)' }}>
          {notice}
        </div>
      )}

      <Section title="Search Knowledge Base" hint="Chat me AI bhi rag_search tool se yahan dhoondh sakta hai">
        <div className="relative">
          <Search size={16} className="muted" style={{ position: 'absolute', left: 13, top: 14 }} />
          <input
            className="input"
            style={{ paddingLeft: 38 }}
            placeholder="Search karo (e.g. Keystore, plugins, notes…)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {query.trim() && (
          <div className="grid gap-2 mt-2.5">
            {hits.map((h) => (
              <div key={h.chunk.id} className="card card-tight">
                <div className="tiny font-mono accent">
                  [Source: {h.chunk.docName}, Page {h.chunk.page}] · score {h.score}
                </div>
                <p className="sub mt-1">{h.chunk.text}</p>
              </div>
            ))}
            {hits.length === 0 && <div className="tiny px-1">Is query ke liye matching chunk nahi mila.</div>}
          </div>
        )}
      </Section>

      <Section title="Add document / note">
        <div className="card grid gap-2.5">
          <input className="input" placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea
            className="input"
            rows={4}
            placeholder="Notes, chapters ya documentation yahan paste karo…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex gap-2 flex-wrap">
            <button type="button" className="btn btn-primary btn-sm" onClick={addNote}>
              <Plus size={14} /> Index Note
            </button>
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={14} /> Upload TXT/MD/PDF
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                persist(createEmptyRagStore());
                setNotice('Knowledge base seed state par reset ho gaya.');
              }}
            >
              Reset Seed
            </button>
          </div>
        </div>
      </Section>

      <Section title="Indexed documents">
        <div className="list">
          {store.docs.map((d) => (
            <div key={d.id} className="list-row">
              <span className="row-icon"><FileText size={16} /></span>
              <span className="row-body">
                <span className="row-title" style={{ display: 'block' }}>{d.name}</span>
                <span className="row-sub" style={{ display: 'block' }}>
                  {d.sourceType} · {d.pages} page(s) · {d.chunkCount} chunk(s) · {d.charCount} chars
                </span>
              </span>
              <button
                type="button"
                className="icon-btn"
                aria-label={`Delete ${d.name}`}
                onClick={() => persist(removeDocument(store, d.id))}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
        </div>
      </Section>
    </SettingsPageShell>
  );
}

/* ─────────────────────────── Security & Ownership Dashboard ─────────────────────────── */

export function SecurityOwnershipPage() {
  const { data, dispatch } = useApp();
  const [auditResult, setAuditResult] = useState<{ independent: boolean; blockedUpstreamHits: string[] } | null>(null);
  const [propTitle, setPropTitle] = useState('');
  const [propSummary, setPropSummary] = useState('');
  const [propCat, setPropCat] = useState<UpgradeProposal['category']>('skill');

  const networkPlugins = BUILTIN_PLUGINS.filter((p) => p.permission === 'network' && data.installedPlugins[p.id]?.enabled);

  const createProposal = () => {
    if (!propTitle.trim()) return;
    dispatch({
      type: 'ADD_PROPOSAL',
      proposal: {
        id: makeId('prop'),
        title: propTitle.trim(),
        summary: propSummary.trim() || 'Manual review required before code change.',
        category: propCat,
        status: 'pending',
        createdAt: Date.now(),
      },
    });
    setPropTitle('');
    setPropSummary('');
  };

  return (
    <SettingsPageShell title="Security & Ownership">
      <div className="card mb-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="font-bold text-[0.95rem] flex items-center gap-2">
            <ShieldCheck size={16} className="accent" /> Ownership Independence
          </div>
          <span className="pill pill-ok">akashtyagi534-tech</span>
        </div>
        <p className="sub mt-1">
          Saari core skills, plugins aur RAG engine local repo aur tumhare independent GitHub mirrors se chalte hain.
        </p>
        <div className="flex gap-2 mt-3 flex-wrap items-center">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setAuditResult(checkRuntimeIndependence())}
          >
            <CheckCircle2 size={14} /> Run Independence Check
          </button>
          <span className="pill">{isNativeAndroid() ? 'Keystore AES-256-GCM' : 'Dev Fallback Vault'}</span>
          <span className="pill">allowBackup=false</span>
          <span className="pill">cleartext=false</span>
        </div>
        {auditResult && (
          <div className="tiny mt-2.5" style={{ color: auditResult.independent ? 'var(--ok)' : 'var(--danger)' }}>
            {auditResult.independent
              ? 'PASS: 0 runtime dependencies on HunterisLive-1 detected.'
              : `WARNING: Found upstream URLs: ${auditResult.blockedUpstreamHits.join(', ')}`}
          </div>
        )}
      </div>

      <Section title="Plugin Permission Audit" hint={`${networkPlugins.length} enabled plugin(s) use network`}>
        <div className="card card-tight text-[0.83rem]">
          {networkPlugins.length === 0 ? (
            <span className="tiny">Koi enabled plugin network access use nahi kar raha.</span>
          ) : (
            <span>Network enabled: {networkPlugins.map((p) => p.name).join(', ')}</span>
          )}
          <div className="tiny mt-1">Desktop Python plugin execution: BLOCKED on Android.</div>
        </div>
      </Section>

      <Section title="Owned GitHub Mirrors (MIT)" hint="Full git history + commit SHAs pinned">
        <div className="grid gap-2">
          {OWNED_SOURCES.map((s) => (
            <div key={s.name} className="card card-tight">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[0.9rem] flex items-center gap-1.5">
                  <GitBranch size={14} className="accent" /> {s.name}
                </div>
                <span className="pill pill-ok">{s.license}</span>
              </div>
              <div className="tiny mt-1">{s.upstreamLabel} · {s.filesCount} files</div>
              <div className="tiny font-mono mt-0.5 break-all">SHA: {s.commitSha}</div>
              <div className="tiny font-mono mt-0.5 break-all">{s.localPath}</div>
              <a
                className="tiny accent inline-flex items-center gap-1 mt-1.5"
                href={s.mirrorUrl}
                target="_blank"
                rel="noreferrer"
              >
                {s.mirrorUrl} <ExternalLink size={12} />
              </a>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Skipped Unlicensed / Unrelated Repos">
        <div className="list">
          {SKIPPED_SOURCES.map((s) => (
            <div key={s.name} className="list-row">
              <span className="row-body">
                <span className="row-title" style={{ display: 'block' }}>{s.name} ({s.license})</span>
                <span className="row-sub" style={{ display: 'block' }}>{s.reason}</span>
              </span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Self-Upgrade Proposals" hint="Manual approval queue — kabhi auto-replace nahi hota">
        <div className="card grid gap-2 mb-2.5">
          <input className="input" placeholder="Proposal title (e.g. Add offline Whisper)" value={propTitle} onChange={(e) => setPropTitle(e.target.value)} />
          <input className="input" placeholder="Short summary / risk note" value={propSummary} onChange={(e) => setPropSummary(e.target.value)} />
          <div className="flex gap-2 flex-wrap">
            {(['skill', 'plugin', 'rag', 'ui', 'security'] as const).map((c) => (
              <button key={c} type="button" className="chip" data-active={propCat === c} onClick={() => setPropCat(c)}>
                {c}
              </button>
            ))}
            <button type="button" className="btn btn-primary btn-sm ml-auto" onClick={createProposal}>
              <Sparkles size={14} /> Add Proposal
            </button>
          </div>
        </div>
        <div className="grid gap-2">
          {data.upgradeProposals.map((p) => (
            <div key={p.id} className="card card-tight">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[0.9rem]">{p.title}</div>
                  <div className="tiny mt-0.5">{p.summary}</div>
                </div>
                <span className={`pill ${p.status === 'approved' ? 'pill-ok' : p.status === 'rejected' ? '' : 'pill-warn'}`}>
                  {p.status}
                </span>
              </div>
              <div className="flex gap-2 mt-2.5 flex-wrap">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => dispatch({ type: 'SET_PROPOSAL_STATUS', id: p.id, status: 'approved' })}
                >
                  <Check size={13} /> Approve
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => dispatch({ type: 'SET_PROPOSAL_STATUS', id: p.id, status: 'rejected' })}
                >
                  <X size={13} /> Reject
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => dispatch({ type: 'DELETE_PROPOSAL', id: p.id })}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </Section>
    </SettingsPageShell>
  );
}
