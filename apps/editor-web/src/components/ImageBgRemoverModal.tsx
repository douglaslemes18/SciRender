import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cpu,
  Eraser,
  Loader2,
  Paintbrush,
  Pipette,
  RotateCcw,
  Sparkles,
  Undo2,
  Wand2,
  X
} from 'lucide-react';
import { runAiBackgroundMask, type BgAiEngine } from '../lib/bg-ai-client.js';
import { useI18n } from '../lib/i18n.js';
import { detectHardwareProfile } from '../lib/ocr-client.js';
import { useModalA11y } from '../lib/useModalA11y.js';

type BgTool = 'wand' | 'eyedropper' | 'erase' | 'restore';
type AutoMode = 'flood' | 'global';
type PreviewBackdrop = 'checker' | 'white' | 'dark';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface ImageBgRemoverModalProps {
  open: boolean;
  mode: 'insert' | 'edit';
  title: string;
  sourceDataUrl: string;
  onCancel: () => void;
  onKeepOriginal: () => void;
  onApply: (transparentPngDataUrl: string, width: number, height: number, originalDataUrl: string) => void;
}

const MAX_EDIT_DIM = 1400;

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Weighted perceptual RGB distance (0..~441)
  return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114) * 1.732;
}

function rgbToHex({ r, g, b }: Rgb): string {
  const to = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function hexToRgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { r: 255, g: 255, b: 255 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0
  };
}

function detectCornerColor(data: Uint8ClampedArray, w: number, h: number): Rgb {
  const pts: Array<[number, number]> = [
    [0, 0],
    [w - 1, 0],
    [0, h - 1],
    [w - 1, h - 1]
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const [x, y] of pts) {
    const i = (y * w + x) * 4;
    if ((data[i + 3] ?? 255) < 16) continue;
    r += data[i] ?? 255;
    g += data[i + 1] ?? 255;
    b += data[i + 2] ?? 255;
    n += 1;
  }
  if (n === 0) return { r: 255, g: 255, b: 255 };
  return { r: Math.round(r / n), g: Math.round(g / n), b: Math.round(b / n) };
}

/** Measures trimmed border color deviation (robust to 1-2 dark edge pixels and transparent PNG borders). */
function computeEdgeVariance(data: Uint8ClampedArray, w: number, h: number): number {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(w / 12));
  const stepY = Math.max(1, Math.floor(h / 12));
  for (let x = 0; x < w; x += stepX) {
    for (const y of [0, Math.max(0, h - 1)]) {
      const i = (y * w + x) * 4;
      if ((data[i + 3] ?? 255) > 20) samples.push([data[i] ?? 255, data[i + 1] ?? 255, data[i + 2] ?? 255]);
    }
  }
  for (let y = 0; y < h; y += stepY) {
    for (const x of [0, Math.max(0, w - 1)]) {
      const i = (y * w + x) * 4;
      if ((data[i + 3] ?? 255) > 20) samples.push([data[i] ?? 255, data[i + 1] ?? 255, data[i + 2] ?? 255]);
    }
  }
  // Transparent PNG border (<8 opaque edge pixels) is NOT a solid flat background
  if (samples.length < 8) return 999;
  const rs = samples.map((s) => s[0]).sort((a, b) => a - b);
  const gs = samples.map((s) => s[1]).sort((a, b) => a - b);
  const bs = samples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(samples.length / 2);
  const mr = rs[mid] ?? 255;
  const mg = gs[mid] ?? 255;
  const mb = bs[mid] ?? 255;
  const dists = samples
    .map(([r, g, b]) => Math.hypot(r - mr, g - mg, b - mb))
    .sort((a, b) => a - b);
  // 80th percentile distance ignores a few stray foreground/border pixels
  return dists[Math.floor(dists.length * 0.8)] ?? 999;
}

function measureOpaqueRatio(mask: Uint8Array): number {
  if (mask.length === 0) return 0;
  let opaque = 0;
  for (let i = 0; i < mask.length; i += 1) {
    if ((mask[i] ?? 0) > 20) opaque += 1;
  }
  return opaque / mask.length;
}

/**
 * Computes a new alpha mask (0..255 per pixel) removing background from edges (flood fill)
 * or globally across the image with soft feathering around tolerance boundary.
 */
