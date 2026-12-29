/**
 * WhatsApp group report templates — clean-room Vani model.
 *
 * Templates are plain text with `{placeholder}` fields. Nothing is ever sent automatically:
 * the screen renders a live preview, asks for explicit confirmation, and only then opens
 * WhatsApp (via wa.me) or the Android share sheet with the final text pre-filled.
 */

export type ReportTemplate = {
  id: string;
  name: string;
  body: string;
  updatedAt: number;
  builtIn?: boolean;
};

export const MAX_REPORT_TEMPLATES = 40;
export const MAX_TEMPLATE_NAME = 60;
export const MAX_TEMPLATE_BODY = 2000;
export const MAX_REPORT_OUTPUT = 4000;
export const MAX_SHARE_PHONE_DIGITS = 15;

const PLACEHOLDER_RE = /\{([^{}\n]{1,32})\}/g;

const BUILT_INS: { id: string; name: string; body: string }[] = [
  {
    id: 'tpl-daily',
    name: 'Daily Update',
    body: '📋 Daily Update — {date}\n\n✅ Aaj ka kaam: {done}\n⏭️ Kal ka plan: {next}\n⚠️ Dikkat: {blocker}\n\n— {sender}',
  },
  {
    id: 'tpl-weekly',
    name: 'Weekly Report',
    body: '📊 Weekly Report ({from} se {to})\n\n1. Kaam: {work}\n2. Sawal/Issue: {issue}\n3. Agle hafte ka target: {goal}\n\n— {sender}',
  },
  {
    id: 'tpl-event',
    name: 'Event Notice',
    body: '📢 Notice — {event}\n\n📅 Kab: {date}\n📍 Kahan: {place}\n🕒 Time: {time}\n\n{Zaroori baat}\n\n— {sender}',
  },
  {
    id: 'tpl-fee',
    name: 'Payment Reminder',
    body: '🙏 Namaste {name},\n\n{month} ka {amount} abhi tak pending hai. Request hai ki {dueDate} tak clear kar do.\n\nPayment ke baad screenshot bhej dena.\n\n— {sender}',
  },
  {
    id: 'tpl-study',
    name: 'Study Group Update',
    body: '📚 Study Update — {topic}\n\nAaj cover kiya: {covered}\nPractice: {practice}\nKal ka target: {goal}\nDoubts: {doubts}\n\n— {sender}',
  },
];

export function defaultReportTemplates(now = Date.now()): ReportTemplate[] {
  return BUILT_INS.map((tpl) => ({ ...tpl, updatedAt: now, builtIn: true }));
}

export function makeReportTemplateId(now = Date.now()): string {
  return `tpl-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Unique placeholder keys in first-seen order, trimmed. */
export function extractPlaceholders(body: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  PLACEHOLDER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PLACEHOLDER_RE.exec(body)) !== null) {
    const key = match[1].trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  PLACEHOLDER_RE.lastIndex = 0;
  return out;
}

/** Replace filled `{keys}`; missing values stay visible as `{key}` so the preview flags them. */
export function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(PLACEHOLDER_RE, (_whole, rawKey: string) => {
    const key = rawKey.trim();
    const value = typeof values[key] === 'string' ? values[key].trim() : '';
    return value ? value : `{${key}}`;
  });
}

export function missingPlaceholders(body: string, values: Record<string, string>): string[] {
  return extractPlaceholders(body).filter((key) => {
    const value = values[key];
    return typeof value !== 'string' || value.trim() === '';
  });
}

/** Validate name/body; returns a Hinglish error message or null when valid. */
export function validateReportTemplate(name: string, body: string): string | null {
  const cleanName = name.trim();
  const cleanBody = body.trim();
  if (!cleanName) return 'Template ka naam likho.';
  if (cleanName.length > MAX_TEMPLATE_NAME) return `Naam ${MAX_TEMPLATE_NAME} characters se chhota rakho.`;
  if (!cleanBody) return 'Template ka message body likho.';
  if (cleanBody.length > MAX_TEMPLATE_BODY) return `Body ${MAX_TEMPLATE_BODY} characters se chhota rakho.`;
  // Every `{` or `}` left after removing valid placeholders means malformed braces.
  const leftovers = cleanBody.replace(PLACEHOLDER_RE, '');
  PLACEHOLDER_RE.lastIndex = 0;
  if (/[{}]/.test(leftovers)) return 'Curly braces { } theek se match nahi kar rahe — placeholder {naam} format me likho.';
  if (extractPlaceholders(cleanBody).length > 20) return 'Ek template me 20 se zyada placeholders mat rakho.';
  return null;
}

export function normalisePhone(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, MAX_SHARE_PHONE_DIGITS);
}

/** wa.me link with pre-filled text; phone is optional (empty = let WhatsApp pick the chat). */
export function whatsappShareUrl(text: string, phone = ''): string {
  const digits = normalisePhone(phone);
  const encoded = encodeURIComponent(text.slice(0, MAX_REPORT_OUTPUT));
  return `https://wa.me/${digits}?text=${encoded}`;
}

export function sanitiseReportTemplates(raw: unknown, fallback: ReportTemplate[]): ReportTemplate[] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const out: ReportTemplate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const tpl = item as Partial<ReportTemplate>;
    if (typeof tpl.id !== 'string' || !tpl.id.trim() || seen.has(tpl.id)) continue;
    if (typeof tpl.name !== 'string' || typeof tpl.body !== 'string') continue;
    const name = tpl.name.trim().slice(0, MAX_TEMPLATE_NAME);
    const body = tpl.body.trim().slice(0, MAX_TEMPLATE_BODY);
    if (!name || !body) continue;
    seen.add(tpl.id);
    out.push({
      id: tpl.id.trim().slice(0, 80),
      name,
      body,
      updatedAt: typeof tpl.updatedAt === 'number' && Number.isFinite(tpl.updatedAt) ? tpl.updatedAt : Date.now(),
      builtIn: Boolean(tpl.builtIn),
    });
    if (out.length >= MAX_REPORT_TEMPLATES) break;
  }
  return out;
}
