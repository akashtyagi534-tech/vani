/**
 * Lightweight pure-TypeScript DOCX text extractor for Vani Knowledge Brain.
 *
 * Parses ZIP local/central headers for `word/document.xml`, supports STORE (0)
 * and DEFLATE (8 via standard Web `DecompressionStream('deflate-raw')`), decodes
 * XML entities, preserves paragraph boundaries, and enforces strict size caps
 * against zip bombs. Zero external npm dependencies.
 */

export const MAX_DOCX_ZIP_BYTES = 15 * 1024 * 1024;
export const MAX_DOCX_XML_BYTES = 25 * 1024 * 1024;

export type DocxExtractResult =
  | { ok: true; text: string; paragraphs: number }
  | { ok: false; note: string };

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    });
}

function xmlToParagraphText(xml: string): { text: string; paragraphs: number } {
  // Replace OOXML paragraph/line/tab markers before stripping tags.
  const prepared = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n\n')
    .replace(/<[^>]+>/g, '');
  const decoded = decodeXmlEntities(prepared);
  const lines = decoded
    .split(/\n{2,}/)
    .map((p) => p.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim())
    .filter(Boolean);
  return { text: lines.join('\n\n'), paragraphs: lines.length };
}

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'function') {
    throw new Error('DecompressionStream is unavailable in this runtime for compressed DOCX entries.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed);
  await writer.write(copy);
  await writer.close();

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > MAX_DOCX_XML_BYTES) {
        await reader.cancel();
        throw new Error('DOCX document.xml exceeds safe uncompressed size limit (25 MB).');
      }
      chunks.push(value);
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function readAscii(bytes: Uint8Array, offset: number, len: number): string {
  let s = '';
  for (let i = 0; i < len; i += 1) s += String.fromCharCode(bytes[offset + i]);
  return s;
}

/**
 * Finds `word/document.xml` via ZIP End-of-Central-Directory (accurate even when
 * Local File Headers use data descriptors / bit 3).
 */
export async function extractTextFromDocxBytes(bytes: Uint8Array): Promise<DocxExtractResult> {
  if (!bytes || bytes.byteLength < 22) {
    return { ok: false, note: 'File is too small to be a valid DOCX archive.' };
  }
  if (bytes.byteLength > MAX_DOCX_ZIP_BYTES) {
    return { ok: false, note: 'DOCX exceeds 15 MB import limit.' };
  }
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return { ok: false, note: 'File is not a valid ZIP/DOCX container.' };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = Math.max(0, bytes.byteLength - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minEocd; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    return { ok: false, note: 'Could not locate ZIP directory in DOCX file.' };
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < entryCount; i += 1) {
    if (cdOffset + 46 > bytes.byteLength || view.getUint32(cdOffset, true) !== 0x02014b50) {
      return { ok: false, note: 'Corrupt ZIP central directory in DOCX.' };
    }
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const uncompressedSize = view.getUint32(cdOffset + 24, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = readAscii(bytes, cdOffset + 46, nameLen);
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name !== 'word/document.xml') continue;
    if (uncompressedSize > MAX_DOCX_XML_BYTES) {
      return { ok: false, note: 'DOCX document.xml exceeds safe uncompressed size limit (25 MB).' };
    }
    if (localHeaderOffset + 30 > bytes.byteLength || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      return { ok: false, note: 'Corrupt local ZIP header for word/document.xml.' };
    }
    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    if (dataStart + compressedSize > bytes.byteLength) {
      return { ok: false, note: 'Truncated word/document.xml payload in DOCX.' };
    }
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);
    let xmlBytes: Uint8Array;
    try {
      if (method === 0) {
        xmlBytes = rawSlice;
      } else if (method === 8) {
        xmlBytes = await inflateRaw(rawSlice);
      } else {
        return { ok: false, note: `Unsupported DOCX compression method (${method}).` };
      }
    } catch (err) {
      return { ok: false, note: err instanceof Error ? err.message : 'DOCX decompression failed.' };
    }

    const xml = new TextDecoder('utf-8', { fatal: false }).decode(xmlBytes);
    const parsed = xmlToParagraphText(xml);
    if (!parsed.text) {
      return { ok: false, note: 'DOCX contains no extractable text.' };
    }
    return { ok: true, text: parsed.text, paragraphs: parsed.paragraphs };
  }

  return { ok: false, note: 'word/document.xml not found inside DOCX file.' };
}