function computeAutoMask(
  origData: Uint8ClampedArray,
  w: number,
  h: number,
  target: Rgb,
  tolerance: number,
  feather: number,
  autoMode: AutoMode
): Uint8Array {
  const count = w * h;
  const mask = new Uint8Array(count);
  for (let i = 0; i < count; i += 1) {
    mask[i] = origData[i * 4 + 3] ?? 255;
  }

  const hardT = Math.max(0, tolerance);
  const softEnd = hardT + Math.max(0, feather);

  const alphaFactorFor = (dist: number): number => {
    if (dist <= hardT) return 0;
    if (feather > 0 && dist < softEnd) {
      return Math.round(((dist - hardT) / feather) * 255);
    }
    return 255;
  };

  if (autoMode === 'global') {
    for (let i = 0; i < count; i += 1) {
      const idx = i * 4;
      const dist = colorDist(origData[idx] ?? 0, origData[idx + 1] ?? 0, origData[idx + 2] ?? 0, target.r, target.g, target.b);
      const factor = alphaFactorFor(dist);
      if (factor < 255) {
        mask[i] = Math.round(((origData[idx + 3] ?? 255) * factor) / 255);
      }
    }
    return mask;
  }

  // Edge-connected BFS flood fill: ideal for scientific figures because it preserves internal whites!
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    const a = origData[idx + 3] ?? 255;
    const dist = colorDist(origData[idx] ?? 0, origData[idx + 1] ?? 0, origData[idx + 2] ?? 0, target.r, target.g, target.b);
    if (a < 16 || dist <= hardT) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x += 1) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 0; y < h; y += 1) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++]!;
    mask[p] = 0;
    const x = p % w;
    const y = (p - x) / w;

    const neighbors: number[] = [];
    if (x > 0) neighbors.push(p - 1);
    if (x < w - 1) neighbors.push(p + 1);
    if (y > 0) neighbors.push(p - w);
    if (y < h - 1) neighbors.push(p + w);

    for (const np of neighbors) {
      if (visited[np]) continue;
      visited[np] = 1;
      const idx = np * 4;
      const a = origData[idx + 3] ?? 255;
      const dist = colorDist(origData[idx] ?? 0, origData[idx + 1] ?? 0, origData[idx + 2] ?? 0, target.r, target.g, target.b);
      if (a < 16 || dist <= hardT) {
        queue[tail++] = np;
      } else if (feather > 0 && dist < softEnd) {
        const factor = alphaFactorFor(dist);
        mask[np] = Math.min(mask[np] ?? 255, Math.round((a * factor) / 255));
      }
    }
  }

  return mask;
}

/**
 * Connected flood-fill erase starting from a user click (for trapped interior background islands).
 */
function applyWandAtPixel(
  origData: Uint8ClampedArray,
  mask: Uint8Array,
  w: number,
  h: number,
  startX: number,
  startY: number,
  tolerance: number,
  feather: number
): Uint8Array {
  const next = new Uint8Array(mask);
  const count = w * h;
  const sx = Math.max(0, Math.min(w - 1, startX));
  const sy = Math.max(0, Math.min(h - 1, startY));
  const sp = sy * w + sx;
  const si = sp * 4;
  const target: Rgb = {
    r: origData[si] ?? 255,
    g: origData[si + 1] ?? 255,
    b: origData[si + 2] ?? 255
  };

  const hardT = Math.max(2, tolerance);
  const softEnd = hardT + Math.max(0, feather);
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let head = 0;
  let tail = 0;
  visited[sp] = 1;
  queue[tail++] = sp;

  while (head < tail) {
    const p = queue[head++]!;
    next[p] = 0;
    const x = p % w;
    const y = (p - x) / w;
    const neighbors: number[] = [];
    if (x > 0) neighbors.push(p - 1);
    if (x < w - 1) neighbors.push(p + 1);
    if (y > 0) neighbors.push(p - w);
    if (y < h - 1) neighbors.push(p + w);

    for (const np of neighbors) {
      if (visited[np]) continue;
      visited[np] = 1;
      const idx = np * 4;
      const dist = colorDist(origData[idx] ?? 0, origData[idx + 1] ?? 0, origData[idx + 2] ?? 0, target.r, target.g, target.b);
      if (dist <= hardT) {
        queue[tail++] = np;
      } else if (feather > 0 && dist < softEnd) {
        const factor = Math.round(((dist - hardT) / feather) * 255);
        next[np] = Math.min(next[np] ?? 255, Math.round(((origData[idx + 3] ?? 255) * factor) / 255));
      }
    }
  }

  return next;
}

