/**
 * Local Offline RAG Knowledge Engine for Vani.
 *
 * Word-window chunking with overlap, page boundary attribution, and
 * `[Source: <name>, Page <n>]` citations are inspired by the MIT-licensed
 * Maya-RAG reference (Copyright (c) 2026 HunterisLive), mirrored at
 * https://github.com/akashtyagi534-tech/Maya-RAG
 * (commit 82014e470a2736303de11de67c57076d530c5f9e).
 */

export const RAG_STORAGE_KEY = 'vani.rag.v1';

export type RagChunk = {
  id: string;
  docId: string;
  docName: string;
  page: number;
  text: string;
};

export type RagDocument = {
  id: string;
  name: string;
  sourceType: 'text' | 'file' | 'pdf' | 'note';
  addedAt: number;
  charCount: number;
  chunkCount: number;
  pages: number;
  contentHash?: string;
};

/** Deterministic FNV-1a 32-bit hex digest for offline duplicate document detection. */
export function computeContentHash(text: string): string {
  const norm = text.trim().replace(/\s+/g, ' ').toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < norm.length; i++) {
    h ^= norm.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export type RagStore = {
  version: 1;
  docs: RagDocument[];
  chunks: RagChunk[];
};

export type RagSearchHit = {
  chunk: RagChunk;
  score: number;
};

const STOPWORDS = new Set([
  'the', 'is', 'in', 'at', 'of', 'on', 'and', 'or', 'a', 'an', 'to', 'for', 'with', 'by', 'as',
  'ka', 'ki', 'ke', 'ko', 'me', 'mein', 'se', 'par', 'hai', 'hain', 'ho', 'aur', 'ya', 'ek',
  'this', 'that', 'it', 'be', 'are', 'was', 'were', 'from', 'what', 'kya', 'kaise', 'kab',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function charTrigrams(text: string): Map<string, number> {
  const clean = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const map = new Map<string, number>();
  if (clean.length < 3) {
    if (clean) map.set(clean, 1);
    return map;
  }
  for (let i = 0; i <= clean.length - 3; i++) {
    const tri = clean.slice(i, i + 3);
    map.set(tri, (map.get(tri) ?? 0) + 1);
  }
  return map;
}

function cosineMaps(a: Map<string, number>, b: Map<string, number>): number {
  if (!a.size || !b.size) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [k, v] of a) {
    magA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) magB += v * v;
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom > 0 ? dot / denom : 0;
}

/**
 * Word-window chunker mirroring Maya-RAG/ingest_books.py (`_chunks_from_words`
 * + page boundary middle-word attribution).
 */
export function chunkPages(
  docId: string,
  docName: string,
  pageTexts: string[],
  targetWords = 200,
  overlapWords = 40,
): RagChunk[] {
  const perPage = pageTexts.map((t) => t.trim().split(/\s+/).filter(Boolean));
  const bounds: number[] = [];
  const flat: string[] = [];
  for (const words of perPage) {
    bounds.push(flat.length);
    flat.push(...words);
  }
  if (!flat.length) return [];

  const target = Math.max(40, Math.min(800, targetWords));
  const overlap = Math.max(0, Math.min(Math.floor(target / 2), overlapWords));
  const chunks: RagChunk[] = [];
  let i = 0;
  let idx = 0;
  while (i < flat.length) {
    const end = Math.min(i + target, flat.length);
    const piece = flat.slice(i, end).join(' ');
    const middle = Math.floor((i + end) / 2);
    let page = 1;
    for (let p = bounds.length - 1; p >= 0; p--) {
      if (bounds[p] <= middle) {
        page = p + 1;
        break;
      }
    }
    chunks.push({ id: `${docId}#${idx++}`, docId, docName, page, text: piece });
    if (end >= flat.length) break;
    const next = Math.max(0, end - overlap);
    i = next <= i ? end : next;
  }
  return chunks;
}

/**
 * Lightweight pure-JS PDF text extractor for uncompressed / literal-string PDFs.
 * Scanned image PDFs or Flate-compressed streams without browser DecompressionStream
 * return an honest empty result with guidance instead of garbage bytes.
 */
export function extractTextFromPdfBytes(bytes: Uint8Array): { ok: boolean; pages: string[]; note?: string } {
  let raw = '';
  for (let i = 0; i < bytes.length; i++) raw += String.fromCharCode(bytes[i]);
  const textParts: string[] = [];
  const btBlocks = raw.match(/BT[\s\S]*?ET/g) ?? [];
  for (const blk of btBlocks) {
    const literals = blk.match(/\((?:\\.|[^\\()])*\)/g) ?? [];
    const joined = literals
      .map((s) =>
        s
          .slice(1, -1)
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, ' ')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\'),
      )
      .join(' ')
      .replace(/[^\x20-\x7E\n\u0900-\u097F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (joined.length >= 12) textParts.push(joined);
  }
  if (!textParts.length) {
    return {
      ok: false,
      pages: [],
      note: 'Is PDF ka text compressed ya scanned image format me hai. Text copy-paste karo, .txt/.md upload karo, ya Tools → Camera & OCR use karo.',
    };
  }
  return { ok: true, pages: [textParts.join('\n\n')] };
}

export function makeRagId(prefix = 'doc'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyRagStore(): RagStore {
  return addDocument(
    { version: 1, docs: [], chunks: [] },
    {
      name: 'Vani Ownership & Quick Guide',
      sourceType: 'note',
      text: [
        'Vani is an independent, clean-room Android AI assistant owned under akashtyagi534-tech.',
        'All 22 bundled Skills playbooks work offline from local storage and match akashtyagi534-tech/vani-skills-catalog (MIT).',
        'All 6 MIT plugins from maya-plugins-marketplace are ported safely to TypeScript for Android (dice_and_coin, unit_converter, password_generator, text_toolkit, emi_calculator, dad_joke), plus currency_reference and study_math.',
        'Vani makes zero runtime requests to HunterisLive-1 repositories.',
        'API keys stay encrypted in Android Keystore (AES-256-GCM) and are excluded from default backups.',
        'To add your own knowledge, paste notes or upload .txt/.md/.csv/.json files in Settings → Knowledge Base (RAG).',
      ].join('\n\n'),
      id: 'doc-seed-vani',
      addedAt: 1_700_000_000_000,
    },
  );
}

export function addDocumentDetailed(
  store: RagStore,
  input: {
    name: string;
    text: string;
    sourceType?: RagDocument['sourceType'];
    pages?: string[];
    id?: string;
    addedAt?: number;
    allowDuplicate?: boolean;
  },
): { store: RagStore; added: boolean; duplicate: boolean; existingDocId?: string; docId?: string } {
  const name = input.name.trim().slice(0, 120) || 'Untitled note';
  const pageList = (input.pages && input.pages.length ? input.pages : input.text.split(/\f+/))
    .map((p) => p.trim())
    .filter(Boolean);
  if (!pageList.length) return { store, added: false, duplicate: false };
  const joined = pageList.join('\n');
  const hash = computeContentHash(joined);
  if (!input.allowDuplicate && !input.id) {
    const dup = store.docs.find((d) => d.contentHash === hash);
    if (dup) return { store, added: false, duplicate: true, existingDocId: dup.id };
  }
  const id = input.id ?? makeRagId('doc');
  const chunks = chunkPages(id, name, pageList, 200, 40);
  if (!chunks.length) return { store, added: false, duplicate: false };
  const doc: RagDocument = {
    id,
    name,
    sourceType: input.sourceType ?? 'text',
    addedAt: input.addedAt ?? Date.now(),
    charCount: joined.length,
    chunkCount: chunks.length,
    pages: pageList.length,
    contentHash: hash,
  };
  return {
    store: {
      version: 1,
      docs: [doc, ...store.docs.filter((d) => d.id !== id)],
      chunks: [...chunks, ...store.chunks.filter((c) => c.docId !== id)],
    },
    added: true,
    duplicate: false,
    docId: id,
  };
}

export function addDocument(
  store: RagStore,
  input: {
    name: string;
    text: string;
    sourceType?: RagDocument['sourceType'];
    pages?: string[];
    id?: string;
    addedAt?: number;
  },
): RagStore {
  return addDocumentDetailed(store, input).store;
}

export function updateDocument(
  store: RagStore,
  docId: string,
  patch: { name?: string; text: string },
): RagStore {
  const existing = store.docs.find((d) => d.id === docId);
  if (!existing) return store;
  return addDocumentDetailed(store, {
    id: docId,
    name: patch.name ?? existing.name,
    text: patch.text,
    sourceType: existing.sourceType,
    addedAt: Date.now(),
    allowDuplicate: true,
  }).store;
}

export function removeDocument(store: RagStore, docId: string): RagStore {
  return {
    version: 1,
    docs: store.docs.filter((d) => d.id !== docId),
    chunks: store.chunks.filter((c) => c.docId !== docId),
  };
}

export function searchRag(store: RagStore, query: string, limit = 5, docFilter?: string): RagSearchHit[] {
  const q = query.trim();
  if (!q || !store.chunks.length) return [];
  const pool = docFilter ? store.chunks.filter((c) => c.docId === docFilter) : store.chunks;
  if (!pool.length) return [];

  const qTokens = tokenize(q);
  const qTri = charTrigrams(q);
  const qTf = new Map<string, number>();
  for (const t of qTokens) qTf.set(t, (qTf.get(t) ?? 0) + 1);

  // Document frequency across candidate chunks for IDF weighting
  const df = new Map<string, number>();
  const tokenizedChunks = pool.map((c) => {
    const toks = tokenize(c.text);
    const unique = new Set(toks);
    for (const u of unique) df.set(u, (df.get(u) ?? 0) + 1);
    return toks;
  });

  const n = pool.length;
  const qWeighted = new Map<string, number>();
  for (const [t, f] of qTf) {
    const idf = Math.log(1 + (n + 1) / ((df.get(t) ?? 0) + 1));
    qWeighted.set(t, f * idf);
  }

  const hits: RagSearchHit[] = [];
  for (let i = 0; i < pool.length; i++) {
    const c = pool[i];
    const toks = tokenizedChunks[i];
    const cWeighted = new Map<string, number>();
    for (const t of toks) {
      const idf = Math.log(1 + (n + 1) / ((df.get(t) ?? 0) + 1));
      cWeighted.set(t, (cWeighted.get(t) ?? 0) + idf);
    }
    const lexScore = cosineMaps(qWeighted, cWeighted);
    const triScore = cosineMaps(qTri, charTrigrams(c.text));
    const exactBoost = c.text.toLowerCase().includes(q.toLowerCase()) ? 0.25 : 0;
    const score = lexScore * 0.65 + triScore * 0.35 + exactBoost;
    if (score > 0.04) hits.push({ chunk: c, score: Number(score.toFixed(4)) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.min(20, limit)));
}

export function formatRagCitations(hits: RagSearchHit[]): string {
  if (!hits.length) return 'Saved Knowledge Base (RAG) me is topic se related chunk nahi mila.';
  return hits
    .map((h) => `[Source: ${h.chunk.docName}, Page ${h.chunk.page}]\n${h.chunk.text}`)
    .join('\n\n');
}

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadRagStore(): RagStore {
  const storage = safeStorage();
  if (!storage) return createEmptyRagStore();
  try {
    const raw = storage.getItem(RAG_STORAGE_KEY);
    if (!raw) return createEmptyRagStore();
    const parsed = JSON.parse(raw) as Partial<RagStore>;
    if (!parsed || !Array.isArray(parsed.docs) || !Array.isArray(parsed.chunks)) {
      return createEmptyRagStore();
    }
    return { version: 1, docs: parsed.docs, chunks: parsed.chunks };
  } catch {
    return createEmptyRagStore();
  }
}

export function saveRagStore(store: RagStore): void {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(RAG_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore quota errors safely
  }
}
