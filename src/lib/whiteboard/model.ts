/**
 * Whiteboard document model — logical 1000×700 surface, strokes stored as resolution-independent
 * point lists so the same sketch renders on canvas, exports as SVG and stays editable later.
 */

export const BOARD_WIDTH = 1000;
export const BOARD_HEIGHT = 700;
export const BOARD_BG = '#ffffff';
export const MAX_STROKES = 400;
export const MAX_POINTS_PER_STROKE = 1200;

export type WhiteboardTool = 'pen' | 'eraser';

export type WhiteboardPoint = { x: number; y: number };

export type WhiteboardStroke = {
  id: string;
  tool: WhiteboardTool;
  color: string;
  width: number;
  points: WhiteboardPoint[];
};

export const PEN_COLORS: { id: string; value: string; label: string }[] = [
  { id: 'navy', value: '#0d1b3e', label: 'Navy' },
  { id: 'azure', value: '#2e86f5', label: 'Azure' },
  { id: 'red', value: '#e5484d', label: 'Red' },
  { id: 'green', value: '#1f9d6b', label: 'Green' },
  { id: 'amber', value: '#e8a33d', label: 'Amber' },
  { id: 'violet', value: '#7c5cff', label: 'Violet' },
];

export const PEN_SIZES: { id: string; width: number; label: string }[] = [
  { id: 'thin', width: 3, label: 'Thin' },
  { id: 'medium', width: 6, label: 'Medium' },
  { id: 'bold', width: 12, label: 'Bold' },
  { id: 'marker', width: 22, label: 'Marker' },
];

export const ERASER_WIDTH = 28;

let strokeSeq = 0;

export function makeStrokeId(now = Date.now()): string {
  strokeSeq = (strokeSeq + 1) % 1_000_000;
  return `wb-${now.toString(36)}-${strokeSeq.toString(36)}`;
}

export function clampPoint(point: WhiteboardPoint): WhiteboardPoint {
  const x = Number.isFinite(point.x) ? point.x : 0;
  const y = Number.isFinite(point.y) ? point.y : 0;
  return {
    x: Math.round(Math.min(BOARD_WIDTH, Math.max(0, x)) * 10) / 10,
    y: Math.round(Math.min(BOARD_HEIGHT, Math.max(0, y)) * 10) / 10,
  };
}

export function createStroke(
  tool: WhiteboardTool,
  color: string,
  width: number,
  first: WhiteboardPoint,
  id: string = makeStrokeId(),
): WhiteboardStroke {
  return {
    id,
    tool,
    color: tool === 'eraser' ? BOARD_BG : color,
    width: Math.max(1, Math.min(80, width)),
    points: [clampPoint(first)],
  };
}

/** Immutable append used during a live drag. */
export function appendPoint(stroke: WhiteboardStroke, point: WhiteboardPoint): WhiteboardStroke {
  if (stroke.points.length >= MAX_POINTS_PER_STROKE) return stroke;
  return { ...stroke, points: [...stroke.points, clampPoint(point)] };
}

export function undoLast(strokes: WhiteboardStroke[]): WhiteboardStroke[] {
  return strokes.length ? strokes.slice(0, -1) : strokes;
}

export function totalPoints(strokes: WhiteboardStroke[]): number {
  return strokes.reduce((sum, stroke) => sum + stroke.points.length, 0);
}

/** Eraser strokes paint the board background over older strokes. */
export function renderedColor(stroke: WhiteboardStroke): string {
  return stroke.tool === 'eraser' ? BOARD_BG : stroke.color;
}

export function buildStrokePath(points: WhiteboardPoint[]): string {
  if (!points.length) return '';
  if (points.length === 1) {
    // A zero-length segment with round line caps renders as a dot on every browser.
    return `M ${points[0].x} ${points[0].y} l 0.01 0`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) d += ` L ${points[i].x} ${points[i].y}`;
  return d;
}

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function strokesToSvg(
  strokes: WhiteboardStroke[],
  options: { width?: number; height?: number; background?: string; title?: string } = {},
): string {
  const width = options.width ?? BOARD_WIDTH;
  const height = options.height ?? BOARD_HEIGHT;
  const background = options.background ?? BOARD_BG;
  const title = options.title ?? 'Vani Whiteboard';
  const paths = strokes
    .filter((stroke) => stroke.points.length > 0)
    .map((stroke) => {
      const color = escapeXml(renderedColor(stroke));
      return `<path d="${buildStrokePath(stroke.points)}" fill="none" stroke="${color}" stroke-width="${stroke.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('\n  ');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(title)}">`,
    `  <title>${escapeXml(title)}</title>`,
    `  <rect width="${BOARD_WIDTH}" height="${BOARD_HEIGHT}" fill="${escapeXml(background)}"/>`,
    `  ${paths}`,
    '</svg>',
  ].join('\n');
}

function colorLabel(hex: string): string {
  return PEN_COLORS.find((c) => c.value.toLowerCase() === hex.toLowerCase())?.label ?? hex;
}

/** Short text description used for notes + RAG index entries. */
export function strokeSummary(strokes: WhiteboardStroke[]): string {
  if (!strokes.length) return 'Whiteboard khaali hai — koi stroke nahi.';
  const pen = strokes.filter((s) => s.tool === 'pen');
  const eraser = strokes.filter((s) => s.tool === 'eraser');
  const colors = Array.from(new Set(pen.map((s) => colorLabel(s.color))));
  const parts = [`${pen.length} pen stroke${pen.length === 1 ? '' : 's'}`];
  if (eraser.length) parts.push(`${eraser.length} eraser stroke${eraser.length === 1 ? '' : 's'}`);
  parts.push(`${totalPoints(strokes)} points`);
  if (colors.length) parts.push(`colors: ${colors.join(', ')}`);
  return `Whiteboard sketch · ${parts.join(' · ')}`;
}
