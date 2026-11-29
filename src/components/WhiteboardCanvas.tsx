import { Download, Eraser, PenTool, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { WhiteboardStroke } from '../types/classroom';

interface WhiteboardCanvasProps {
  strokes?: WhiteboardStroke[];
  onAddStroke?: (stroke: WhiteboardStroke) => void;
  onUndo?: () => void;
  onClear?: () => void;
}

const PEN_COLORS = [
  { label: 'Royal Blue', value: '#1D4ED8' },
  { label: 'Golden Yellow', value: '#F59E0B' },
  { label: 'Deep Ink', value: '#0B0F1A' },
  { label: 'Coral Red', value: '#EF4444' },
  { label: 'Emerald', value: '#10B981' },
];

export function WhiteboardCanvas({
  strokes: controlledStrokes,
  onAddStroke,
  onUndo,
  onClear,
}: WhiteboardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [localStrokes, setLocalStrokes] = useState<WhiteboardStroke[]>([]);
  const strokes = controlledStrokes ?? localStrokes;

  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);
  const isDrawingRef = useRef(false);

  const [selectedColor, setSelectedColor] = useState('#1D4ED8');
  const [lineWidth, setLineWidth] = useState(4);
  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');

  const drawBackgroundAndStrokes = (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    list: WhiteboardStroke[]
  ) => {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#E2E8F0';
    const step = 28;
    for (let x = step; x < width; x += step) {
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (list.length === 0) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Shared Class Whiteboard — Draw diagrams, notes, or equations live', 28, 42);
    }

    for (const stroke of list) {
      if (stroke.points.length < 2) continue;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i += 1) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawBackgroundAndStrokes(ctx, canvas.width, canvas.height, strokes);
  }, [strokes]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = getCoords(e);
    isDrawingRef.current = true;
    activeStrokeRef.current = {
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      color: tool === 'eraser' ? '#FFFFFF' : selectedColor,
      width: tool === 'eraser' ? lineWidth * 4 : lineWidth,
      points: [point, { x: point.x + 0.1, y: point.y + 0.1 }],
    };

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx && activeStrokeRef.current) {
      drawBackgroundAndStrokes(ctx, canvas.width, canvas.height, [
        ...strokes,
        activeStrokeRef.current,
      ]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const point = getCoords(e);
    activeStrokeRef.current.points.push(point);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      drawBackgroundAndStrokes(ctx, canvas.width, canvas.height, [
        ...strokes,
        activeStrokeRef.current,
      ]);
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    isDrawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (onAddStroke) {
      onAddStroke(finished);
    } else {
      setLocalStrokes((prev) => [...prev, finished]);
    }
  };

  const handleUndo = () => {
    if (onUndo) {
      onUndo();
    } else {
      setLocalStrokes((prev) => prev.slice(0, -1));
    }
  };

  const handleClear = () => {
    if (onClear) {
      onClear();
    } else {
      setLocalStrokes([]);
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'brighthall-whiteboard.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-3xl border-2 border-[#0B0F1A] bg-white shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0B0F1A] bg-[#FFD426] px-3 py-2 text-[#0B0F1A]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTool('pen')}
            className={`inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors ${
              tool === 'pen' ? 'bg-[#0B0F1A] text-white' : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Pen
          </button>

          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] px-2.5 py-1 text-xs font-bold cursor-pointer transition-colors ${
              tool === 'eraser' ? 'bg-[#0B0F1A] text-white' : 'bg-white text-[#0B0F1A] hover:bg-blue-50'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
            Eraser
          </button>

          <div className="mx-0.5 h-5 w-px bg-[#0B0F1A]/25 hidden sm:block" />

          <div className="flex items-center gap-1" role="group" aria-label="Pen colors">
            {PEN_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={`Select ${c.label} ink`}
                onClick={() => {
                  setSelectedColor(c.value);
                  setTool('pen');
                }}
                className={`h-6 w-6 rounded-full border-2 transition-transform cursor-pointer ${
                  selectedColor === c.value && tool === 'pen'
                    ? 'scale-110 border-[#0B0F1A] ring-2 ring-white'
                    : 'border-[#0B0F1A]/50 hover:scale-105'
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </div>

          <div className="flex items-center gap-1 ml-0.5">
            {[2, 4, 8].map((w) => (
              <button
                key={w}
                type="button"
                aria-label={`Brush size ${w}px`}
                onClick={() => setLineWidth(w)}
                className={`rounded-full border-2 border-[#0B0F1A] px-2 py-0.5 text-[11px] font-bold cursor-pointer ${
                  lineWidth === w ? 'bg-[#1D4ED8] text-white' : 'bg-white text-[#0B0F1A]'
                }`}
              >
                {w === 2 ? 'Fine' : w === 4 ? 'Med' : 'Bold'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-2.5 py-1 text-xs font-bold text-[#0B0F1A] disabled:opacity-45 cursor-pointer hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-white px-2.5 py-1 text-xs font-bold text-[#0B0F1A] disabled:opacity-45 cursor-pointer hover:bg-red-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-full border-2 border-[#0B0F1A] bg-[#1D4ED8] px-2.5 py-1 text-xs font-bold text-white cursor-pointer hover:bg-[#1E40AF]"
          >
            <Download className="h-3.5 w-3.5" />
            Save PNG
          </button>
        </div>
      </div>

      <div className="relative flex-1 bg-white">
        <canvas
          ref={canvasRef}
          data-testid="whiteboard-canvas"
          width={1200}
          height={680}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="h-full w-full touch-none cursor-crosshair block"
        />
      </div>
    </div>
  );
}
