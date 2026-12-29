import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Download, Eraser, FileText, Paintbrush, PenLine, Trash2, Undo2 } from 'lucide-react';
import { ToolScaffold } from '../Play';
import { useApp } from '../../store/AppStore';
import { makeId } from '../../store/state';
import { Segmented } from '../../ui/kit';
import { addDocument, loadRagStore, saveRagStore } from '../../lib/rag/engine';
import {
  BOARD_BG,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  ERASER_WIDTH,
  MAX_STROKES,
  PEN_COLORS,
  PEN_SIZES,
  appendPoint,
  buildStrokePath,
  clampPoint,
  createStroke,
  renderedColor,
  strokeSummary,
  strokesToSvg,
  totalPoints,
  undoLast,
  type WhiteboardPoint,
  type WhiteboardStroke,
  type WhiteboardTool as BoardTool,
} from '../../lib/whiteboard/model';

function drawStrokes(ctx: CanvasRenderingContext2D, strokes: WhiteboardStroke[]) {
  ctx.save();
  ctx.fillStyle = BOARD_BG;
  ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    const color = renderedColor(stroke);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = stroke.width;
    if (stroke.points.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke.points[0].x, stroke.points[0].y, Math.max(1, stroke.width / 2), 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
    for (let i = 1; i < stroke.points.length; i += 1) ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

export function WhiteboardTool() {
  const { data, dispatch } = useApp();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [tool, setTool] = useState<BoardTool>('pen');
  const [color, setColor] = useState(PEN_COLORS[1].value);
  const [width, setWidth] = useState(PEN_SIZES[1].width);
  const [notice, setNotice] = useState('');

  const redraw = useCallback((list: WhiteboardStroke[]) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawStrokes(ctx, list);
  }, []);

  useEffect(() => {
    redraw(strokes);
  }, [strokes, redraw]);

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>): WhiteboardPoint => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const ratioX = rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0;
    const ratioY = rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0;
    return clampPoint({ x: ratioX * BOARD_WIDTH, y: ratioY * BOARD_HEIGHT });
  };

  const startStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (strokes.length >= MAX_STROKES) {
      setNotice('Board full ho gaya — kuch undo karo ya Clear karke naya shuru karo.');
      return;
    }
    const stroke = createStroke(tool, color, tool === 'eraser' ? ERASER_WIDTH : width, pointFromEvent(event));
    activeIdRef.current = stroke.id;
    setStrokes((prev) => [...prev, stroke]);
    setNotice('');
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }
  };

  const moveStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const activeId = activeIdRef.current;
    if (!activeId) return;
    const native = event.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] };
    const coalesced = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const points = (coalesced.length ? coalesced : [native]).map((ev) => pointFromEvent(ev as unknown as React.PointerEvent<HTMLCanvasElement>));
    setStrokes((prev) =>
      prev.map((stroke) => {
        if (stroke.id !== activeId) return stroke;
        return points.reduce((acc, point) => appendPoint(acc, point), stroke);
      }),
    );
  };

  const endStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeIdRef.current) return;
    activeIdRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
  };

  const undo = () => {
    setStrokes((prev) => undoLast(prev));
    setNotice('');
  };

  const clearBoard = () => {
    if (!strokes.length) return;
    setStrokes([]);
    setNotice('Board saaf ho gaya.');
  };

  const savePng = () => {
    if (!strokes.length) {
      setNotice('Pehle kuch draw karo.');
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof canvas.toBlob !== 'function') {
      setNotice('PNG export is device par available nahi — "Notes me save" se SVG save karo.');
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        setNotice('PNG nahi ban paya.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `vani-whiteboard-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setNotice(`PNG download ho gaya (${Math.max(1, Math.round(blob.size / 1024))} KB).`);
    }, 'image/png');
  };

  const saveToNotes = () => {
    if (!strokes.length) {
      setNotice('Pehle kuch draw karo.');
      return;
    }
    const svg = strokesToSvg(strokes, { title: `Vani Whiteboard ${new Date().toLocaleString()}` });
    const count = data.localFiles.filter((file) => file.name.startsWith('whiteboard-')).length + 1;
    const name = `whiteboard-${count}.svg`;
    dispatch({ type: 'SAVE_LOCAL_FILE', file: { id: makeId('file'), name, content: svg, updatedAt: Date.now() } });
    setNotice(`Notes me save ho gaya: ${name} — ${strokeSummary(strokes)}`);
  };

  const indexInRag = () => {
    if (!strokes.length) {
      setNotice('Pehle kuch draw karo.');
      return;
    }
    const summary = strokeSummary(strokes);
    const text = `Whiteboard sketch\n${summary}\nSaved: ${new Date().toISOString()}`;
    const next = addDocument(loadRagStore(), { name: `whiteboard-${Date.now()}.svg`, text, sourceType: 'file' });
    saveRagStore(next);
    setNotice(`RAG Knowledge Base me index ho gaya — ${summary}`);
  };

  const previewSvg = strokesToSvg(strokes);

  return (
    <ToolScaffold title="Whiteboard" icon={<Paintbrush size={17} />}>
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <Segmented<BoardTool>
          options={[
            { id: 'pen', label: 'Pen' },
            { id: 'eraser', label: 'Eraser' },
          ]}
          value={tool}
          onChange={setTool}
        />
        <span className="tiny" data-testid="whiteboard-stats">{strokes.length} strokes · {totalPoints(strokes)} pts</span>
      </div>

      <div className="card mb-2.5" style={{ padding: 0, overflow: 'hidden' }}>
        <canvas
          ref={canvasRef}
          width={BOARD_WIDTH}
          height={BOARD_HEIGHT}
          className="whiteboard-canvas"
          data-testid="whiteboard-canvas"
          aria-label="Whiteboard canvas"
          onPointerDown={startStroke}
          onPointerMove={moveStroke}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          onPointerLeave={endStroke}
        />
      </div>

      <div className="wb-toolbar mb-2">
        <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Pen colours">
          {PEN_COLORS.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              className="wb-swatch"
              style={{ background: swatch.value }}
              data-active={color === swatch.value}
              aria-label={`Colour ${swatch.label}`}
              aria-pressed={color === swatch.value}
              disabled={tool === 'eraser'}
              onClick={() => {
                setColor(swatch.value);
                setTool('pen');
              }}
            />
          ))}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap mt-2" role="group" aria-label="Pen size">
          {PEN_SIZES.map((size) => (
            <button
              key={size.id}
              type="button"
              className="chip"
              data-active={width === size.width}
              disabled={tool === 'eraser'}
              onClick={() => {
                setWidth(size.width);
                setTool('pen');
              }}
            >
              {tool === 'pen' && width === size.width ? <PenLine size={12} /> : tool === 'eraser' && width === size.width ? <Eraser size={12} /> : null}
              {size.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button type="button" className="btn btn-sm" onClick={undo} disabled={!strokes.length}>
          <Undo2 size={14} /> Undo
        </button>
        <button type="button" className="btn btn-sm" onClick={clearBoard} disabled={!strokes.length}>
          <Trash2 size={14} /> Clear
        </button>
        <button type="button" className="btn btn-sm" onClick={savePng} disabled={!strokes.length}>
          <Download size={14} /> Save PNG
        </button>
        <button type="button" className="btn btn-sm" onClick={saveToNotes} disabled={!strokes.length}>
          <FileText size={14} /> Notes me save (SVG)
        </button>
        <button type="button" className="btn btn-sm" onClick={indexInRag} disabled={!strokes.length}>
          <BookOpen size={14} /> RAG me index karo
        </button>
      </div>

      {notice && (
        <div className="card card-tight mt-2.5 tiny" role="status" data-testid="whiteboard-notice">
          {notice}
        </div>
      )}

      <p className="tiny muted mt-2.5">
        Touch ya mouse se draw karo. Stroke data sirf is device par rehta hai; SVG notes me save hota hai aur PNG download Android WebView ke supported hone par milta hai.
      </p>

      {strokes.length > 0 && (
        <details className="mt-2.5">
          <summary className="tiny muted" style={{ cursor: 'pointer' }}>SVG preview (copy ke liye)</summary>
          <textarea
            className="input mt-2"
            readOnly
            rows={4}
            value={previewSvg}
            aria-label="Whiteboard SVG code"
            style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}
          />
        </details>
      )}
    </ToolScaffold>
  );
}

// Re-exported so tests can assert the exact path format the screen renders.
export { buildStrokePath };
