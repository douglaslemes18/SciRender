import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Check,
  Cpu,
  ImagePlus,
  Loader2,
  Plus,
  ScanText,
  Search,
  Sparkles,
  Type,
  X
} from 'lucide-react';
import { rankCatalogCandidates, type CatalogItem } from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { detectHardwareProfile, runLocalOcr, type OcrWordBlock } from '../lib/ocr-client.js';
import {
  buildOcrDraftPlan,
  buildOcrSearchQueries,
  cleanOcrLabel,
  detectEdgesBetweenOcrBlocks,
  sortOcrBlocksByLayout,
  type DetectedOcrEdge,
  type OcrArrowMode,
  type OcrInsertMode
} from '../lib/ocr-diagram.js';
import { searchStaticCatalog } from '../lib/static-catalog.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface OcrSketchModalProps {
  open: boolean;
  onClose: () => void;
}

interface OcrRowState extends OcrWordBlock {
  selected: boolean;
  candidates: CatalogItem[];
  chosenIconId: string | null; // null = box / text fallback
  matching: boolean;
  searchOpen?: boolean;
  searchQuery?: string;
}

async function queryCatalogOnce(q: string, limit = 10): Promise<CatalogItem[]> {
  try {
    const res = await fetch(
      apiUrl(`/api/catalog/search?q=${encodeURIComponent(q)}&limit=${limit}`)
    );
    if (res.ok) {
      const data = (await res.json()) as { items?: CatalogItem[] };
      if (Array.isArray(data.items) && data.items.length > 0) return data.items;
    }
  } catch {
    // Fallback to static catalog
  }
  try {
    const st = await searchStaticCatalog({ q, limit });
    return st.items;
  } catch {
    return [];
  }
}

async function fetchIconCandidatesForLabel(label: string, exactManual = false): Promise<CatalogItem[]> {
  const queries = exactManual ? [label.trim()] : buildOcrSearchQueries(label);
  if (queries.length === 0) return [];
  const collected = new Map<string, CatalogItem>();
  for (const q of queries) {
    const items = await queryCatalogOnce(q, 10);
    for (const it of items) {
      if (!collected.has(it.id)) collected.set(it.id, it);
    }
    if (collected.size >= 4) break;
  }
  const arr = [...collected.values()];
  if (arr.length === 0) return [];
  const best = rankCatalogCandidates(arr, cleanOcrLabel(label) || queries[0]!);
  const rest = arr.filter((it) => it.id !== best?.id && !it.source.toLowerCase().includes('phylopic'));
  const combined = best ? [best, ...rest] : rest;
  return (combined.length > 0 ? combined : arr).slice(0, 4);
}

