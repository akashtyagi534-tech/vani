import { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Scale, Search } from 'lucide-react';
import { Section } from '../../ui/kit';
import { SettingsPageShell } from './Page';

/* ─────────────────────────── MIT Licences ─────────────────────────── */

export type MitKind = 'Runtime & library' | 'Model & voice' | 'Mirror & feature';

export type MitWork = {
  id: string;
  name: string;
  holder: string;
  kind: MitKind;
  note: string;
  source: string;
  bundled: boolean;
};

export const MIT_WORKS: MitWork[] = [
  {
    id: 'react',
    name: 'React & React DOM',
    holder: 'Copyright (c) 2013-present, Meta Platforms, Inc. and affiliates.',
    kind: 'Runtime & library',
    note: 'UI runtime',
    source: 'https://github.com/facebook/react',
    bundled: true,
  },
  {
    id: 'capacitor',
    name: 'Capacitor',
    holder: 'Copyright (c) 2017-present, Ionic',
    kind: 'Runtime & library',
    note: 'Android native shell — WebView bridge and native plugins',
    source: 'https://github.com/ionic-team/capacitor',
    bundled: true,
  },
  {
    id: 'vite',
    name: 'Vite',
    holder: 'Copyright (c) 2019-present, VoidZero Inc. and Vite contributors',
    kind: 'Runtime & library',
    note: 'Build tool and dev server (build-time only)',
    source: 'https://github.com/vitejs/vite',
    bundled: true,
  },
  {
    id: 'tailwind',
    name: 'Tailwind CSS',
    holder: 'Copyright (c) Tailwind Labs, Inc.',
    kind: 'Runtime & library',
    note: 'Utility styling engine (build-time only)',
    source: 'https://github.com/tailwindlabs/tailwindcss',
    bundled: true,
  },
  {
    id: 'onnxruntime',
    name: 'ONNX Runtime Android 1.22.0',
    holder: 'Copyright (c) Microsoft Corporation',
    kind: 'Runtime & library',
    note: 'On-device inference runtime for Silero VAD and SpeakerNet voiceprint',
    source: 'https://github.com/microsoft/onnxruntime',
    bundled: true,
  },
  {
    id: 'silero',
    name: 'Silero VAD',
    holder: 'Copyright (c) 2020-present Silero Team',
    kind: 'Model & voice',
    note: 'Bundled speech gate model silero_vad.onnx (2.2 MB) — LICENSE_SILERO_VAD.txt in the APK',
    source: 'https://github.com/snakers4/silero-vad',
    bundled: true,
  },
  {
    id: 'dtln',
    name: 'DTLN-AEC',
    holder: 'Copyright (c) 2020 Nils L. Westhausen',
    kind: 'Model & voice',
    note: 'Bundled two-stage echo cancellation models (7.3 MB, LiteRT) — LICENSE_DTLN_AEC.txt in the APK',
    source: 'https://github.com/breizhn/DTLN-aec',
    bundled: true,
  },
  {
    id: 'piper',
    name: 'Piper voices (Priyamvada, Pratham, Lessac)',
    holder: 'Copyright (c) The Piper authors (rhasspy/piper-voices)',
    kind: 'Model & voice',
    note: 'Optional MIT voice packs downloaded on demand with SHA-256 verification',
    source: 'https://huggingface.co/rhasspy/piper-voices',
    bundled: false,
  },
  {
    id: 'skills-catalog',
    name: 'Vani Skills Catalog',
    holder: 'Copyright (c) 2026 akashtyagi534-tech',
    kind: 'Mirror & feature',
    note: '22 offline skill playbooks bundled in skills/ (SHA-256 verified)',
    source: 'https://github.com/akashtyagi534-tech/vani-skills-catalog',
    bundled: true,
  },
  {
    id: 'plugins-marketplace',
    name: 'Maya Plugins Marketplace',
    holder: 'Copyright (c) HunterisLive (maya-plugins-marketplace)',
    kind: 'Mirror & feature',
    note: 'Source of 6 Android-safe TypeScript ports: dice & coin, units, password, text, EMI, dad joke',
    source: 'https://github.com/akashtyagi534-tech/maya-plugins-marketplace',
    bundled: true,
  },
  {
    id: 'vani-plugins',
    name: 'Currency Reference & Study Math plugins',
    holder: 'Copyright (c) 2026 Vani Project',
    kind: 'Mirror & feature',
    note: 'Two original clean-room MIT plugins bundled with Vani',
    source: 'https://github.com/akashtyagi534-tech/vani',
    bundled: true,
  },
  {
    id: 'maya-rag',
    name: 'Maya-RAG',
    holder: 'Copyright (c) HunterisLive (Maya-RAG)',
    kind: 'Mirror & feature',
    note: 'Reference architecture for local chunking and [Source, Page] citations',
    source: 'https://github.com/akashtyagi534-tech/Maya-RAG',
    bundled: true,
  },
  {
    id: 'hunter-tts-lab',
    name: 'Hunter TTS Lab',
    holder: 'Copyright (c) The Hunter AI (HunterisLive)',
    kind: 'Mirror & feature',
    note: 'Optional PC bridge and voice-lab reference — not bundled in the APK',
    source: 'https://github.com/akashtyagi534-tech/hunter-tts-lab',
    bundled: false,
  },
];

export const MIT_KINDS: MitKind[] = ['Runtime & library', 'Model & voice', 'Mirror & feature'];

export const MIT_LICENCE_BODY = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export function mitLicenceText(holder: string): string {
  return `MIT License\n\n${holder}\n\n${MIT_LICENCE_BODY}`;
}

