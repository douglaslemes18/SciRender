import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cpu,
  Database,
  ExternalLink,
  ImagePlus,
  Loader2,
  Plus,
  ScanSearch,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type { CatalogItem } from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { getClipReadyDevice, initClipEngine, onClipProgress } from '../lib/clip-client.js';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import {
  clearVisualIndex,
  getAllVisualIndexRecords
} from '../lib/visual-descriptor.js';
import {
  indexCatalogItemsVisually,
  runVisualSearch,
  type MatchTier,
  type VisualSearchOutput
} from '../lib/visual-search-engine.js';
import { useEditorStore } from '../store/editor-store.js';

interface VisualSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function VisualSearchModal({ open, onClose }: VisualSearchModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const catalogItems = useEditorStore((s) => s.catalogItems);
  const addIconToCanvas = useEditorStore((s) => s.addIconToCanvas);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [customQuery, setCustomQuery] = useState('');
  const [includeWikimedia, setIncludeWikimedia] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [output, setOutput] = useState<VisualSearchOutput | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Open-source CLIP Web Worker state (lazy-loaded on demand, 100% free & local)
  const [clipDevice, setClipDevice] = useState<'webgpu' | 'wasm' | null>(() => getClipReadyDevice());
  const [clipLoading, setClipLoading] = useState(false);
  const [clipProgress, setClipProgress] = useState<{ label: string; pct: number } | null>(null);
  const [clipError, setClipError] = useState<string | null>(null);

  // Local Vector Indexing state
  const [indexedStats, setIndexedStats] = useState({ total: 0, clip: 0 });
  const [indexing, setIndexing] = useState(false);
  const [indexProgress, setIndexProgress] = useState<{ done: number; total: number } | null>(null);
  const indexAbortRef = useRef<AbortController | null>(null);

  // Live Camera capture state
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  const refreshIndexStats = useCallback(async () => {
    const rows = await getAllVisualIndexRecords();
    const clip = rows.filter((r) => r.clipVec && r.clipVec.length > 0).length;
    setIndexedStats({ total: rows.length, clip });
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      indexAbortRef.current?.abort();
      return;
    }
    void refreshIndexStats();
    setClipDevice(getClipReadyDevice());
    const unsub = onClipProgress((ev) => {
      const pct = ev.progress ?? 0;
      const label =
        ev.status === 'ready'
          ? en ? 'CLIP ready' : 'CLIP pronto'
          : ev.status === 'encoding-concepts'
          ? en ? 'Encoding scientific taxonomy…' : 'Codificando taxonomia científica…'
          : ev.file
          ? `${ev.file.split('/').pop()} (${pct}%)`
          : en ? 'Loading open-source CLIP…' : 'Carregando CLIP open source…';
      setClipProgress({ label, pct });
    });
    return () => {
      unsub();
      stopCamera();
    };
  }, [open, en, stopCamera, refreshIndexStats]);

  // Support Ctrl+V image paste straight into the Visual Search modal
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items ?? []);
      const imgItem = items.find((it) => it.kind === 'file' && it.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      void handleFile(file);
    };
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  });

  const executeSearch = useCallback(
    async (
      dataUrl: string,
      name: string,
      opts?: { override?: string; forceClip?: boolean; wiki?: boolean }
    ) => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await runVisualSearch({
          imageDataUrl: dataUrl,
          fileName: name,
          overrideQuery: opts?.override,
          includeWikimedia: opts?.wiki ?? includeWikimedia,
          useClipIfReady: true,
          forceClip: opts?.forceClip
        });
        setOutput(res);
        setIndexedStats({ total: res.indexedCount, clip: res.clipIndexedCount });
        if (res.engine.startsWith('clip')) {
          setClipDevice(res.engine === 'clip-webgpu' ? 'webgpu' : 'wasm');
        }
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : String(err));
      } finally {
        setSearching(false);
      }
    },
    [includeWikimedia]
  );

  const handleFile = async (file: File) => {
    if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|svg)$/i.test(file.name)) {
      setSearchError(en ? 'Please select an image (PNG, JPG, WebP, or SVG).' : 'Selecione uma imagem (PNG, JPG, WebP ou SVG).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      setImageDataUrl(url);
      setFileName(file.name);
      setCustomQuery('');
      void executeSearch(url, file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleEnableClip = async () => {
    setClipLoading(true);
    setClipError(null);
    setClipProgress({
      label: en ? 'Connecting to open-source CDN (jsDelivr / Hugging Face)…' : 'Conectando ao CDN open source (jsDelivr / Hugging Face)…',
      pct: 6
    });
    try {
      const dev = await initClipEngine();
      setClipDevice(dev);
      if (imageDataUrl) {
        await executeSearch(imageDataUrl, fileName, { forceClip: true, override: customQuery || undefined });
      }
    } catch (err) {
      setClipError(
        en
          ? `Could not load CLIP model (offline or blocked CDN). Instant local structural search remains active. (${String(err)})`
          : `Não foi possível baixar o modelo CLIP (offline ou rede bloqueada). A busca estrutural local continua funcionando normalmente. (${String(err)})`
      );
    } finally {
      setClipLoading(false);
    }
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 720 } }
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError(
        en
          ? 'Camera permission unavailable. Use the upload button to pick a photo.'
          : 'Câmera indisponível ou sem permissão. Use o botão de enviar foto.'
      );
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    stopCamera();
    setImageDataUrl(dataUrl);
    setFileName('camera-capture.jpg');
    setCustomQuery('');
    void executeSearch(dataUrl, 'camera-capture.jpg');
  };

  const handleIndexCatalog = async () => {
    if (indexing) {
      indexAbortRef.current?.abort();
      return;
    }
    const itemsToIndex = catalogItems.slice(0, 60);
    if (itemsToIndex.length === 0) return;
    const ctrl = new AbortController();
    indexAbortRef.current = ctrl;
    setIndexing(true);
    setIndexProgress({ done: 0, total: itemsToIndex.length });
    try {
      await indexCatalogItemsVisually(itemsToIndex, {
        useClip: Boolean(clipDevice),
        onProgress: (done, total) => setIndexProgress({ done, total }),
        signal: ctrl.signal
      });
      await refreshIndexStats();
      setStatus(
        en
          ? `Indexed ${itemsToIndex.length} icons locally for visual similarity.`
          : `${itemsToIndex.length} ícones indexados localmente para busca visual.`
      );
    } finally {
      setIndexing(false);
      setIndexProgress(null);
      indexAbortRef.current = null;
    }
  };

  const handleInsertItem = async (item: CatalogItem) => {
    await addIconToCanvas(item);
    onClose();
  };

  if (!open) return null;

  const tierBadge = (tier: MatchTier) => {
    if (tier === 'exact') {
      return {
        label: en ? 'High / Exact' : 'Exata / Alta',
        cls: 'bg-teal-100 text-teal-900 border-teal-300'
      };
    }
    if (tier === 'similar') {
      return {
        label: en ? 'Similar' : 'Semelhante',
        cls: 'bg-sky-100 text-sky-900 border-sky-300'
      };
    }
    return {
      label: en ? 'Approx.' : 'Aproximação',
      cls: 'bg-amber-50 text-amber-900 border-amber-200'
    };
  };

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
        aria-labelledby="visual-search-title"
        tabIndex={-1}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_68px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200">
              <ScanSearch className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="visual-search-title" className="text-sm font-semibold text-slate-950 sm:text-base">
                {en ? 'AI Visual Search (100% Free & Local)' : 'Busca Visual IA (100% Gratuita e Local)'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {en
                  ? 'Upload or photograph lab gear, molecules, or cells — matches run in your browser with zero paid APIs.'
                  : 'Envie ou fotografe equipamentos, moléculas ou células — análise local no navegador, sem APIs pagas.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="sf-scroll flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left Column: Photo Upload / Camera + Open-source AI Controls */}
            <div className="space-y-3.5 lg:col-span-4">
              {/* Dropzone / Photo Preview / Live Camera */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFile(f);
                }}
                className={`relative flex flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed p-3 text-center transition-colors ${
                  dragActive
                    ? 'border-teal-500 bg-teal-50'
                    : 'border-slate-300 bg-slate-50/70'
                }`}
              >
                {cameraOpen ? (
                  <div className="w-full space-y-2">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="block max-h-48 w-full rounded-lg bg-slate-950 object-cover"
                    />
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={handleCapturePhoto}
                        className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#085952]"
                      >
                        <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                        {en ? 'Capture photo' : 'Capturar foto'}
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="sf-focus rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100"
                      >
                        {en ? 'Cancel' : 'Cancelar'}
                      </button>
                    </div>
                  </div>
                ) : imageDataUrl ? (
                  <div className="w-full space-y-2">
                    <div className="flex h-40 w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5">
                      <img
                        src={imageDataUrl}
                        alt={fileName || (en ? 'Uploaded image' : 'Imagem enviada')}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span className="truncate font-medium text-slate-700">{fileName}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setImageDataUrl(null);
                          setFileName('');
                          setOutput(null);
                          setCustomQuery('');
                        }}
                        className="sf-focus shrink-0 font-semibold text-teal-700 hover:underline"
                      >
                        {en ? 'Change' : 'Trocar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 py-4">
                    <ImagePlus className="mx-auto h-8 w-8 text-teal-700/80" aria-hidden="true" />
                    <div className="text-xs font-semibold text-slate-800">
                      {en ? 'Drop a photo or paste (Ctrl+V)' : 'Arraste uma foto ou cole (Ctrl+V)'}
                    </div>
                    <p className="text-[10px] leading-snug text-slate-500">
                      {en
                        ? 'Example: photo of an HPLC, microscope, flask, cell, or molecule.'
                        : 'Exemplo: foto de um HPLC, microscópio, vidraria, célula ou molécula.'}
                    </p>
                  </div>
                )}

                {!cameraOpen && (
                  <div className="mt-2.5 flex w-full gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0b6e66] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#085952]"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      {en ? 'Upload photo' : 'Enviar imagem'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleStartCamera()}
                      className="sf-focus flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
                    >
                      <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{en ? 'Camera' : 'Câmera'}</span>
                    </button>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void handleFile(f);
                  }}
                  className="hidden"
                />
              </div>

              {cameraError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-900">
                  {cameraError}
                </div>
              )}

              {/* Open-source CLIP Local AI Engine Card */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Cpu className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    CLIP Open Source (Local)
                  </span>
                  {clipDevice && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-[9px] font-semibold uppercase text-teal-800">
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                      {clipDevice}
                    </span>
                  )}
                </div>
                <p className="text-[10px] leading-snug text-slate-500">
                  {en
                    ? 'Runs Xenova/clip-vit-base-patch32 in your browser (WebGPU/WASM). Free forever; cached offline after 1st load.'
                    : 'Executa Xenova/clip-vit-base-patch32 direto no navegador (WebGPU/WASM). Gratuito e salvo em cache offline.'}
                </p>

                {!clipDevice && (
                  <button
                    type="button"
                    disabled={clipLoading}
                    onClick={() => void handleEnableClip()}
                    className="sf-focus flex w-full items-center justify-center gap-1.5 rounded-lg border border-teal-400 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
                  >
                    {clipLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {clipLoading
                        ? en ? 'Loading CLIP model…' : 'Carregando modelo CLIP…'
                        : en ? 'Enable local CLIP AI' : 'Ativar IA CLIP local'}
                    </span>
                  </button>
                )}

                {clipLoading && clipProgress && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-teal-600 transition-[width] duration-200"
                        style={{ width: `${Math.max(5, clipProgress.pct)}%` }}
                      />
                    </div>
                    <div className="truncate text-[9px] text-slate-500">{clipProgress.label}</div>
                  </div>
                )}

                {clipError && (
                  <div className="rounded bg-amber-50 px-2 py-1 text-[9.5px] leading-snug text-amber-900 ring-1 ring-amber-200">
                    {clipError}
                  </div>
                )}
              </div>

              {/* Local Vector Index Controls */}
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                    <Database className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    {en ? 'Vector Library Index' : 'Índice Vetorial Local'}
                  </span>
                  <span className="text-[10px] text-slate-500 tabular-nums">
                    {indexedStats.total} {indexedStats.clip > 0 ? `(${indexedStats.clip} CLIP)` : ''}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleIndexCatalog()}
                    className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                  >
                    {indexing ? (
                      <>
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        <span>
                          {indexProgress ? `${indexProgress.done}/${indexProgress.total}` : '…'} · {en ? 'Stop' : 'Parar'}
                        </span>
                      </>
                    ) : (
                      <span>{en ? 'Index visible catalog' : 'Indexar catálogo atual'}</span>
                    )}
                  </button>
                  {indexedStats.total > 0 && !indexing && (
                    <button
                      type="button"
                      onClick={() => {
                        void clearVisualIndex().then(() => refreshIndexStats());
                      }}
                      title={en ? 'Clear local index' : 'Limpar índice local'}
                      className="sf-focus rounded-lg border border-slate-200 p-1 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-1.5 pt-1 text-[10px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={includeWikimedia}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setIncludeWikimedia(next);
                      if (imageDataUrl) {
                        void executeSearch(imageDataUrl, fileName, {
                          override: customQuery || undefined,
                          wiki: next
                        });
                      }
                    }}
                    className="h-3.5 w-3.5 accent-teal-700"
                  />
                  <span>{en ? 'Include Wikimedia Commons (public SVG)' : 'Incluir Wikimedia Commons (SVG público)'}</span>
                </label>
              </div>
            </div>

            {/* Right Column: Recognition Output & Ranked Matches */}
            <div className="flex min-w-0 flex-col space-y-3 lg:col-span-8">
              {/* Manual Refinement Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!imageDataUrl) return;
                  void executeSearch(imageDataUrl, fileName, { override: customQuery });
                }}
                className="flex gap-1.5"
              >
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="text"
                    value={customQuery}
                    onChange={(e) => setCustomQuery(e.target.value)}
                    placeholder={
                      en
                        ? 'Optional: refine detected object (e.g., HPLC, mitochondrion, syringe)…'
                        : 'Opcional: refinar objeto detectado (ex.: HPLC, mitocôndria, seringa)…'
                    }
                    className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!imageDataUrl || searching}
                  className="sf-focus shrink-0 rounded-lg bg-[#0b6e66] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#085952] disabled:opacity-45"
                >
                  {searching ? (en ? 'Searching…' : 'Buscando…') : en ? 'Re-rank' : 'Buscar'}
                </button>
              </form>

              {searchError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                  {searchError}
                </div>
              )}

              {/* Detected Object & Similarity Summary */}
              {output && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-teal-950">
                      {output.engine.startsWith('clip')
                        ? en ? 'CLIP Recognition' : 'Reconhecimento CLIP'
                        : en ? 'Visual Structure Analysis' : 'Análise Estrutural Local'}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[9.5px] font-medium text-slate-600 ring-1 ring-slate-200">
                      {output.engine === 'clip-webgpu'
                        ? 'CLIP · WebGPU'
                        : output.engine === 'clip-wasm'
                        ? 'CLIP · WASM'
                        : en ? 'Offline descriptor · 92-dim' : 'Descritor offline · 92-dim'}
                    </span>
                  </div>

                  {output.detectedConcepts.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {output.detectedConcepts.map((dc) => (
                        <button
                          key={dc.concept.id}
                          type="button"
                          onClick={() => {
                            setCustomQuery(dc.concept.searchQuery);
                            if (imageDataUrl) {
                              void executeSearch(imageDataUrl, fileName, { override: dc.concept.searchQuery });
                            }
                          }}
                          className="sf-focus inline-flex items-center gap-1.5 rounded-full border border-teal-300 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-teal-900 hover:bg-teal-100"
                        >
                          <span>{en ? dc.concept.labelEn : dc.concept.labelPt}</span>
                          <span className="rounded-full bg-teal-50 px-1 text-[9px] text-teal-700 tabular-nums">
                            {dc.confidence}%
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1 text-[10px] text-slate-600">
                      {en
                        ? `Matched by shape (${output.descriptor.aspectHint}) and edge geometry. Enable local CLIP AI or type a term above for deeper semantic recognition.`
                        : `Buscando por forma (${output.descriptor.aspectHint === 'tall' ? 'vertical' : output.descriptor.aspectHint === 'wide' ? 'horizontal' : 'quadrada'}) e geometria de bordas. Ative a IA CLIP local ou digite um termo acima para reconhecimento semântico avançado.`}
                    </p>
                  )}
                </div>
              )}

              {/* Results Grid */}
              {!imageDataUrl && !searching ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-12 text-center">
                  <ScanSearch className="h-9 w-9 text-slate-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-700">
                    {en ? 'Upload or photograph any scientific object' : 'Envie ou fotografe qualquer objeto científico'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    {en
                      ? 'SciRender identifies it locally (structural fingerprint + optional open-source CLIP) and finds the closest open-licensed vector drawings from 20,086+ catalog icons and Wikimedia Commons.'
                      : 'O SciRender identifica localmente (impressão estrutural + CLIP open source opcional) e localiza os vetores abertos mais semelhantes nos 20.086+ ícones do catálogo e Wikimedia Commons.'}
                  </p>
                </div>
              ) : searching ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-36 animate-pulse rounded-xl border border-slate-100 bg-slate-100" />
                  ))}
                </div>
              ) : output && output.results.length > 0 ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {output.results.map((res) => {
                    const badge = tierBadge(res.tier);
                    return (
                      <div
                        key={res.item.id}
                        className="group flex flex-col rounded-xl border border-slate-200 bg-white p-2 transition-[border-color,box-shadow] hover:border-teal-500 hover:shadow-md"
                      >
                        <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-50/90 p-1.5">
                          <img
                            src={apiUrl(res.item.thumbnailUrl)}
                            alt={res.item.titleEn}
                            width={84}
                            height={84}
                            loading="lazy"
                            className="max-h-20 max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
                          />
                          <span
                            className={`absolute top-1 left-1 rounded-full border px-1.5 py-0.5 text-[8.5px] font-semibold ${badge.cls}`}
                          >
                            {badge.label} · {res.score}%
                          </span>
                        </div>
                        <div className="mt-2 truncate text-[11px] font-semibold text-slate-900">
                          {en ? res.item.titleEn : res.item.titlePt}
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[9px] text-slate-500">
                          <span className="truncate">{res.item.source}</span>
                          <span className="shrink-0 rounded bg-slate-100 px-1 py-0.5 font-medium text-slate-600">
                            {res.item.license}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400 tabular-nums">
                          <span className="truncate">{en ? res.reasonEn : res.reasonPt}</span>
                          <span>V{res.visualScore}</span>
                        </div>
                        <div className="mt-2 flex gap-1">
                          <button
                            type="button"
                            onClick={() => void handleInsertItem(res.item)}
                            className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0b6e66] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#085952]"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            {en ? 'Insert' : 'Inserir'}
                          </button>
                          {res.item.sourceUrl && res.item.sourceUrl.startsWith('http') && (
                            <a
                              href={res.item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={en ? 'View original source' : 'Ver fonte original'}
                              className="sf-focus flex items-center justify-center rounded-lg border border-slate-200 px-1.5 text-slate-400 hover:border-teal-400 hover:text-teal-700"
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                  {en ? 'No matching items found. Try refining the term above.' : 'Nenhum resultado encontrado. Tente refinar o termo acima.'}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
