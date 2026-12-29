/**
 * Key-free factual web research helper using public Wikipedia OpenSearch/Summary
 * and DuckDuckGo Instant Answer API (via VaniHttp on Android to bypass CORS).
 * Never fabricates results; returns explicit offline/error messages if unreachable.
 */
import { getTransport, type HttpTransport } from '../ai/transport';

export type ResearchCitation = {
  title: string;
  snippet: string;
  url: string;
  source: 'wikipedia' | 'duckduckgo';
};

export type ResearchResult = {
  ok: boolean;
  query: string;
  citations: ResearchCitation[];
  summary: string;
};

function cleanUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function runWebResearch(
  query: string,
  opts: { transport?: HttpTransport; maxResults?: number; timeoutMs?: number } = {},
): Promise<ResearchResult> {
  const q = (query || '').trim().slice(0, 200);
  if (!q) {
    return { ok: false, query: '', citations: [], summary: 'Search query khali hai.' };
  }
  const transport = opts.transport ?? getTransport();
  const limit = Math.max(1, Math.min(5, opts.maxResults ?? 4));
  const timeoutMs = opts.timeoutMs ?? 8_000;
  const citations: ResearchCitation[] = [];

  try {
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=${limit}&namespace=0&format=json`;
    const res = await transport.request({ url: wikiUrl, method: 'GET', headers: { Accept: 'application/json' }, timeoutMs });
    if (res.status >= 200 && res.status < 300) {
      const parsed = JSON.parse(res.body) as unknown[];
      const titles = Array.isArray(parsed[1]) ? parsed[1] : [];
      const snippets = Array.isArray(parsed[2]) ? parsed[2] : [];
      const urls = Array.isArray(parsed[3]) ? parsed[3] : [];
      for (let i = 0; i < Math.min(limit, titles.length); i += 1) {
        const url = cleanUrl(urls[i]);
        const title = typeof titles[i] === 'string' ? titles[i].trim() : '';
        if (!title || !url) continue;
        citations.push({
          title,
          snippet: typeof snippets[i] === 'string' && snippets[i].trim() ? snippets[i].trim() : 'Wikipedia reference article.',
          url,
          source: 'wikipedia',
        });
      }
    }
  } catch {
    /* try DuckDuckGo Instant Answer below */
  }

  if (citations.length < limit) {
    try {
      const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`;
      const res = await transport.request({ url: ddgUrl, method: 'GET', headers: { Accept: 'application/json' }, timeoutMs });
      if (res.status >= 200 && res.status < 300) {
        const data = JSON.parse(res.body) as {
          Heading?: string;
          AbstractText?: string;
          AbstractURL?: string;
          RelatedTopics?: { Text?: string; FirstURL?: string }[];
        };
        const absUrl = cleanUrl(data.AbstractURL);
        if (data.AbstractText && absUrl) {
          citations.push({
            title: data.Heading || q,
            snippet: data.AbstractText.slice(0, 260),
            url: absUrl,
            source: 'duckduckgo',
          });
        }
        const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
        for (const t of topics) {
          if (citations.length >= limit) break;
          const u = cleanUrl(t.FirstURL);
          if (!t.Text || !u) continue;
          if (citations.some((c) => c.url === u)) continue;
          citations.push({
            title: t.Text.split(' - ')[0]?.slice(0, 80) || q,
            snippet: t.Text.slice(0, 200),
            url: u,
            source: 'duckduckgo',
          });
        }
      }
    } catch {
      /* offline or blocked */
    }
  }

  if (citations.length === 0) {
    return {
      ok: false,
      query: q,
      citations: [],
      summary: `"${q}" ke liye live web sources nahi mile (offline ya no matching result). Offline local RAG notes try karo.`,
    };
  }

  const lines = citations.map((c, i) => `${i + 1}. ${c.title}: ${c.snippet}\n   Source: ${c.url}`);
  return {
    ok: true,
    query: q,
    citations,
    summary: `Web research for "${q}":\n${lines.join('\n')}`,
  };
}