export function filterMitWorks(query: string): MitWork[] {
  const q = query.trim().toLowerCase();
  if (!q) return MIT_WORKS;
  return MIT_WORKS.filter((w) =>
    `${w.name} ${w.holder} ${w.kind} ${w.note} ${w.source}`.toLowerCase().includes(q),
  );
}

export function MitLicencesPage() {
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [showPlain, setShowPlain] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const works = useMemo(() => filterMitWorks(query), [query]);

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <SettingsPageShell title="MIT Licences">
      <div
        className="card"
        style={{ background: 'linear-gradient(165deg, var(--accent-soft), transparent 70%)', borderColor: 'var(--border-strong)' }}
      >
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl grid place-items-center shrink-0" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <Scale size={20} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="text-[1.02rem] font-bold">{MIT_WORKS.length} MIT-licensed components</div>
            <p className="tiny mt-0.5 leading-snug">
              Libraries, models aur features jo MIT License ke under Vani me hain. Har ek ka copyright notice aur full licence text neeche diya hai.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <span className="pill pill-ok font-mono" style={{ fontSize: '0.68rem' }}>MIT</span>
          <span className="pill" style={{ fontSize: '0.68rem' }}>SPDX: MIT</span>
          <span className="pill" style={{ fontSize: '0.68rem' }}>permissive · commercial OK</span>
        </div>
      </div>

      <Section title="License kya allow karta hai" hint="Standard MIT License">
        <div className="card">
          <ul className="grid gap-2 text-[0.84rem] leading-snug">
            <li className="flex items-start gap-2.5"><Check size={15} className="ok shrink-0 mt-0.5" /><span>Use, copy, modify, merge, publish, distribute, sublicense aur sell — sab allowed.</span></li>
            <li className="flex items-start gap-2.5"><Check size={15} className="ok shrink-0 mt-0.5" /><span>Condition: copyright notice aur permission notice copies me include rehni chahiye.</span></li>
            <li className="flex items-start gap-2.5"><Check size={15} className="ok shrink-0 mt-0.5" /><span>Warranty nahi — software "AS IS" milta hai, bina kisi liability ke.</span></li>
          </ul>
          <button type="button" className="btn btn-sm mt-3" onClick={() => setShowPlain((v) => !v)}>
            {showPlain ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Plain MIT text dekho
          </button>
          {showPlain && (
            <pre className="font-mono tiny mt-3 p-3 rounded-xl whitespace-pre-wrap leading-relaxed" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
              {`MIT License\n\nCopyright (c) <year> <copyright holders>\n\n${MIT_LICENCE_BODY}`}
            </pre>
          )}
        </div>
      </Section>

      <Section title="MIT components" hint="Tap karo full licence text ke liye">
        <div className="relative mb-3">
          <Search size={16} className="muted" style={{ position: 'absolute', left: 13, top: 14 }} />
          <input
            className="input"
            style={{ paddingLeft: 38 }}
            placeholder="Dhoondo (name, model, mirror, licence…)"
            aria-label="Search MIT licences"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {MIT_KINDS.map((kind) => {
          const list = works.filter((w) => w.kind === kind);
          if (list.length === 0) return null;
          return (
            <div key={kind} className="mb-4">
              <div className="eyebrow mb-2 px-1">{kind} · {list.length}</div>
              <div className="list">
                {list.map((w) => {
                  const isOpen = openId === w.id;
                  const full = mitLicenceText(w.holder);
                  return (
                    <div key={w.id} className="card card-tight" style={{ padding: 0 }}>
                      <button
                        type="button"
                        className="list-row w-full text-left"
                        style={{ border: 0, background: 'transparent', cursor: 'pointer' }}
                        aria-expanded={isOpen}
                        onClick={() => setOpenId(isOpen ? null : w.id)}
                      >
                        <span className="row-body">
                          <span className="row-title" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {w.name}
                            <span className="pill pill-ok font-mono" style={{ fontSize: '0.6rem', padding: '2px 6px' }}>MIT</span>
                            {!w.bundled && <span className="pill" style={{ fontSize: '0.6rem', padding: '2px 6px' }}>optional</span>}
                          </span>
                          <span className="row-sub" style={{ display: 'block' }}>{w.note}</span>
                          <span className="tiny font-mono" style={{ display: 'block', opacity: 0.75 }}>{w.holder}</span>
                        </span>
                        {isOpen ? <ChevronUp size={16} className="muted shrink-0" /> : <ChevronDown size={16} className="muted shrink-0" />}
                      </button>

                      {isOpen && (
                        <div style={{ padding: '0 14px 14px' }}>
                          <pre
                            className="font-mono tiny whitespace-pre-wrap leading-relaxed p-3 rounded-xl"
                            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}
                          >
                            {full}
                          </pre>
                          <div className="flex items-center justify-between gap-2 flex-wrap mt-2">
                            <span className="tiny font-mono muted break-all">{w.source}</span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => void copyText(w.id, full)}
                            >
                              {copiedId === w.id ? <Check size={13} className="ok" /> : <Copy size={13} />}
                              {copiedId === w.id ? 'Copied' : 'Copy licence text'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {works.length === 0 && (
          <div className="card text-center py-6">
            <p className="sub">Is search se koi MIT component nahi mila.</p>
          </div>
        )}
      </Section>

      <Section title="Note">
        <div className="card">
          <p className="sub">
            Sirf source-code aur model licenses jo MIT hain yahan list hain. Apache-2.0, BSD, ISC aur OFL components
            "About &amp; Licences" page par hain. Model weights ka licence unke code se alag ho sakta hai.
          </p>
        </div>
      </Section>
    </SettingsPageShell>
  );
}
