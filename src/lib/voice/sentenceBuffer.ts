/**
 * Clean-room streaming sentence splitter for low-latency TTS.
 * Turns live LLM token deltas into natural speakable sentences for
 * English, Hinglish, Hindi (Devanagari danda '।') and Bengali.
 */

const ABBREVIATIONS = new Set([
  'dr', 'mr', 'mrs', 'ms', 'prof', 'st', 'vs', 'etc', 'eg', 'ie', 'no', 'approx', 'min', 'max', 'rs',
]);

/** Strip markdown noise and citations so TTS reads naturally like a human assistant. */
export function cleanForSpeech(raw: string): string {
  return raw
    .replace(/\[Source:[^\]]*\]/gi, '')
    .replace(/```[\s\S]*?```/g, ' code snippet ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/https?:\/\/\S+/gi, 'link')
    .replace(/[*_~#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export class SentenceStreamBuffer {
  private buf = '';
  private emittedAny = false;

  /** Push the next streamed delta and return any complete sentences ready to speak now. */
  push(delta: string): string[] {
    if (!delta) return [];
    this.buf += delta;
    const ready: string[] = [];

    while (this.buf.length > 0) {
      const cut = this.findBoundary(this.buf);
      if (cut < 0) break;
      const chunk = cleanForSpeech(this.buf.slice(0, cut + 1));
      this.buf = this.buf.slice(cut + 1).replace(/^\s+/, '');
      if (chunk.length >= 2) {
        ready.push(chunk);
        this.emittedAny = true;
      }
    }
    return ready;
  }

  /** Flush any trailing text once the AI response completes. */
  flush(): string[] {
    const tail = cleanForSpeech(this.buf);
    this.buf = '';
    if (tail.length >= 1) {
      this.emittedAny = true;
      return [tail];
    }
    return [];
  }

  reset(): void {
    this.buf = '';
    this.emittedAny = false;
  }

  private findBoundary(text: string): number {
    const minLen = this.emittedAny ? 18 : 10;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '\n' && i >= minLen) return i;
      if (ch === '।' || ch === '॥' || ch === '!' || ch === '?') {
        const next = text[i + 1];
        if (next === undefined || /\s/.test(next) || i >= 8) {
          if (i + 1 >= minLen || ch === '।' || ch === '?') return i;
        }
      }
      if (ch === '.') {
        const next = text[i + 1];
        // Wait until at least one char follows '.' so decimals / ellipses don't split mid-token.
        if (next === undefined) return -1;
        if (!/\s/.test(next)) continue;
        // Skip common abbreviations like "Dr. " or "Mr. "
        const before = text.slice(0, i);
        const wordMatch = before.match(/([A-Za-z]+)$/);
        if (wordMatch && ABBREVIATIONS.has(wordMatch[1].toLowerCase())) continue;
        // Avoid splitting tiny numbered list prefixes like "1. "
        if (/^\s*\d{1,2}$/.test(before)) continue;
        if (i + 1 >= minLen) return i;
      }
    }
    // Safety valve for very long run-on sentences without punctuation: split at last comma/space past 140 chars.
    if (text.length >= 140) {
      const comma = text.lastIndexOf(',', 140);
      if (comma >= 45) return comma;
      const space = text.lastIndexOf(' ', 140);
      if (space >= 45) return space;
    }
    return -1;
  }
}
