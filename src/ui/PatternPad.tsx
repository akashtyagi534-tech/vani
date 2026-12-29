import { useEffect, useRef } from 'react';

const GRID_NODES = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const CENTERS = [16.67, 50, 83.33] as const;

function nodeCenter(node: number): { x: number; y: number } {
  return { x: CENTERS[node % 3], y: CENTERS[Math.floor(node / 3)] };
}

/**
 * Clean-room 3×3 pattern pad shared by the App Lock gate and Settings → App Lock setup.
 * Drag across dots with a finger or mouse; `onComplete` fires once on pointer-up with the
 * drawn node sequence (caller decides whether to verify, save or ask for confirmation).
 */
export function PatternPad({
  value,
  onChange,
  onComplete,
  disabled = false,
  label = '3×3 pattern lock',
  size = 'md',
}: {
  value: number[];
  onChange: (nodes: number[]) => void;
  onComplete?: (nodes: number[]) => void;
  disabled?: boolean;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const drawingRef = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;

  useEffect(() => {
    const stop = () => {
      if (!drawingRef.current) return;
      drawingRef.current = false;
      const nodes = valueRef.current;
      if (nodes.length) completeRef.current?.(nodes);
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  const start = (node: number, event: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || drawingRef.current) return;
    event.preventDefault();
    drawingRef.current = true;
    onChange([node]);
  };

  const enter = (node: number) => {
    if (disabled || !drawingRef.current) return;
    const current = valueRef.current;
    if (current.includes(node) || current.length >= GRID_NODES.length) return;
    onChange([...current, node]);
  };

  const points = value.map(nodeCenter);
  const linePoints = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className={`pattern-wrap pattern-wrap-${size}`} data-testid="pattern-pad" data-size={size}>
      <svg className="pattern-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {points.length > 1 && (
          <polyline
            points={linePoints}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        )}
        {points.slice(0, -1).map((p, index) => (
          <line
            key={index}
            x1={p.x}
            y1={p.y}
            x2={points[index + 1].x}
            y2={points[index + 1].y}
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.85"
          />
        ))}
      </svg>
      <div className="pattern-grid" role="group" aria-label={label}>
        {GRID_NODES.map((node) => {
          const active = value.includes(node);
          const order = value.indexOf(node);
          return (
            <button
              key={node}
              type="button"
              className="pattern-dot"
              data-dot={node}
              data-active={active ? 'true' : 'false'}
              aria-label={`Pattern dot ${node + 1}`}
              aria-pressed={active}
              disabled={disabled}
              onPointerDown={(event) => start(node, event)}
              onPointerEnter={() => enter(node)}
              onPointerUp={(event) => event.preventDefault()}
              onClick={(event) => event.preventDefault()}
            >
              {active && <span className="pattern-dot-order">{order + 1}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