export function OcrSketchModal({ open, onClose }: OcrSketchModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const addText = useEditorStore((s) => s.addText);
  const insertDraftFromText = useEditorStore((s) => s.insertDraftFromText);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [lang, setLang] = useState<'eng' | 'por' | 'eng+por'>(en ? 'eng' : 'eng+por');
  const [consented, setConsented] = useState(false);
  const [running, setRunning] = useState(false);
  const [cloudRunning, setCloudRunning] = useState(false);
  const [inserting, setInserting] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<OcrRowState[]>([]);
  const [detectedEdges, setDetectedEdges] = useState<DetectedOcrEdge[]>([]);
  const [insertMode, setInsertMode] = useState<OcrInsertMode>('icons');
  const [arrowMode, setArrowMode] = useState<OcrArrowMode>('sequential');
  const [layout, setLayout] = useState<'horizontal' | 'vertical' | 'snake'>('horizontal');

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
      setDetectedEdges([]);
      setError(null);
      const im = new Image();
      im.onload = () => {
        const w = im.naturalWidth || 1;
        const h = im.naturalHeight || 1;
        setImgSize({ w, h });
        setLayout(h > w * 1.15 ? 'vertical' : 'horizontal');
      };
      im.src = url;
    };
    reader.readAsDataURL(file);
  };

  const matchIconsInBackground = async (rows: OcrRowState[]) => {
    await Promise.allSettled(
      rows.map(async (row, idx) => {
        const cands = await fetchIconCandidatesForLabel(row.text);
        setBlocks((prev) =>
          prev.map((x, j) =>
            j === idx
              ? {
                  ...x,
                  candidates: cands,
                  chosenIconId: cands[0]?.id ?? null,
                  matching: false
                }
              : x
          )
        );
      })
    );
  };

  const refreshRowIcons = async (idx: number, label: string, exactManual = false) => {
    setBlocks((prev) => prev.map((x, j) => (j === idx ? { ...x, matching: true } : x)));
    const cands = await fetchIconCandidatesForLabel(label, exactManual);
    setBlocks((prev) =>
      prev.map((x, j) =>
        j === idx
          ? {
              ...x,
              candidates: cands,
              chosenIconId: cands[0]?.id ?? null,
              matching: false
            }
          : x
      )
    );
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
      if (results.length === 0) {
        setError(
          en
            ? 'No readable text labels detected. Try a higher-contrast image or add text manually.'
            : 'Nenhum rótulo legível detectado. Tente uma imagem com mais contraste ou adicione texto manualmente.'
        );
        return;
      }

      // Build initial rows with cleaned OCR labels + kick off 0-MB pixel arrow detection & DB icon matching in parallel!
      const initialRows: OcrRowState[] = results.map((r) => {
        const cleaned = cleanOcrLabel(r.text);
        return {
          ...r,
          text: cleaned.length >= 2 ? cleaned : r.text,
          selected: r.confidence >= 45,
          candidates: [],
          chosenIconId: null,
          matching: true
        };
      });
      setBlocks(initialRows);
      setArrowMode('sequential');
      setLayout(results.length > 4 ? 'snake' : imgSize.h > imgSize.w * 1.15 ? 'vertical' : 'horizontal');

      const [edges] = await Promise.all([
        detectEdgesBetweenOcrBlocks(imageDataUrl, results),
        matchIconsInBackground(initialRows)
      ]);
      setDetectedEdges(edges);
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

  const handleCloudAnalyze = async () => {
    if (!imageDataUrl || running || cloudRunning) return;
    setCloudRunning(true);
    setError(null);
    try {
      const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(imageDataUrl);
      if (!m || !m[1] || !m[2]) {
        throw new Error(en ? 'Unsupported image format (use PNG, JPG, or WebP).' : 'Formato inválido (use PNG, JPG ou WebP).');
      }
      const res = await fetch(apiUrl('/api/ai/diagram'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mimeType: m[1].toLowerCase(), dataBase64: m[2] })
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        configured?: boolean;
        error?: string;
        nodes?: Array<{ label: string; search: string }>;
        edges?: Array<{ from: number; to: number }>;
      };
      if (!res.ok || !data.ok || !Array.isArray(data.nodes)) {
        if (res.status === 503 || data.configured === false) {
          throw new Error(
            en
              ? 'Cloud AI secret (GEMINI_API_KEY) is not configured on this server yet. Use local OCR (0 key) instead.'
              : 'A chave segura no servidor (GEMINI_API_KEY) ainda não está configurada neste ambiente. Use o OCR local abaixo.'
          );
        }
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (data.nodes.length === 0) {
        throw new Error(en ? 'No diagram elements detected.' : 'Nenhum elemento detectado no diagrama.');
      }

      const initialRows: OcrRowState[] = data.nodes.map((n, idx) => ({
        text: n.label,
        confidence: 98,
        bbox: { x0: idx * 120, y0: 40, x1: idx * 120 + 90, y1: 80 },
        selected: true,
        candidates: [],
        chosenIconId: null,
        matching: true,
        searchQuery: n.search
      }));
      setBlocks(initialRows);
      setLayout(data.nodes.length > 4 ? 'snake' : 'horizontal');
      setDetectedEdges(
        (data.edges ?? []).map((e) => ({
          fromIdx: e.from,
          toIdx: e.to,
          strength: 1,
          source: 'pixels' as const
        }))
      );
      setArrowMode('auto');

      // Match using the AI-provided clean English scientific keyword!
      await Promise.allSettled(
        data.nodes.map(async (n, idx) => {
          const cands = await fetchIconCandidatesForLabel(n.search || n.label);
          setBlocks((prev) =>
            prev.map((x, j) =>
              j === idx ? { ...x, candidates: cands, chosenIconId: cands[0]?.id ?? null, matching: false } : x
            )
          );
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudRunning(false);
    }
  };

  const handleCancelRun = () => {
    abortRef.current?.abort();
    setRunning(false);
    setProgress(null);
  };

  const pickedIndices = blocks
    .map((b, idx) => (b.selected && b.text.trim() ? idx : -1))
    .filter((i) => i >= 0);

  const selectedBlocks = pickedIndices.map((i) => blocks[i]!);
  const remapEdges = (): DetectedOcrEdge[] => {
    const oldToNew = new Map<number, number>();
    pickedIndices.forEach((oldIdx, newIdx) => oldToNew.set(oldIdx, newIdx));
    return detectedEdges
      .map((e) => {
        const fromIdx = oldToNew.get(e.fromIdx);
        const toIdx = oldToNew.get(e.toIdx);
        if (fromIdx === undefined || toIdx === undefined) return null;
        return { ...e, fromIdx, toIdx };
      })
      .filter((e): e is DetectedOcrEdge => e !== null);
  };

  const activeEdges = remapEdges();
  const previewPlan = buildOcrDraftPlan(selectedBlocks, activeEdges, { layout, arrowMode });

  const handleInsert = async () => {
    if (selectedBlocks.length === 0 || inserting) return;

    if (insertMode === 'text') {
      const baseScale = Math.min(340 / Math.max(1, imgSize.w), 240 / Math.max(1, imgSize.h));
      for (const b of selectedBlocks) {
        addText(b.text.trim(), 48 + b.bbox.x0 * baseScale, 48 + b.bbox.y0 * baseScale);
      }
      setStatus(
        en
          ? `${selectedBlocks.length} editable text label(s) inserted from OCR.`
          : `${selectedBlocks.length} rótulo(s) de texto editável(eis) inserido(s) via OCR.`
      );
      onClose();
      return;
    }

    setInserting(true);
    setError(null);
    try {
      const order = sortOcrBlocksByLayout(selectedBlocks, layout);
      const iconMap = new Map<string, CatalogItem>();
      if (insertMode === 'icons') {
        order.forEach((origIdx, pos) => {
          const row = selectedBlocks[origIdx]!;
          const picked = row.candidates.find((c) => c.id === row.chosenIconId) ?? null;
          if (picked) iconMap.set(`ocr_${pos}`, picked);
        });
      }
      await insertDraftFromText(previewPlan, iconMap, {
        layout,
        useIcons: insertMode === 'icons',
        includeArrows: arrowMode !== 'none'
      });
      setStatus(
        en
          ? `OCR diagram inserted: ${previewPlan.entities.length} element(s), ${previewPlan.relations.length} arrow(s).`
          : `Diagrama OCR inserido: ${previewPlan.entities.length} elemento(s), ${previewPlan.relations.length} seta(s).`
      );
      onClose();
    } catch (err) {
      setError(
        en
          ? `Failed to insert OCR diagram (${err instanceof Error ? err.message : String(err)}).`
          : `Falha ao inserir diagrama OCR (${err instanceof Error ? err.message : String(err)}).`
      );
    } finally {
      setInserting(false);
    }
  };

  const sizeLabel = lang === 'eng+por' ? '~14 MB' : '~10–12 MB';

  const insertButtonLabel = (() => {
    const n = previewPlan.entities.length;
    const e = previewPlan.relations.length;
    if (insertMode === 'text') {
      return en ? `Insert ${n} labels` : `Inserir ${n} rótulos`;
    }
    const kind =
      insertMode === 'icons'
        ? en ? (n === 1 ? 'icon' : 'icons') : n === 1 ? 'ícone' : 'ícones'
        : en ? (n === 1 ? 'box' : 'boxes') : n === 1 ? 'caixa' : 'caixas';
    const arrowsTxt =
      e > 0 ? ` + ${e} ${en ? (e === 1 ? 'arrow' : 'arrows') : e === 1 ? 'seta' : 'setas'}` : '';
    return en ? `Insert ${n} ${kind}${arrowsTxt}` : `Inserir ${n} ${kind}${arrowsTxt}`;
  })();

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
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <ScanText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="ocr-modal-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en
                  ? 'Local Scientific OCR → Editable Figure'
                  : 'OCR Científico Local → Figura Editável'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Reads labels, matches real catalog SVGs & detects connecting arrows · 100% local · Zero paid APIs.'
                  : 'Lê rótulos, busca ícones reais no banco e detecta setas na imagem · 100% local · Sem APIs pagas.'}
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

        <div className="sf-modal-body sf-scroll space-y-3.5 p-4 sm:p-5">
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
                      ? `This device (${hw.cores} threads${hw.hasWebGpu ? '' : ', CPU/WASM'}) may take 10–30 s.`
                      : `Este dispositivo (${hw.cores} núcleos${hw.hasWebGpu ? '' : ', modo CPU/WASM'}) pode levar 10–30 s.`
                    : en
                    ? 'Icon matching and arrow detection run locally with 0 MB extra.'
                    : 'A busca de ícones no banco e a detecção de setas rodam localmente com 0 MB extra.'}
                </li>
              </ul>
              <div className="flex items-center gap-1.5 pt-0.5 text-[10px] text-amber-900/80">
                <Cpu className="h-3 w-3" aria-hidden="true" />
                <span>{hw.hasWebGpu ? 'WebGPU disponível' : 'CPU/WASM'} · {hw.cores} threads</span>
              </div>
            </div>
          )}

          {/* Upload Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="sf-focus inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              {imageDataUrl
                ? en ? 'Change image' : 'Trocar imagem'
                : en ? 'Select diagram / sketch photo' : 'Escolher foto de diagrama / rascunho'}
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
            <div className="flex max-h-40 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
              <img src={imageDataUrl} alt="" className="max-h-36 max-w-full object-contain" />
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

          {/* Controls + Recognized Elements with Catalog SVG Matching */}
          {blocks.length > 0 && (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-3">
                {/* Insert Mode */}
                <div className="space-y-1">
                  <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Output' : 'O que inserir'}
                  </div>
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px]">
                    {(
                      [
                        { id: 'icons', label: en ? 'Icons' : 'Ícones', Icon: Sparkles },
                        { id: 'boxes', label: en ? 'Boxes' : 'Caixas', Icon: Box },
                        { id: 'text', label: en ? 'Text' : 'Textos', Icon: Type }
                      ] as const
                    ).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setInsertMode(id)}
                        className={`sf-focus flex flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 font-medium transition-colors ${
                          insertMode === id
                            ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-300'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Arrow Mode */}
                <div className="space-y-1">
                  <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Arrows' : 'Setas'}
                  </div>
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px]">
                    {(
                      [
                        { id: 'auto', label: activeEdges.length > 0 ? `Auto (${activeEdges.length})` : 'Auto' },
                        { id: 'sequential', label: en ? 'Seq.' : 'Seq.' },
                        { id: 'none', label: en ? 'Off' : 'Não' }
                      ] as const
                    ).map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        disabled={insertMode === 'text'}
                        onClick={() => setArrowMode(id)}
                        className={`sf-focus flex-1 rounded-md px-1.5 py-1 font-medium transition-colors disabled:opacity-40 ${
                          arrowMode === id && insertMode !== 'text'
                            ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-300'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Layout */}
                <div className="space-y-1">
                  <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Layout' : 'Disposição'}
                  </div>
                  <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10.5px]">
                    {(
                      [
                        { id: 'horizontal', label: en ? 'Row' : 'Horiz.' },
                        { id: 'snake', label: en ? '2 rows' : '2 lin.' },
                        { id: 'vertical', label: en ? 'Col.' : 'Vert.' }
                      ] as const
                    ).map(({ id, label }) => (
                      <button
                        key={id}
                        type="button"
                        disabled={insertMode === 'text'}
                        onClick={() => setLayout(id)}
                        className={`sf-focus flex-1 rounded-md px-1.5 py-1 font-medium transition-colors disabled:opacity-40 ${
                          layout === id && insertMode !== 'text'
                            ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-300'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <span>
                  {en
                    ? `Recognized elements (${selectedBlocks.length}/${blocks.length})`
                    : `Elementos reconhecidos (${selectedBlocks.length}/${blocks.length})`}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {insertMode === 'icons' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-semibold normal-case text-slate-700 ring-1 ring-slate-200">
                      <Sparkles className="h-2.5 w-2.5 text-teal-600" aria-hidden="true" />
                      {selectedBlocks.filter((b) => b.chosenIconId !== null).length}/{selectedBlocks.length}{' '}
                      {en ? 'with DB icon' : 'com ícone do banco'}
                    </span>
                  )}
                  {activeEdges.length > 0 && insertMode !== 'text' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[9.5px] font-semibold normal-case text-teal-800 ring-1 ring-teal-200">
                      <ArrowRight className="h-2.5 w-2.5" aria-hidden="true" />
                      {en
                        ? `${activeEdges.length} arrow(s) detected`
                        : `${activeEdges.length} seta(s) detectada(s)`}
                    </span>
                  )}
                </div>
              </div>

              <div className="max-h-60 space-y-1.5 overflow-y-auto sf-scroll pr-1">
                {blocks.map((b, i) => (
                  <div
                    key={i}
                    className={`flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors ${
                      b.selected ? 'border-teal-200 bg-teal-50/30' : 'border-slate-200 bg-slate-50/60 opacity-70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={b.selected}
                      onChange={(e) =>
                        setBlocks((prev) => prev.map((x, j) => (j === i ? { ...x, selected: e.target.checked } : x)))
                      }
                      className="h-3.5 w-3.5 shrink-0 accent-teal-700"
                    />
                    <input
                      type="text"
                      value={b.text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBlocks((prev) => prev.map((x, j) => (j === i ? { ...x, text: val } : x)));
                      }}
                      onBlur={(e) => void refreshRowIcons(i, e.target.value)}
                      className="sf-focus min-w-[110px] flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-medium text-slate-900 focus:border-teal-500 focus:bg-white"
                    />

                    {/* Inline Catalog SVG Candidates */}
                    {insertMode === 'icons' && (
                      <div className="flex shrink-0 items-center gap-1">
                        {b.matching ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" aria-hidden="true" />
                        ) : (
                          <>
                            {b.candidates.map((cand) => {
                              const active = b.chosenIconId === cand.id;
                              return (
                                <button
                                  key={cand.id}
                                  type="button"
                                  title={en ? cand.titleEn : cand.titlePt || cand.titleEn}
                                  onClick={() =>
                                    setBlocks((prev) =>
                                      prev.map((x, j) => (j === i ? { ...x, chosenIconId: cand.id } : x))
                                    )
                                  }
                                  className={`sf-focus flex h-7 w-7 items-center justify-center overflow-hidden rounded border bg-white p-0.5 transition-colors ${
                                    active
                                      ? 'border-teal-600 ring-1 ring-teal-500'
                                      : 'border-slate-200 hover:border-teal-400'
                                  }`}
                                >
                                  <img
                                    src={apiUrl(cand.thumbnailUrl)}
                                    alt={cand.titleEn}
                                    loading="lazy"
                                    className="h-full w-full object-contain"
                                  />
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              title={en ? 'Use plain box instead' : 'Usar caixa simples'}
                              onClick={() =>
                                setBlocks((prev) =>
                                  prev.map((x, j) => (j === i ? { ...x, chosenIconId: null } : x))
                                )
                              }
                              className={`sf-focus rounded border px-1.5 py-1 text-[9.5px] font-medium ${
                                b.chosenIconId === null
                                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-teal-400'
                              }`}
                            >
                              {en ? 'Box' : 'Caixa'}
                            </button>
                            <button
                              type="button"
                              title={en ? 'Search another icon in database' : 'Buscar outro ícone no banco'}
                              aria-label={en ? 'Search another icon' : 'Buscar outro ícone'}
                              onClick={() =>
                                setBlocks((prev) =>
                                  prev.map((x, j) =>
                                    j === i ? { ...x, searchOpen: !x.searchOpen, searchQuery: x.searchQuery ?? x.text } : x
                                  )
                                )
                              }
                              className={`sf-focus flex h-7 w-7 items-center justify-center rounded border transition-colors ${
                                b.searchOpen
                                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                                  : 'border-slate-200 bg-white text-slate-500 hover:border-teal-400 hover:text-teal-700'
                              }`}
                            >
                              <Search className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    <span className="shrink-0 rounded bg-slate-200/70 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 tabular-nums">
                      {b.confidence}%
                    </span>

                    {insertMode === 'icons' && b.searchOpen && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void refreshRowIcons(i, b.searchQuery ?? b.text, true);
                        }}
                        className="flex w-full items-center gap-1.5 pt-1"
                      >
                        <input
                          type="text"
                          value={b.searchQuery ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setBlocks((prev) => prev.map((x, j) => (j === i ? { ...x, searchQuery: val } : x)));
                          }}
                          placeholder={en ? 'Search icon (e.g., hplc, vial, detector)…' : 'Buscar ícone (ex.: hplc, vial, detector)…'}
                          className="sf-focus min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900"
                        />
                        <button
                          type="submit"
                          className="sf-focus shrink-0 rounded bg-[#0b6e66] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#085952]"
                        >
                          {en ? 'Find' : 'Buscar'}
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="sf-modal-footer justify-between bg-slate-50">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                addText(en ? 'New label' : 'Novo rótulo');
                onClose();
              }}
              className="sf-focus rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              {en ? 'Manual text' : 'Texto manual'}
            </button>
            {blocks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  window.dispatchEvent(new CustomEvent('scirender:open-text-draft'));
                }}
                className="sf-focus rounded-lg border border-teal-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-teal-800 hover:bg-teal-50"
              >
                {en ? 'Text → Draft' : 'Texto → Rascunho'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {blocks.length > 0 ? (
              <button
                type="button"
                disabled={selectedBlocks.length === 0 || inserting}
                onClick={() => void handleInsert()}
                className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
              >
                {inserting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{insertButtonLabel}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!imageDataUrl || running || cloudRunning}
                  onClick={() => void handleCloudAnalyze()}
                  className="sf-focus inline-flex items-center gap-1.5 rounded-lg border border-teal-500 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-45"
                >
                  {cloudRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{en ? 'Smart AI (Cloud)' : 'IA Inteligente (Nuvem)'}</span>
                </button>
                <button
                  type="button"
                  disabled={!imageDataUrl || running || cloudRunning}
                  onClick={() => void handleStartOcr()}
                  className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
                >
                  {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  {en ? `Local OCR (${sizeLabel})` : `OCR local (${sizeLabel})`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
