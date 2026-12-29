import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  ImagePlus,
  Loader2,
  Plus,
  ScanText,
  X
} from 'lucide-react';
import { detectHardwareProfile, runLocalOcr, type OcrWordBlock } from '../lib/ocr-client.js';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface OcrSketchModalProps {
  open: boolean;
  onClose: () => void;
}

export function OcrSketchModal({ open, onClose }: OcrSketchModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const addText = useEditorStore((s) => s.addText);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [lang, setLang] = useState<'eng' | 'por' | 'eng+por'>(en ? 'eng' : 'eng+por');
  const [consented, setConsented] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<Array<OcrWordBlock & { selected: boolean }>>([]);

  const hw = detectHardwareProfile();

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      setRunning(false);
    }
  }, [open]);

  if (!open) return null;

  const loadFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const url = reader.result;
      setImageDataUrl(url);
      setBlocks([]);
      setError(null);
      const im = new Image();
      im.onload = () => setImgSize({ w: im.naturalWidth || 1, h: im.naturalHeight || 1 });
      im.src = url;
    };
    reader.readAsDataURL(file);
  };

  const handleStartOcr = async () => {
    if (!imageDataUrl || running) return;
    setConsented(true);
    setRunning(true);
    setError(null);
    setProgress({ label: en ? 'Downloading Tesseract.js runtime…' : 'Baixando motor Tesseract.js…', pct: 5 });
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      const results = await runLocalOcr({
        imageDataUrl,
        lang,
        signal: ac.signal,
        onProgress: (status, pct) => setProgress({ label: status, pct })
      });
      setBlocks(results.map((r) => ({ ...r, selected: r.confidence >= 45 })));
      if (results.length === 0) {
        setError(
          en
            ? 'No readable text labels detected. Try a higher-contrast image or add text manually.'
            : 'Nenhum rótulo legível detectado. Tente uma imagem com mais contraste ou adicione texto manualmente.'
        );
      }
    } catch (err) {
      if (!ac.signal.aborted) {
        setError(
          en
            ? `Could not run local OCR (${err instanceof Error ? err.message : String(err)}). You can continue adding text manually.`
            : `Não foi possível executar o OCR local (${err instanceof Error ? err.message : String(err)}). Você pode adicionar textos manualmente.`
        );
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleCancelRun = () => {
    abortRef.current?.abort();
    setRunning(false);
    setProgress(null);
  };

  const handleInsertLabels = () => {
    const picked = blocks.filter((b) => b.selected && b.text.trim());
    if (picked.length === 0) return;
    const baseScale = Math.min(340 / Math.max(1, imgSize.w), 240 / Math.max(1, imgSize.h));
    for (const b of picked) {
      addText(b.text.trim(), 48 + b.bbox.x0 * baseScale, 48 + b.bbox.y0 * baseScale);
    }
    setStatus(
      en
        ? `${picked.length} editable text label(s) inserted from OCR.`
        : `${picked.length} rótulo(s) de texto editável(eis) inserido(s) via OCR.`
    );
    onClose();
  };

  const sizeLabel = lang === 'eng+por' ? '~14 MB' : '~10–12 MB';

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
        aria-labelledby="ocr-modal-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <ScanText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="ocr-modal-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Local Scientific OCR (Sketch-to-Figure)' : 'OCR Científico Local (Foto/Rascunho → Texto)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Optional on-demand Tesseract.js · Runs 100% in your browser · Zero paid APIs.'
                  : 'Tesseract.js opcional sob demanda · 100% no navegador · Sem APIs pagas.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="sf-scroll flex-1 space-y-4 overflow-y-auto p-5">
          {/* Mandatory Pre-Download Transparency Notice */}
          {!consented && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/75 p-3.5 text-xs text-amber-950">
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>
                  {en
                    ? `One-time download of ${sizeLabel} before starting`
                    : `Aviso antes de iniciar: download único de ${sizeLabel}`}
                </span>
              </div>
              <ul className="list-disc space-y-1 pl-6 text-[11px] text-amber-900/90">
                <li>
                  {en
                    ? 'The OCR engine and traineddata are cached locally in this browser for reuse.'
                    : 'O motor OCR e o dicionário ficam salvos no cache local do navegador.'}
                </li>
                <li>
                  {hw.isMobileLike || !hw.hasWebGpu
                    ? en
                      ? `This device (${hw.cores} threads${hw.hasWebGpu ? '' : ', CPU/WASM'}) may take 10–30 s and use extra RAM/battery.`
                      : `Este dispositivo (${hw.cores} núcleos${hw.hasWebGpu ? '' : ', modo CPU/WASM'}) pode levar 10–30 s e consumir mais memória/bateria.`
                    : en
                    ? 'Processing runs locally on your CPU; complex photos may take a few seconds.'
                    : 'O processamento ocorre localmente na CPU; fotos densas podem levar alguns segundos.'}
                </li>
                <li>
                  {en
                    ? 'You can cancel anytime or insert editable text boxes manually (0 MB).'
                    : 'Você pode cancelar a qualquer momento ou adicionar caixas de texto manualmente (0 MB).'}
                </li>
              </ul>
              <div className="flex items-center gap-1.5 pt-1 text-[10px] text-amber-900/80">
                <Cpu className="h-3 w-3" aria-hidden="true" />
                <span>{hw.hasWebGpu ? 'WebGPU disponível' : 'Sem WebGPU (CPU/WASM)'} · {hw.cores} threads</span>
              </div>
            </div>
          )}

          {/* Upload Area */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="sf-focus inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              {imageDataUrl ? (en ? 'Change image' : 'Trocar imagem') : en ? 'Select diagram / sketch photo' : 'Escolher foto de diagrama / rascunho'}
            </button>
            <select
              aria-label={en ? 'OCR language' : 'Idioma do OCR'}
              value={lang}
              onChange={(e) => setLang(e.target.value as 'eng' | 'por' | 'eng+por')}
              className="sf-focus rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700"
            >
              <option value="eng">English (~10 MB)</option>
              <option value="por">Português (~12 MB)</option>
              <option value="eng+por">PT + EN (~14 MB)</option>
            </select>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) loadFile(f);
              }}
              className="hidden"
            />
          </div>

          {imageDataUrl && (
            <div className="flex max-h-48 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
              <img src={imageDataUrl} alt="" className="max-h-44 max-w-full object-contain" />
            </div>
          )}

          {running && progress && (
            <div className="space-y-1.5 rounded-xl border border-teal-200 bg-teal-50/60 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-teal-900">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-700" aria-hidden="true" />
                  {progress.label}
                </span>
                <span className="tabular-nums">{progress.pct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-teal-100">
                <div className="h-full bg-teal-600 transition-all" style={{ width: `${Math.max(4, progress.pct)}%` }} />
              </div>
              <button
                type="button"
                onClick={handleCancelRun}
                className="sf-focus mt-1 rounded border border-teal-300 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
              >
                {en ? 'Cancel download / OCR' : 'Cancelar download / OCR'}
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
              {error}
            </div>
          )}

          {blocks.length > 0 && (
            <div className="space-y-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? `Recognized labels (${blocks.length})` : `Rótulos reconhecidos (${blocks.length})`}
              </div>
              <div className="max-h-52 space-y-1.5 overflow-y-auto sf-scroll pr-1">
                {blocks.map((b, i) => (
                  <div key={i} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5">
                    <input
                      type="checkbox"
                      checked={b.selected}
                      onChange={(e) =>
                        setBlocks((prev) => prev.map((x, j) => (j === i ? { ...x, selected: e.target.checked } : x)))
                      }
                      className="h-3.5 w-3.5 accent-teal-700"
                    />
                    <input
                      type="text"
                      value={b.text}
                      onChange={(e) =>
                        setBlocks((prev) => prev.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))
                      }
                      className="sf-focus min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-slate-900 focus:border-teal-500 focus:bg-white"
                    />
                    <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 tabular-nums">
                      {b.confidence}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={() => {
              addText(en ? 'New label' : 'Novo rótulo');
              onClose();
            }}
            className="sf-focus rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Manual text (0 MB)' : 'Texto manual (0 MB)'}
          </button>

          <div className="flex items-center gap-2">
            {blocks.length > 0 ? (
              <button
                type="button"
                onClick={handleInsertLabels}
                className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {en ? 'Insert selected labels' : 'Inserir rótulos selecionados'}
              </button>
            ) : (
              <button
                type="button"
                disabled={!imageDataUrl || running}
                onClick={() => void handleStartOcr()}
                className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
              >
                {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                {en ? `Load & run OCR (${sizeLabel})` : `Carregar e ler texto (${sizeLabel})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
