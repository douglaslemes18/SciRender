import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Crosshair,
  ImagePlus,
  Pipette,
  RotateCcw,
  ScanLine,
  X
} from 'lucide-react';
import {
  digitizedPointsToCsv,
  extractPointsFromImageData,
  type PlotCalibration,
  type RgbColor,
  type ScientificChartType
} from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';

export interface DigitizedChartPayload {
  type: ScientificChartType;
  csv: string;
  title?: string;
  xLabel?: string;
  yLabel?: string;
}

interface PlotDigitizerModalProps {
  open: boolean;
  onClose: () => void;
  onSendToChartBuilder: (payload: DigitizedChartPayload) => void;
}

type ClickStep = 'x1' | 'x2' | 'y1' | 'y2' | 'color' | 'done';

const MAX_CANVAS_W = 680;

export function PlotDigitizerModal({ open, onClose, onSendToChartBuilder }: PlotDigitizerModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgDataRef = useRef<ImageData | null>(null);

  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [step, setStep] = useState<ClickStep>('x1');
  const [mode, setMode] = useState<'line' | 'bar'>('line');
  const [ptsPx, setPtsPx] = useState<{
    x1?: { x: number; y: number };
    x2?: { x: number; y: number };
    y1?: { x: number; y: number };
    y2?: { x: number; y: number };
  }>({});
  const [vals, setVals] = useState({ x1: '0', x2: '10', y1: '0', y2: '100' });
  const [logX, setLogX] = useState(false);
  const [logY, setLogY] = useState(false);
  const [targetColor, setTargetColor] = useState<RgbColor | null>(null);
  const [tolerance, setTolerance] = useState(42);
  const [bins, setBins] = useState(24);
  const [extracted, setExtracted] = useState<Array<{ px: number; py: number; x: number; y: number }>>([]);
  const [csv, setCsv] = useState('');

  const loadImage = (url: string) => {
    setDataUrl(url);
    setPtsPx({});
    setTargetColor(null);
    setExtracted([]);
    setCsv('');
    setStep('x1');
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_CANVAS_W / Math.max(1, img.naturalWidth));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      imgDataRef.current = ctx.getImageData(0, 0, w, h);
      setDims({ w, h });
    };
    img.src = url;
  };

  // Repaint image + calibration markers + extracted points
  useEffect(() => {
    const canvas = canvasRef.current;
    const orig = imgDataRef.current;
    if (!canvas || !orig || !open) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(orig, 0, 0);

    const drawPin = (p: { x: number; y: number }, label: string, color: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y);
      ctx.lineTo(p.x + 8, p.y);
      ctx.moveTo(p.x, p.y - 8);
      ctx.lineTo(p.x, p.y + 8);
      ctx.stroke();
      ctx.fillRect(p.x + 6, p.y - 16, 22, 14);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(label, p.x + 9, p.y - 5);
      ctx.restore();
    };

    if (ptsPx.x1) drawPin(ptsPx.x1, 'X1', '#0284c7');
    if (ptsPx.x2) drawPin(ptsPx.x2, 'X2', '#0284c7');
    if (ptsPx.y1) drawPin(ptsPx.y1, 'Y1', '#7c3aed');
    if (ptsPx.y2) drawPin(ptsPx.y2, 'Y2', '#7c3aed');

    for (const pt of extracted) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(pt.px, pt.py, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#dc2626';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
  }, [open, dims, ptsPx, extracted]);

  // Re-run pixel extraction whenever calibration, color, tolerance, bins, or mode change
  useEffect(() => {
    const orig = imgDataRef.current;
    if (!orig || !targetColor || !ptsPx.x1 || !ptsPx.x2 || !ptsPx.y1 || !ptsPx.y2) return;
    const cal: PlotCalibration = {
      x1Px: ptsPx.x1.x,
      x1Val: parseFloat(vals.x1) || 0,
      x2Px: ptsPx.x2.x,
      x2Val: parseFloat(vals.x2) || 10,
      y1Px: ptsPx.y1.y,
      y1Val: parseFloat(vals.y1) || 0,
      y2Px: ptsPx.y2.y,
      y2Val: parseFloat(vals.y2) || 100,
      logX,
      logY
    };
    const pts = extractPointsFromImageData(orig, cal, targetColor, tolerance, mode, bins);
    setExtracted(pts);
    setCsv(digitizedPointsToCsv(pts, mode));
  }, [ptsPx, vals, logX, logY, targetColor, tolerance, mode, bins]);

  // Ctrl+V paste support
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((it) => it.kind === 'file' && it.type.startsWith('image/'));
      const file = item?.getAsFile();
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' && loadImage(reader.result);
      reader.readAsDataURL(file);
    };
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  });

  if (!open) return null;

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' && loadImage(reader.result);
    reader.readAsDataURL(file);
  };

  const handleCanvasClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const orig = imgDataRef.current;
    if (!canvas || !orig) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(canvas.width - 1, Math.round(((e.clientX - rect.left) * canvas.width) / Math.max(1, rect.width))));
    const y = Math.max(0, Math.min(canvas.height - 1, Math.round(((e.clientY - rect.top) * canvas.height) / Math.max(1, rect.height))));

    if (step === 'x1') {
      setPtsPx((p) => ({ ...p, x1: { x, y } }));
      setStep('x2');
    } else if (step === 'x2') {
      setPtsPx((p) => ({ ...p, x2: { x, y } }));
      setStep('y1');
    } else if (step === 'y1') {
      setPtsPx((p) => ({ ...p, y1: { x, y } }));
      setStep('y2');
    } else if (step === 'y2') {
      setPtsPx((p) => ({ ...p, y2: { x, y } }));
      setStep('color');
    } else {
      const idx = (y * orig.width + x) * 4;
      setTargetColor({
        r: orig.data[idx] ?? 0,
        g: orig.data[idx + 1] ?? 0,
        b: orig.data[idx + 2] ?? 0
      });
      setStep('done');
    }
  };

  const stepPrompt =
    step === 'x1'
      ? en ? 'Click point X1 (start of X axis)' : '1/5 Clique em X1 (início do eixo X)'
      : step === 'x2'
      ? en ? 'Click point X2 (end of X axis)' : '2/5 Clique em X2 (fim do eixo X)'
      : step === 'y1'
      ? en ? 'Click point Y1 (start of Y axis)' : '3/5 Clique em Y1 (base do eixo Y)'
      : step === 'y2'
      ? en ? 'Click point Y2 (top of Y axis)' : '4/5 Clique em Y2 (topo do eixo Y)'
      : step === 'color'
      ? en ? 'Click directly on the curve or bar color' : '5/5 Clique direto na cor da curva ou barra'
      : en ? `${extracted.length} point(s) extracted — click curve again to resample` : `${extracted.length} ponto(s) extraído(s) — clique na curva para trocar a cor`;

  const colorHex = targetColor
    ? `#${[targetColor.r, targetColor.g, targetColor.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
    : '#0b6e66';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="digitizer-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <ScanLine className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="digitizer-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Plot Digitizer (Image → Vector Chart)' : 'Digitalizador de Gráficos (Imagem → Vetor)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Zero-download pixel reader (0 MB) — calibrate X/Y, sample color, export straight to editable SVG chart.'
                  : 'Leitura local de pixels (0 MB) — calibre X/Y, clique na cor da curva e envie para o gerador vetorial.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="sf-modal-body grid grid-cols-1 md:grid-cols-[1fr_296px] md:overflow-hidden">
          {/* Left: Chart Image Canvas */}
          <div className="flex min-h-[280px] flex-col gap-2 bg-slate-100 p-4">
            {!dataUrl ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white/70 p-6 text-center">
                <ImagePlus className="h-8 w-8 text-teal-600" aria-hidden="true" />
                <p className="mt-2 text-xs font-semibold text-slate-800">
                  {en ? 'Upload a PNG or JPG chart image (or Ctrl+V)' : 'Envie uma imagem PNG/JPG de gráfico (ou Ctrl+V)'}
                </p>
                <p className="mt-1 max-w-xs text-[11px] text-slate-500">
                  {en
                    ? 'Works best on clean curves or bars with distinct colors against a light background.'
                    : 'Funciona melhor com curvas ou barras de cor distinta sobre fundo claro.'}
                </p>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="sf-focus mt-4 rounded-lg bg-[#0b6e66] px-4 py-2 text-xs font-semibold text-white hover:bg-[#085952]"
                >
                  {en ? 'Choose chart image' : 'Escolher imagem de gráfico'}
                </button>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-1.5 text-[11px] shadow-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-teal-900">
                    {step === 'color' || step === 'done' ? (
                      <Pipette className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    ) : (
                      <Crosshair className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    )}
                    {stepPrompt}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPtsPx({});
                      setTargetColor(null);
                      setExtracted([]);
                      setCsv('');
                      setStep('x1');
                    }}
                    className="sf-focus inline-flex shrink-0 items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Reset' : 'Recalibrar'}
                  </button>
                </div>

                <div className="flex flex-1 items-center justify-center overflow-auto rounded-xl border border-slate-300 bg-white p-2">
                  <canvas
                    ref={canvasRef}
                    width={dims.w}
                    height={dims.h}
                    onPointerDown={handleCanvasClick}
                    className="max-h-[54vh] max-w-full cursor-crosshair object-contain"
                  />
                </div>
              </>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFile}
              className="hidden"
            />
          </div>

          {/* Right: Axis values, tolerance & CSV */}
          <div className="sf-scroll space-y-3 border-t border-slate-200 p-4 text-xs md:overflow-y-auto md:border-t-0 md:border-l">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Series type' : 'Tipo de série'}
              </span>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="sf-focus text-[10px] font-semibold text-teal-700 hover:underline"
              >
                {dataUrl ? (en ? 'Change image' : 'Trocar imagem') : en ? 'Upload' : 'Enviar'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMode('line')}
                className={`sf-focus rounded-md py-1 font-semibold ${mode === 'line' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'}`}
              >
                {en ? 'Curve / Line' : 'Curva / Linha'}
              </button>
              <button
                type="button"
                onClick={() => setMode('bar')}
                className={`sf-focus rounded-md py-1 font-semibold ${mode === 'bar' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'}`}
              >
                {en ? 'Bars' : 'Barras'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { k: 'x1', lbl: 'X1 (min)' },
                  { k: 'x2', lbl: 'X2 (max)' },
                  { k: 'y1', lbl: 'Y1 (min)' },
                  { k: 'y2', lbl: 'Y2 (max)' }
                ] as const
              ).map(({ k, lbl }) => (
                <label key={k} className="space-y-0.5">
                  <span className="text-[10px] font-medium text-slate-600">{lbl}</span>
                  <input
                    type="number"
                    step="any"
                    value={vals[k]}
                    onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))}
                    className="sf-focus w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] tabular-nums"
                  />
                </label>
              ))}
            </div>

            <div className="flex gap-4 text-[10px] text-slate-600">
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={logX} onChange={(e) => setLogX(e.target.checked)} className="accent-teal-700" />
                Log X
              </label>
              <label className="flex cursor-pointer items-center gap-1">
                <input type="checkbox" checked={logY} onChange={(e) => setLogY(e.target.checked)} className="accent-teal-700" />
                Log Y
              </label>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600">{en ? 'Sampled color' : 'Cor amostrada'}</span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px]">
                  <span className="h-3.5 w-3.5 rounded border border-slate-300" style={{ backgroundColor: colorHex }} />
                  {targetColor ? colorHex : '—'}
                </span>
              </div>
              <label className="block space-y-0.5 text-[10px]">
                <div className="flex justify-between text-slate-600 tabular-nums">
                  <span>{en ? 'Color tolerance' : 'Tolerância de cor'}</span>
                  <span className="font-semibold">{tolerance}</span>
                </div>
                <input type="range" min={8} max={110} value={tolerance} onChange={(e) => setTolerance(Number(e.target.value))} className="w-full accent-teal-700" />
              </label>
              <label className="block space-y-0.5 text-[10px]">
                <div className="flex justify-between text-slate-600 tabular-nums">
                  <span>{en ? 'Points / bins' : 'Pontos / colunas'}</span>
                  <span className="font-semibold">{bins}</span>
                </div>
                <input type="range" min={4} max={60} value={bins} onChange={(e) => setBins(Number(e.target.value))} className="w-full accent-teal-700" />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                CSV ({extracted.length} {en ? 'pts' : 'pts'})
              </span>
              <textarea
                rows={5}
                value={csv}
                onChange={(e) => setCsv(e.target.value)}
                placeholder={mode === 'bar' ? 'G1,12.4\nG2,24.8' : '0,0\n2.5,14.2'}
                className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] text-slate-800"
              />
            </label>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="sf-focus rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            disabled={!csv.trim()}
            onClick={() => {
              onSendToChartBuilder({
                type: mode === 'bar' ? 'bar' : 'line',
                csv: csv.trim(),
                title: en ? 'Digitized Chart' : 'Gráfico Digitalizado'
              });
              onClose();
            }}
            className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
          >
            {en ? 'Open in Chart Builder' : 'Abrir no Gerador de Gráficos'}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