export function ImageBgRemoverModal({
  open,
  mode,
  title,
  sourceDataUrl,
  onCancel,
  onKeepOriginal,
  onApply
}: ImageBgRemoverModalProps) {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onCancel);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const origImageDataRef = useRef<ImageData | null>(null);
  const maskRef = useRef<Uint8Array | null>(null);
  const historyRef = useRef<Uint8Array[]>([]);
  const dimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const paintingRef = useRef(false);
  const aiAbortRef = useRef<AbortController | null>(null);

  const [ready, setReady] = useState(false);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [tool, setTool] = useState<BgTool>('restore');
  const [autoMode, setAutoMode] = useState<AutoMode>('flood');
  const [targetHex, setTargetHex] = useState('#ffffff');
  const [tolerance, setTolerance] = useState(28);
  const [feather, setFeather] = useState(10);
  const [brushSize, setBrushSize] = useState(22);
  const [backdrop, setBackdrop] = useState<PreviewBackdrop>('checker');
  const [undoCount, setUndoCount] = useState(0);
  const [transparentPct, setTransparentPct] = useState(0);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiProgress, setAiProgress] = useState<{ label: string; pct: number } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [flatSolidBg, setFlatSolidBg] = useState(false);
  const hw = detectHardwareProfile();
  const [aiEngine, setAiEngine] = useState<BgAiEngine>(() => (hw.hasWebGpu ? 'ben2' : 'rmbg'));

  const paintPreview = useCallback(() => {
    const canvas = canvasRef.current;
    const orig = origImageDataRef.current;
    const mask = maskRef.current;
    if (!canvas || !orig || !mask) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const out = new ImageData(new Uint8ClampedArray(orig.data), orig.width, orig.height);
    let cleared = 0;
    const total = orig.width * orig.height;
    for (let i = 0; i < total; i += 1) {
      const a = mask[i] ?? 255;
      out.data[i * 4 + 3] = a;
      if (a < 24) cleared += 1;
    }
    ctx.putImageData(out, 0, 0);
    setTransparentPct(total > 0 ? Math.round((cleared / total) * 100) : 0);
  }, []);

  const pushHistory = useCallback(() => {
    if (!maskRef.current) return;
    historyRef.current.push(new Uint8Array(maskRef.current));
    if (historyRef.current.length > 20) historyRef.current.shift();
    setUndoCount(historyRef.current.length);
  }, []);

  const runAuto = useCallback(
    (hex: string, tol: number, fth: number, am: AutoMode, recordHistory = true) => {
      const orig = origImageDataRef.current;
      if (!orig) return;
      if (recordHistory) pushHistory();
      maskRef.current = computeAutoMask(orig.data, orig.width, orig.height, hexToRgb(hex), tol, fth, am);
      paintPreview();
    },
    [paintPreview, pushHistory]
  );

  // Load source image into offscreen ImageData when opened
  useEffect(() => {
    if (!open || !sourceDataUrl) return;
    let cancelled = false;
    setReady(false);
    historyRef.current = [];
    setUndoCount(0);

    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const scale = Math.min(1, MAX_EDIT_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 200) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 200) * scale));
      const temp = document.createElement('canvas');
      temp.width = w;
      temp.height = h;
      const tctx = temp.getContext('2d');
      if (!tctx) return;
      tctx.drawImage(img, 0, 0, w, h);
      const imageData = tctx.getImageData(0, 0, w, h);

      origImageDataRef.current = imageData;
      dimsRef.current = { w, h };
      setDims({ w, h });

      const detected = detectCornerColor(imageData.data, w, h);
      const edgeStd = computeEdgeVariance(imageData.data, w, h);
      setFlatSolidBg(edgeStd < 22);
      const hex = rgbToHex(detected);
      setTargetHex(hex);

      // Default to instant edge flood fill preview with sanity check
      const floodMask = computeAutoMask(imageData.data, w, h, detected, 28, 10, 'flood');
      const floodOpaque = measureOpaqueRatio(floodMask);
      if (floodOpaque < 0.02) {
        // Flood fill wiped image (low-contrast diagram) — preserve original safely
        const origMask = new Uint8Array(w * h);
        for (let i = 0; i < origMask.length; i += 1) origMask[i] = imageData.data[i * 4 + 3] ?? 255;
        maskRef.current = origMask;
        setAiNotice(
          en
            ? 'Low-contrast background detected — kept original image so nothing was erased. Lower tolerance or use Eraser/Wand.'
            : 'Fundo de baixo contraste detectado — mantida a imagem original para evitar apagar tudo. Reduza a tolerância ou use Borracha/Varinha.'
        );
      } else {
        maskRef.current = floodMask;
        setAiNotice(null);
      }
      setTolerance(28);
      setFeather(10);
      setAutoMode('flood');
      setReady(true);
    };
    img.onerror = () => {
      if (cancelled) return;
      setAiError(en ? 'Could not decode image for background editing.' : 'Não foi possível decodificar a imagem para edição de fundo.');
      setReady(false);
    };
    img.src = sourceDataUrl;

    return () => {
      cancelled = true;
    };
  }, [open, sourceDataUrl]);

  // Cancel any in-flight AI worker and release heavy image buffers when closing or switching source
  useEffect(() => {
    if (!open) {
      aiAbortRef.current?.abort();
      aiAbortRef.current = null;
      historyRef.current = [];
      origImageDataRef.current = null;
      maskRef.current = null;
      setUndoCount(0);
      setAiRunning(false);
      setAiProgress(null);
      setAiPanelOpen(false);
      setAiError(null);
      setAiNotice(null);
    }
  }, [open]);

  useEffect(() => {
    // Abort stale AI runs if target image changes while modal stays open
    return () => {
      aiAbortRef.current?.abort();
    };
  }, [sourceDataUrl]);

  const handleRunAiBg = async () => {
    if (!sourceDataUrl || aiRunning) return;
    setAiRunning(true);
    setAiError(null);
    setAiProgress({ label: en ? 'Starting AI model…' : 'Iniciando modelo IA…', pct: 4 });
    const ac = new AbortController();
    aiAbortRef.current = ac;

    try {
      const res = await runAiBackgroundMask(sourceDataUrl, {
        engine: aiEngine,
        signal: ac.signal,
        onProgress: (label, pct) => {
          if (aiAbortRef.current === ac && !ac.signal.aborted) {
            setAiProgress({ label, pct });
          }
        }
      });
      if (ac.signal.aborted || aiAbortRef.current !== ac) return;
      const orig = origImageDataRef.current;
      if (!orig) return;

      // Scale returned alpha mask smoothly to current preview dimensions
      const mCanvas = document.createElement('canvas');
      mCanvas.width = res.width;
      mCanvas.height = res.height;
      const mCtx = mCanvas.getContext('2d');
      if (!mCtx) throw new Error('Canvas unavailable');
      const mImg = mCtx.createImageData(res.width, res.height);
      for (let i = 0; i < res.width * res.height; i++) {
        const a = res.alpha[i] ?? 255;
        mImg.data[i * 4] = a;
        mImg.data[i * 4 + 1] = a;
        mImg.data[i * 4 + 2] = a;
        mImg.data[i * 4 + 3] = 255;
      }
      mCtx.putImageData(mImg, 0, 0);

      const sCanvas = document.createElement('canvas');
      sCanvas.width = orig.width;
      sCanvas.height = orig.height;
      const sCtx = sCanvas.getContext('2d');
      if (!sCtx) throw new Error('Canvas unavailable');
      sCtx.drawImage(mCanvas, 0, 0, orig.width, orig.height);
      const scaled = sCtx.getImageData(0, 0, orig.width, orig.height);

      const nextMask = new Uint8Array(orig.width * orig.height);
      for (let i = 0; i < nextMask.length; i++) {
        const origA = orig.data[i * 4 + 3] ?? 255;
        nextMask[i] = Math.round(((scaled.data[i * 4] ?? 255) * origA) / 255);
      }

      // Sanity check: reject degenerate AI masks that wipe everything (<2%) or remove nothing (>98%)
      const opaqueRatio = measureOpaqueRatio(nextMask);
      if (opaqueRatio < 0.02 || opaqueRatio > 0.98) {
        const fallbackFlood = computeAutoMask(orig.data, orig.width, orig.height, hexToRgb(targetHex), tolerance, feather, 'flood');
        const fallbackOpaque = measureOpaqueRatio(fallbackFlood);
        if (opaqueRatio < 0.02) {
          if (fallbackOpaque >= 0.02 && fallbackOpaque <= 0.98) {
            pushHistory();
            maskRef.current = fallbackFlood;
            paintPreview();
            setAiError(
              en
                ? 'AI mask erased nearly the entire image (<2% left). Reverted automatically to Solid Background (flood fill) to protect your image.'
                : 'A máscara da IA apagou quase toda a imagem (<2% visível). Revertido automaticamente para Fundo Sólido (flood fill) para proteger sua imagem.'
            );
          } else {
            setAiError(
              en
                ? 'AI mask erased nearly the entire image (<2% left). Original image was kept safely.'
                : 'A máscara da IA apagou quase toda a imagem (<2% visível). A imagem atual foi mantida com segurança.'
            );
          }
        } else {
          setAiError(
            en
              ? 'AI did not detect a separable background (>98% opaque). Try Solid Background (flood fill) with the tolerance slider.'
              : 'A IA não detectou um fundo separável (>98% opaco). Use Fundo Sólido (flood fill) com o controle de tolerância.'
          );
        }
        return;
      }

      pushHistory();
      maskRef.current = nextMask;
      paintPreview();
      setAiNotice(
        en
          ? `AI cutout applied (${Math.round((1 - opaqueRatio) * 100)}% removed). You can restore Original in 1 click anytime.`
          : `Recorte por IA aplicado (${Math.round((1 - opaqueRatio) * 100)}% removido). Você pode restaurar Original em 1 clique.`
      );
      setAiPanelOpen(false);
    } catch (err) {
      if (!ac.signal.aborted) {
        setAiError(
          en
            ? `AI mode failed (${err instanceof Error ? err.message : String(err)}). Reverted safely to fast color/tolerance mode.`
            : `Modo IA falhou (${err instanceof Error ? err.message : String(err)}). Mantido o modo rápido por cor/tolerância.`
        );
      }
    } finally {
      if (aiAbortRef.current === ac) {
        setAiRunning(false);
        setAiProgress(null);
        aiAbortRef.current = null;
      }
    }
  };

  // Paint initial preview once canvas mounts with dimensions
  useEffect(() => {
    if (ready && canvasRef.current) {
      paintPreview();
    }
  }, [ready, dims, paintPreview]);

  if (!open) return null;

  const getPixelCoords = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: Math.floor((e.clientX - rect.left) * scaleX),
      y: Math.floor((e.clientY - rect.top) * scaleY)
    };
  };

  const paintBrushAt = (cx: number, cy: number, kind: 'erase' | 'restore') => {
    const orig = origImageDataRef.current;
    const mask = maskRef.current;
    if (!orig || !mask) return;
    const { w, h } = dimsRef.current;
    const radius = Math.max(2, Math.round(brushSize * (Math.max(w, h) / 480)));
    const r2 = radius * radius;
    const minX = Math.max(0, cx - radius);
    const maxX = Math.min(w - 1, cx + radius);
    const minY = Math.max(0, cy - radius);
    const maxY = Math.min(h - 1, cy + radius);

    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const dx = x - cx;
        const dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const p = y * w + x;
        const edge = Math.sqrt(d2) / radius;
        const hardness = edge < 0.7 ? 1 : (1 - edge) / 0.3;
        if (kind === 'erase') {
          mask[p] = Math.min(mask[p] ?? 255, Math.round((1 - hardness) * 255));
        } else {
          const origAlpha = orig.data[p * 4 + 3] ?? 255;
          mask[p] = Math.max(mask[p] ?? 0, Math.round(origAlpha * hardness));
        }
      }
    }
    paintPreview();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready || !origImageDataRef.current || !maskRef.current) return;
    const { x, y } = getPixelCoords(e);
    const { w, h } = dimsRef.current;
    if (x < 0 || y < 0 || x >= w || y >= h) return;

    if (tool === 'eyedropper') {
      const idx = (y * w + x) * 4;
      const picked = rgbToHex({
        r: origImageDataRef.current.data[idx] ?? 255,
        g: origImageDataRef.current.data[idx + 1] ?? 255,
        b: origImageDataRef.current.data[idx + 2] ?? 255
      });
      setTargetHex(picked);
      runAuto(picked, tolerance, feather, autoMode, true);
      return;
    }

    if (tool === 'wand') {
      pushHistory();
      maskRef.current = applyWandAtPixel(
        origImageDataRef.current.data,
        maskRef.current,
        w,
        h,
        x,
        y,
        tolerance,
        feather
      );
      paintPreview();
      return;
    }

    // Brush erase / restore
    pushHistory();
    paintingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    paintBrushAt(x, y, tool);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!paintingRef.current || (tool !== 'erase' && tool !== 'restore')) return;
    const { x, y } = getPixelCoords(e);
    paintBrushAt(x, y, tool);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!paintingRef.current) return;
    paintingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleUndo = () => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    maskRef.current = prev;
    setUndoCount(historyRef.current.length);
    paintPreview();
  };

  const handleRestoreOriginal = () => {
    const orig = origImageDataRef.current;
    if (!orig) return;
    aiAbortRef.current?.abort();
    setAiPanelOpen(false);
    setAiError(null);
    setAiNotice(null);
    pushHistory();
    const mask = new Uint8Array(orig.width * orig.height);
    for (let i = 0; i < mask.length; i += 1) {
      mask[i] = orig.data[i * 4 + 3] ?? 255;
    }
    maskRef.current = mask;
    paintPreview();
  };

  const handleApply = () => {
    const canvas = canvasRef.current;
    const mask = maskRef.current;
    const orig = origImageDataRef.current;
    if (!canvas || !mask || !orig) return;
    // Compare against original opaque pixels so sparse thin icons on transparent canvases aren't falsely rejected
    let origOpaque = 0;
    let nextOpaque = 0;
    for (let i = 0; i < mask.length; i += 1) {
      if ((orig.data[i * 4 + 3] ?? 255) > 20) origOpaque += 1;
      if ((mask[i] ?? 0) > 20) nextOpaque += 1;
    }
    const retainedRatio = origOpaque > 0 ? nextOpaque / origOpaque : 1;
    if (nextOpaque === 0 || retainedRatio < 0.015) {
      setAiError(
        en
          ? 'Cannot apply an almost empty image (<1.5% of original retained). Click "Original" or lower tolerance.'
          : 'Evitado aplicar imagem quase vazia (<1,5% do original mantido). Clique em “Original” ou reduza a tolerância.'
      );
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    onApply(dataUrl, dimsRef.current.w, dimsRef.current.h, sourceDataUrl);
  };

  const backdropStyle: React.CSSProperties =
    backdrop === 'checker'
      ? {
          backgroundImage:
            'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
          backgroundColor: '#f8fafc'
        }
      : backdrop === 'white'
      ? { backgroundColor: '#ffffff' }
      : { backgroundColor: '#0f172a' };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bg-remover-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="bg-remover-title" className="truncate text-[13px] font-semibold text-slate-950 sm:text-sm">
                {t('bg.title')} — {title}
              </h2>
              <p className="hidden truncate text-[11px] text-slate-500 sm:block">
                {t('bg.subtitleLocal')} · {transparentPct}% {t('bg.transparent')} · {dims.w}×{dims.h} px
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('common.close')}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="sf-scroll-touch flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
          {/* Left: Interactive Canvas Preview */}
          <div className="flex min-h-[200px] flex-col bg-slate-100 p-3 md:min-h-0 md:flex-1 md:p-4">
            <div
              className="relative flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-300 p-1 shadow-inner"
              style={backdropStyle}
            >
              {!ready ? (
                <span className="text-xs text-slate-500">{t('bg.processing')}</span>
              ) : (
                <canvas
                  ref={canvasRef}
                  width={dims.w}
                  height={dims.h}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`block h-auto max-h-[38dvh] w-auto max-w-full touch-none md:max-h-[60vh] ${
                    tool === 'eyedropper' || tool === 'wand' ? 'cursor-crosshair' : 'cursor-cell'
                  }`}
                />
              )}
            </div>
            {(aiNotice || (aiError && !aiPanelOpen)) && (
              <div className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${aiError && !aiPanelOpen ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                {aiError && !aiPanelOpen ? aiError : aiNotice}
              </div>
            )}

            {/* Preview Backdrop Switcher */}
            <div className="mt-2.5 flex items-center justify-between text-[11px]">
              <span className="text-slate-600">
                {tool === 'restore' && t('bg.hint.restore')}
                {tool === 'erase' && t('bg.hint.erase')}
                {tool === 'wand' && t('bg.hint.wand')}
                {tool === 'eyedropper' && t('bg.hint.eyedropper')}
              </span>
              <div className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-[10px]">
                {(
                  [
                    { id: 'checker', label: t('bg.checker') },
                    { id: 'white', label: t('bg.white') },
                    { id: 'dark', label: t('bg.dark') }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBackdrop(opt.id)}
                    className={`sf-focus rounded px-2 py-0.5 font-medium ${
                      backdrop === opt.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Controls */}
          <div className="sf-scroll flex w-full shrink-0 flex-col gap-3.5 border-t border-slate-200 bg-white p-3.5 text-xs md:w-[272px] md:overflow-y-auto md:border-t-0 md:border-l md:p-4">
            {/* Non-destructive 3-mode quick selector: Original / Solid BG / AI */}
            <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                  {en ? 'Cutout mode' : 'Modo de recorte'}
                </span>
                <span className="rounded bg-white px-1.5 py-0.5 text-[9px] font-medium text-teal-800 ring-1 ring-slate-200">
                  {transparentPct}% {en ? 'removed' : 'remov.'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setAiError(null);
                    setAiNotice(null);
                    handleRestoreOriginal();
                  }}
                  className="sf-focus min-h-[34px] rounded-lg border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {en ? 'Original' : 'Original'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    aiAbortRef.current?.abort();
                    setAiPanelOpen(false);
                    setAiError(null);
                    setAiNotice(null);
                    const orig = origImageDataRef.current;
                    if (!orig) return;
                    pushHistory();
                    maskRef.current = computeAutoMask(orig.data, orig.width, orig.height, hexToRgb(targetHex), tolerance, feather, 'flood');
                    setAutoMode('flood');
                    paintPreview();
                  }}
                  className={`sf-focus min-h-[34px] rounded-lg border px-1.5 text-[10px] font-semibold transition-colors ${
                    !aiPanelOpen ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {en ? 'Solid BG' : 'Fundo sólido'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiError(null);
                    setAiPanelOpen(true);
                  }}
                  className={`sf-focus flex min-h-[34px] items-center justify-center gap-1 rounded-lg border px-1.5 text-[10px] font-semibold transition-colors ${
                    aiPanelOpen ? 'border-teal-500 bg-teal-700 text-white' : 'border-teal-200 bg-white text-teal-800 hover:bg-teal-50'
                  }`}
                >
                  <Cpu className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{en ? 'AI' : 'IA'}</span>
                </button>
              </div>
              {flatSolidBg && !aiPanelOpen && (
                <p className="rounded-md bg-teal-50/70 px-2 py-1 text-[10px] leading-snug text-teal-900">
                  {en
                    ? 'Uniform solid background detected — Solid BG (flood fill) is recommended over AI for sharper edges.'
                    : 'Fundo sólido uniforme detectado — recomendado usar Fundo sólido (flood fill) em vez de IA para preservar traços.'}
                </p>
              )}
              {aiPanelOpen && (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-[10px] text-amber-950">
                  <div className="space-y-1">
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-amber-900/80">
                      {en ? 'Choose local AI model' : 'Escolher modelo de IA local'}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        disabled={!hw.hasWebGpu || aiRunning}
                        onClick={() => setAiEngine('ben2')}
                        title={
                          hw.hasWebGpu
                            ? en ? 'Studio-grade cutouts for glass & fine edges (MIT)' : 'Melhor recorte para vidro e bordas finas (MIT)'
                            : en ? 'Requires WebGPU' : 'Requer WebGPU'
                        }
                        className={`sf-focus rounded-md border px-2 py-1 text-left leading-tight transition-colors disabled:opacity-40 ${
                          aiEngine === 'ben2'
                            ? 'border-teal-600 bg-white text-teal-900 ring-1 ring-teal-500'
                            : 'border-amber-200 bg-white/70 text-slate-700 hover:border-teal-400'
                        }`}
                      >
                        <div className="font-semibold">BEN2 (MIT)</div>
                        <div className="text-[8.5px] text-slate-500">
                          {hw.hasWebGpu ? '~209 MB · GPU' : en ? 'No WebGPU' : 'Sem WebGPU'}
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={aiRunning}
                        onClick={() => setAiEngine('rmbg')}
                        className={`sf-focus rounded-md border px-2 py-1 text-left leading-tight transition-colors disabled:opacity-40 ${
                          aiEngine === 'rmbg'
                            ? 'border-teal-600 bg-white text-teal-900 ring-1 ring-teal-500'
                            : 'border-amber-200 bg-white/70 text-slate-700 hover:border-teal-400'
                        }`}
                      >
                        <div className="font-semibold">RMBG-1.4</div>
                        <div className="text-[8.5px] text-slate-500">~45 MB · CPU</div>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-start gap-1.5 font-semibold">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>
                      {aiEngine === 'ben2'
                        ? en
                          ? 'One-time download: ~209 MB (BEN2 MIT · WebGPU fp16)'
                          : 'Download único: ~209 MB (BEN2 MIT · WebGPU fp16)'
                        : en
                        ? 'One-time download: ~45 MB (RMBG-1.4 q8 · WASM)'
                        : 'Download único: ~45 MB (RMBG-1.4 q8 · WASM)'}
                    </span>
                  </div>
                  <p className="leading-snug text-amber-900/90">
                    {hw.isMobileLike
                      ? en
                        ? 'Phone detected: AI segmentation (1024×1024) may be slow and use high RAM/battery. Prefer Solid BG for diagrams.'
                        : 'Celular detectado: a IA (1024×1024) pode ficar lenta e usar bastante memória/bateria. Prefira Fundo sólido em diagramas.'
                      : hw.hasWebGpu
                        ? en
                          ? 'WebGPU detected — cached locally for offline reuse.'
                          : 'WebGPU disponível — salvo em cache local para reuso.'
                        : en
                          ? 'No WebGPU: runs on CPU/WASM, may be slower on complex photos.'
                          : 'Sem WebGPU: executa em CPU/WASM, pode ficar mais lento em fotos complexas.'}
                  </p>
                  {aiRunning && aiProgress && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between font-medium">
                        <span className="flex items-center gap-1 truncate">
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          {aiProgress.label}
                        </span>
                        <span className="tabular-nums">{aiProgress.pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70">
                        <div className="h-full bg-teal-600" style={{ width: `${Math.max(4, aiProgress.pct)}%` }} />
                      </div>
                    </div>
                  )}
                  {aiError && (
                    <div className="rounded border border-red-200 bg-red-50 p-1.5 text-[10px] text-red-900">
                      {aiError}
                    </div>
                  )}
                  <div className="flex gap-1.5">
                    {aiRunning ? (
                      <button
                        type="button"
                        onClick={() => aiAbortRef.current?.abort()}
                        className="sf-focus flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700"
                      >
                        {en ? 'Cancel' : 'Cancelar'}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setAiPanelOpen(false)}
                          className="sf-focus flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700"
                        >
                          {en ? 'Fast mode' : 'Modo rápido'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRunAiBg()}
                          className="sf-focus flex-1 rounded-md bg-[#0b6e66] px-2 py-1 font-semibold text-white hover:bg-[#085952]"
                        >
                          {en ? 'Load (~45 MB)' : 'Iniciar IA'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Automatic Removal */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] font-semibold text-slate-900">{t('bg.autoTitle')}</h3>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-600">
                  <span>{t('bg.color')}</span>
                  <input
                    type="color"
                    value={targetHex}
                    onChange={(e) => {
                      const hex = e.target.value;
                      setTargetHex(hex);
                      runAuto(hex, tolerance, feather, autoMode, false);
                    }}
                    className="h-5 w-6 cursor-pointer rounded border border-slate-200 p-0"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setAutoMode('flood');
                    runAuto(targetHex, tolerance, feather, 'flood', true);
                  }}
                  className={`sf-focus rounded-md py-1 font-medium ${
                    autoMode === 'flood' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t('bg.flood')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoMode('global');
                    runAuto(targetHex, tolerance, feather, 'global', true);
                  }}
                  className={`sf-focus rounded-md py-1 font-medium ${
                    autoMode === 'global' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t('bg.global')}
                </button>
              </div>

              <label className="block space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-700 tabular-nums">
                  <span>{t('bg.tolerance')}</span>
                  <span className="font-mono font-medium">{tolerance}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  value={tolerance}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setTolerance(next);
                    runAuto(targetHex, next, feather, autoMode, false);
                  }}
                  className="w-full accent-teal-700"
                />
              </label>

              <label className="block space-y-1 text-[11px]">
                <div className="flex justify-between text-slate-700 tabular-nums">
                  <span>{t('bg.feather')}</span>
                  <span className="font-mono font-medium">{feather}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  value={feather}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setFeather(next);
                    runAuto(targetHex, tolerance, next, autoMode, false);
                  }}
                  className="w-full accent-teal-700"
                />
              </label>
            </section>

            {/* Manual Correction Tools */}
            <section className="space-y-2 border-t border-slate-100 pt-3">
              <h3 className="text-[11px] font-semibold text-slate-900">{t('bg.manualTitle')}</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'restore', label: t('bg.restore'), Icon: Paintbrush },
                    { id: 'erase', label: t('bg.erase'), Icon: Eraser },
                    { id: 'wand', label: t('bg.wand'), Icon: Wand2 },
                    { id: 'eyedropper', label: t('bg.eyedropper'), Icon: Pipette }
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = tool === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTool(id)}
                      className={`sf-focus flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-teal-600 bg-teal-50 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {(tool === 'restore' || tool === 'erase') && (
                <label className="block space-y-1 pt-1 text-[11px]">
                  <div className="flex justify-between text-slate-700 tabular-nums">
                    <span>{t('bg.brushSize')}</span>
                    <span className="font-mono font-medium">{brushSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={80}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-full accent-teal-700"
                  />
                </label>
              )}

              <div className="flex gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={undoCount === 0}
                  onClick={handleUndo}
                  className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Undo2 className="h-3 w-3" aria-hidden="true" />
                  {t('bg.undo')}
                </button>
                <button
                  type="button"
                  onClick={handleRestoreOriginal}
                  className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  {t('bg.original')}
                </button>
              </div>
            </section>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sf-modal-footer justify-between bg-slate-50">
          <button
            type="button"
            onClick={mode === 'insert' ? onKeepOriginal : onCancel}
            className="sf-focus min-h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-100"
          >
            {mode === 'insert' ? t('bg.keepOriginal') : t('common.cancel')}
          </button>
          <button
            type="button"
            disabled={!ready}
            onClick={handleApply}
            className="sf-focus flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-medium whitespace-nowrap text-white shadow-sm hover:bg-[#085952] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {mode === 'insert' ? t('bg.applyInsert') : t('bg.applyEdit')}
          </button>
        </div>
      </div>
    </div>
  );
}
