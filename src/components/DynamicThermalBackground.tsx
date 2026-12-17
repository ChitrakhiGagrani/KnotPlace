import React, { useEffect, useRef } from 'react';

/**
 * Light-theme dynamic ambient thermal-contour background.
 * Renders subtle warm marigold vs winter glacier wave isolines and gentle drifting particles
 * on a porcelain daylight backdrop without competing with foreground typography.
 */
export const DynamicThermalBackground: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = 1200;
    let height = 700;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth || 1200;
      height = parent.clientHeight || 700;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const drawFrame = (tSec: number) => {
      ctx.clearRect(0, 0, width, height);

      // Soft warm marigold thermal bloom (bottom-left / center-left)
      const warmX = width * (0.26 + Math.sin(tSec * 0.25) * 0.04);
      const warmY = height * (0.42 + Math.cos(tSec * 0.2) * 0.05);
      const warmGrad = ctx.createRadialGradient(warmX, warmY, 20, warmX, warmY, width * 0.45);
      warmGrad.addColorStop(0, 'rgba(251, 191, 36, 0.20)');
      warmGrad.addColorStop(0.45, 'rgba(245, 158, 11, 0.08)');
      warmGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = warmGrad;
      ctx.fillRect(0, 0, width, height);

      // Crisp winter glacier draft bloom (top-right / far-right)
      const coolX = width * (0.82 + Math.cos(tSec * 0.22) * 0.04);
      const coolY = height * (0.28 + Math.sin(tSec * 0.28) * 0.05);
      const coolGrad = ctx.createRadialGradient(coolX, coolY, 20, coolX, coolY, width * 0.42);
      coolGrad.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
      coolGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.06)');
      coolGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = coolGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural blueprint dot grid
      ctx.fillStyle = 'rgba(15, 23, 42, 0.06)';
      const step = 34;
      for (let y = 16; y < height; y += step) {
        for (let x = 16; x < width; x += step) {
          ctx.beginPath();
          ctx.arc(x, y, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Flowing thermal isoline curves
      const lineCount = 6;
      for (let i = 0; i < lineCount; i++) {
        const ratio = i / (lineCount - 1);
        ctx.beginPath();
        ctx.strokeStyle =
          i < 3
            ? `rgba(217, 119, 6, ${0.07 + ratio * 0.04})`
            : `rgba(2, 132, 199, ${0.07 + (1 - ratio) * 0.04})`;
        ctx.lineWidth = 1.25;

        for (let x = 0; x <= width; x += 24) {
          const yBase = height * (0.18 + ratio * 0.68);
          const wave =
            Math.sin(x * 0.0045 + tSec * 0.4 + i * 0.9) * 18 +
            Math.cos(x * 0.0022 - tSec * 0.28 + i) * 12;
          const y = yBase + wave;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    };

    if (prefersReduced) {
      drawFrame(0);
    } else {
      const start = performance.now();
      const loop = (now: number) => {
        drawFrame((now - start) / 1000);
        rafId = requestAnimationFrame(loop);
      };
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
};
