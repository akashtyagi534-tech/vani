/**
 * VaniRAGManager — Unified Knowledge Brain manager over MIT `Maya-RAG` engine
 * (`src/lib/rag/engine.ts`) plus pure-TS DOCX extraction (`src/lib/rag/docx.ts`).
 *
 * Keeps chunks deduplicated via FNV-1a content hashes without persisting duplicate
 * copies of large raw files. Works 100% offline.
 */

import { extractTextFromDocxBytes } from '../rag/docx';
import {
  addDocumentDetailed,
  extractTextFromPdfBytes,
  formatRagCitations,
  loadRagStore,
  removeDocument,
  saveRagStore,
  searchRag,
  type RagDocument,
  type RagSearchHit,
  type RagStore,
} from '../rag/engine';

export type RagImportOutcome = {
  ok: boolean;
  duplicate?: boolean;
  docId?: string;
  name: string;
  sourceType?: RagDocument['sourceType'];
  message: string;
};

export class VaniRAGManager {
  getStore(): RagStore {
    return loadRagStore();
  }

  listDocs(): RagDocument[] {
    return this.getStore().docs;
  }

  importText(name: string, text: string, sourceType: RagDocument['sourceType'] = 'text'): RagImportOutcome {
    const store = loadRagStore();
    const res = addDocumentDetailed(store, { name, text, sourceType });
    if (res.duplicate) {
      return {
        ok: true,
        duplicate: true,
        docId: res.existingDocId,
        name,
        sourceType,
        message: `"${name}" already exists in Knowledge Brain (duplicate skipped).`,
      };
    }
    if (!res.added) {
      return { ok: false, name, message: `"${name}" contained no indexable text.` };
    }
    saveRagStore(res.store);
    return {
      ok: true,
      docId: res.docId,
      name,
      sourceType,
      message: `Indexed "${name}" into Knowledge Brain.`,
    };
  }

  async importFile(file: { name: string; bytes: Uint8Array }): Promise<RagImportOutcome> {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.docx')) {
      const extracted = await extractTextFromDocxBytes(file.bytes);
      if (!extracted.ok) return { ok: false, name: file.name, message: extracted.note };
      return this.importText(file.name, extracted.text, 'file');
    }
    if (lower.endsWith('.pdf')) {
      const extracted = extractTextFromPdfBytes(file.bytes);
      if (!extracted.ok) return { ok: false, name: file.name, message: extracted.note || 'Could not extract PDF text.' };
      const store = loadRagStore();
      const res = addDocumentDetailed(store, {
        name: file.name,
        text: extracted.pages.join('\f'),
        pages: extracted.pages,
        sourceType: 'pdf',
      });
      if (res.duplicate) {
        return {
          ok: true,
          duplicate: true,
          docId: res.existingDocId,
          name: file.name,
          sourceType: 'pdf',
          message: `"${file.name}" already exists (duplicate skipped).`,
        };
      }
      if (!res.added) return { ok: false, name: file.name, message: 'No readable PDF text found.' };
      saveRagStore(res.store);
      return {
        ok: true,
        docId: res.docId,
        name: file.name,
        sourceType: 'pdf',
        message: `Indexed ${extracted.pages.length} page(s) from "${file.name}".`,
      };
    }
    // Plain text / Markdown / CSV / JSON
    const text = new TextDecoder('utf-8', { fatal: false }).decode(file.bytes);
    return this.importText(file.name, text, 'file');
  }

  remove(docId: string): RagDocument[] {
    const next = removeDocument(loadRagStore(), docId);
    saveRagStore(next);
    return next.docs;
  }

  search(query: string, limit = 5, docFilter?: string): RagSearchHit[] {
    return searchRag(loadRagStore(), query, limit, docFilter);
  }

  /** Builds a grounded prompt snippet with `[Source: name, Page n]` citations for Chat-with-Documents. */
  buildDocumentChatContext(query: string, limit = 4, docFilter?: string): {
    hits: RagSearchHit[];
    promptContext: string;
  } {
    const hits = this.search(query, limit, docFilter);
    return {
      hits,
      promptContext: hits.length ? formatRagCitations(hits) : '',
    };
  }
}
