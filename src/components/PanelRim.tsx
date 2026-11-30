import { useEffect, useRef } from 'react';
import { useLibrary } from '../context/LibraryContext';
import { useTheme } from '../context/ThemeContext';
import { useUiState } from '../lib/uiState';

// The rim's corner (the page theme's panel is rounded: mountPanel.tsx) and line.
const RADIUS = 10;
const LINE = 2;
// One lap of the light around the panel, and how long its glow takes to fade after.
const LAP_MS = 900;
const FADE_MS = 500;

/**
 * The page theme's rim: a thin line in the theme's ink around the panel, drawn on a canvas
 * laid over it (it takes no click). When media is detected, or the page shows something
 * saved, a light runs once around it. Still between those: no frame is drawn while nothing
 * happens, and with reduced motion the rim only brightens for a moment.
 */
export function PanelRim() {
  const { colors } = useTheme();
  const { state } = useLibrary();
  const [focus] = useUiState('savedFocus');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef<(lit?: boolean) => void>(() => {});
  const ink = colors.hoverBg;

  // The rim at rest, redrawn when the panel is resized or the ink changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    let frame = 0;
    const path = (width: number, height: number) => {
      context.beginPath();
      context.roundRect(LINE / 2, LINE / 2, width - LINE, height - LINE, RADIUS);
    };
    const rest = (alpha = 0.45) => {
      const { width, height } = canvas.getBoundingClientRect();
      context.clearRect(0, 0, width, height);
      context.setLineDash([]);
      context.shadowBlur = 0;
      context.globalAlpha = alpha;
      context.strokeStyle = ink;
      context.lineWidth = LINE;
      path(width, height);
      context.stroke();
      context.globalAlpha = 1;
      return { width, height };
    };
    const fit = () => {
      const { width, height } = canvas.getBoundingClientRect();
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      rest();
    };
    drawRef.current = (lit = true) => {
      cancelAnimationFrame(frame);
      if (!lit) return void rest();
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const start = performance.now();
      const step = (now: number) => {
        const elapsed = now - start;
        if (elapsed >= LAP_MS + FADE_MS) return void rest();
        const fade = elapsed < LAP_MS ? 1 : 1 - (elapsed - LAP_MS) / FADE_MS;
        const { width, height } = rest(0.45 + 0.4 * fade);
        if (!still && elapsed < LAP_MS) {
          const around = 2 * (width + height);
          context.setLineDash([around * 0.18, around]);
          context.lineDashOffset = -around * (elapsed / LAP_MS);
          context.shadowColor = ink;
          context.shadowBlur = 10;
          context.lineWidth = LINE + 1;
          path(width, height);
          context.stroke();
        }
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    };
    const resized = new ResizeObserver(fit);
    resized.observe(canvas);
    fit();
    return () => {
      resized.disconnect();
      cancelAnimationFrame(frame);
      drawRef.current = () => {};
    };
  }, [ink]);

  // More media detected than at the last look, or saved items the page just showed: one lap.
  const detected = state.detected.length;
  const seen = useRef(detected);
  useEffect(() => {
    if (detected > seen.current) drawRef.current();
    seen.current = detected;
  }, [detected]);
  const marked = focus.length;
  useEffect(() => { if (marked) drawRef.current(); }, [marked]);

  return <canvas ref={canvasRef} aria-hidden data-panel-rim
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 4 }} />;
}
