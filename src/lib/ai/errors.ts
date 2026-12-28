export type AiErrorCode =
  | 'missing_key'
  | 'auth'
  | 'billing'
  | 'rate_limit'
  | 'offline'
  | 'timeout'
  | 'server'
  | 'bad_request'
  | 'model_not_found'
  | 'safety'
  | 'empty'
  | 'aborted'
  | 'parse'
  | 'unknown';

export class AiError extends Error {
  code: AiErrorCode;
  status?: number;
  retryAfterMs: number | null;
  detail?: string;

  constructor(
    code: AiErrorCode,
    message: string,
    extra: { status?: number; retryAfterMs?: number | null; detail?: string } = {},
  ) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = extra.status;
    this.retryAfterMs = extra.retryAfterMs ?? null;
    this.detail = extra.detail;
  }
}

export function missingKeyError(providerName: string): AiError {
  return new AiError(
    'missing_key',
    `${providerName} ki API key saved nahi hai. Settings → Brain & Providers me apni key daalo (BYOK — sirf tumhari key use hoti hai).`,
  );
}

/** Convert any thrown value into an AiError the UI can show safely (never leaks a key). */
export function toAiError(err: unknown, providerName?: string): AiError {
  if (err instanceof AiError) return err;
  const msg = err instanceof Error && err.message ? err.message : 'Kuch galat ho gaya.';
  return new AiError('unknown', providerName ? `${providerName}: ${msg}` : msg);
}

/** Trim a provider error body to a short, readable detail for the UI. */
export function compactDetail(body: string | undefined, max = 180): string | undefined {
  if (!body) return undefined;
  let text = body.trim();
  try {
    const parsed = JSON.parse(text) as { error?: { message?: unknown } | string; message?: unknown };
    if (typeof parsed.error === 'string') text = parsed.error;
    else if (parsed.error && typeof parsed.error === 'object' && typeof parsed.error.message === 'string') text = parsed.error.message;
    else if (typeof parsed.message === 'string') text = parsed.message;
  } catch {
    /* not JSON — use the raw text */
  }
  const clean = text.replace(/\s+/g, ' ').replace(/[A-Za-z0-9_-]{24,}/g, '…').trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Map an HTTP error status + body into a clear, actionable AiError. */
export function statusToAiError(
  status: number,
  body: string | undefined,
  retryAfterMs: number | null,
  providerName: string,
  isWeb: boolean,
): AiError {
  const detail = compactDetail(body);
  if (status === 401 || status === 403) {
    return new AiError(
      'auth',
      `${providerName} ne key accept nahi ki (${status}). Settings → Brain me key check karke dobara save karo.`,
      { status, detail },
    );
  }
  if (status === 402) {
    return new AiError(
      'billing',
      `${providerName} account me credits khatam lag rahe hain (402). Provider dashboard me billing check karo ya doosra provider chuno.`,
      { status, detail },
    );
  }
  if (status === 429) {
    const wait = retryAfterMs && retryAfterMs > 0
      ? ` Lagbhag ${Math.max(1, Math.ceil(retryAfterMs / 1000))} second baad try karo.`
      : ' Thodi der baad try karo.';
    return new AiError(
      'rate_limit',
      `${providerName} ne rate limit laga di (429).${wait} Free tier me quota khatam ho sakta hai.${detail ? ` Detail: ${detail}` : ''}`,
      { status, retryAfterMs },
    );
  }
  if (status === 404 || (status === 400 && /model/i.test(detail ?? '') && /not found|does not exist|invalid|unknown|not supported/i.test(detail ?? ''))) {
    return new AiError(
      'model_not_found',
      `Model ID ${providerName} par nahi mila. Brain & Providers me doosra model chuno ya custom ID check karo.${detail ? ` (${detail})` : ''}`,
      { status, detail },
    );
  }
  if (status === 400 || status === 413 || status === 422) {
    return new AiError(
      'bad_request',
      `${providerName} ne request reject kar di (${status}).${detail ? ` ${detail}` : ' Model ID aur settings check karo.'}`,
      { status, detail },
    );
  }
  if (status >= 500) {
    return new AiError(
      'server',
      `${providerName} ka server abhi busy ya down hai (${status}). Thodi der baad dobara try karo.`,
      { status, detail },
    );
  }
  return new AiError(
    'unknown',
    `${providerName} se unexpected response aaya (${status}).${detail ? ` ${detail}` : ''}${isWeb ? '' : ''}`,
    { status, detail },
  );
}
