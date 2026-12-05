import React, { useRef, useState } from 'react';

interface SigilPadProps {
  onCastShape: (shape: 'triangle' | 'circle' | 'zigzag' | 'spiral') => void;
}

/**
 * Interactive Sigil-Cast stroke recognizer (Section 3.3):
 * Draw a shape with the mouse for +15% spell power.
 */
export const SigilPad: React.FC<SigilPadProps> = ({ onCastShape }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const drawingRef = useRef(false);
  const [lastLabel, setLastLabel] = useState<string>('Draw △ Ember · ○ Ward · ⚡ Storm · ◎ Force');

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
  };

  const recognizeAndCast = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length < 6) {
      clearCanvas();
      return;
    }
    const start = pts[0];
    const end = pts[pts.length - 1];
    const closeDist = Math.hypot(end.x - start.x, end.y - start.y);

    // Count direction reversals to distinguish zigzag/triangle/circle/spiral
    let turns = 0;
    let totalLen = 0;
    for (let i = 2; i < pts.length; i++) {
      const dx1 = pts[i - 1].x - pts[i - 2].x;
      const dy1 = pts[i - 1].y - pts[i - 2].y;
      const dx2 = pts[i].x - pts[i - 1].x;
      const dy2 = pts[i].y - pts[i - 1].y;
      const l1 = Math.hypot(dx1, dy1);
      const l2 = Math.hypot(dx2, dy2);
      totalLen += l2;
      if (l1 > 3 && l2 > 3) {
        const dot = (dx1 * dx2 + dy1 * dy2) / (l1 * l2);
        if (dot < 0.35) turns++;
      }
    }

    let shape: 'triangle' | 'circle' | 'zigzag' | 'spiral' = 'triangle';
    if (closeDist < 28 && totalLen > 120 && turns <= 4) {
      shape = 'circle';
    } else if (turns >= 5 && closeDist > 30) {
      shape = 'zigzag';
    } else if (totalLen > 240) {
      shape = 'spiral';
    } else {
      shape = 'triangle';
    }

    setLastLabel(`Sigil cast: ${shape} (+15% power)`);
    onCastShape(shape);
    setTimeout(clearCanvas, 260);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    drawingRef.current = true;
    pointsRef.current = [{ x: e.clientX - rect.left, y: e.clientY - rect.top }];
    clearCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const pts = pointsRef.current;
    const prev = pts[pts.length - 1];
    pts.push(pt);

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && prev) {
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    e.stopPropagation();
    drawingRef.current = false;
    recognizeAndCast(pointsRef.current);
    pointsRef.current = [];
  };

  return (
    <div className="bg-[#0b0e14]/92 border border-[#d6bd92]/25 rounded-md p-2.5 w-[210px] pointer-events-auto">
      <div className="flex items-center justify-between text-[11px] text-[#c9bfa9] mb-1.5">
        <span className="font-medium">Sigil-Cast Pad</span>
        <span className="text-[#eab308] font-mono-num">+15%</span>
      </div>
      <canvas
        ref={canvasRef}
        width={188}
        height={116}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="w-full h-[116px] rounded bg-[#07090d] border border-[#d6bd92]/15 cursor-crosshair touch-none"
      />
      <div className="text-[10px] text-[#9c9486] mt-1.5 truncate">{lastLabel}</div>
    </div>
  );
};
