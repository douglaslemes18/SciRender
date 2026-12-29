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
import { BYOK_PROVIDERS, callSciRenderAi, useByokVault } from '../lib/ai-client.js';
import { apiUrl } from '../lib/api.js';
import { ByokBadge } from './ByokBadge.js';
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
  const byokVault = useByokVault();
  const visualConn = (() => {
    const t = byokVault.routes.visual;
    if (!t || t === 'site') return null;
    return byokVault.connections.find((c) => c.id === t) ?? null;
  })();
  const cloudProviderName = visualConn
    ? visualConn.label || BYOK_PROVIDERS[visualConn.provider].shortLabel
    : en
    ? 'Cloud'
    : 'Nuvem';

  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [customQuery, setCustomQuery] = useState('');
  const [includeWikimedia, setIncludeWikimedia] = useState(true);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [output, setOutput] = useState<VisualSearchOutput | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [resultFilter, setResultFilter] = useState<'all' | 'exact' | 'similar' | 'wikimedia'>('all');
  const [insertedToast, setInsertedToast] = useState<string | null>(null);

  // Open-source SigLIP Local AI + optional Cloud Gemini AI state
  const [clipDevice, setClipDevice] = useState<'webgpu' | 'wasm' | null>(() => getClipReadyDevice());
  const [clipLoading, setClipLoading] = useState(false);
  const [clipProgress, setClipProgress] = useState<{ label: string; pct: number } | null>(null);
  const [clipError, setClipError] = useState<string | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudMatches, setCloudMatches] = useState<Array<{ label: string; search: string }>>([]);
  const [activeEngineMode, setActiveEngineMode] = useState<'cloud' | 'local' | null>(null);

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
          ? en ? 'SigLIP ready' : 'SigLIP pronto'
          : ev.file
          ? `${ev.file.split('/').pop()} (${pct}%)`
          : en ? 'Loading open-source SigLIP…' : 'Carregando SigLIP open source…';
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
      opts?: { override?: string; forceClip?: boolean; wiki?: boolean; cloudOverride?: boolean; cloudLabel?: string }
    ) => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await runVisualSearch({
          imageDataUrl: dataUrl,
          fileName: name,
          overrideQuery: opts?.override,
          includeWikimedia: opts?.wiki ?? includeWikimedia,
          useClipIfReady: !opts?.cloudOverride,
          forceClip: opts?.forceClip,
          cloudOverride: opts?.cloudOverride,
          cloudLabel: opts?.cloudLabel
        });
        setOutput(res);
        setIndexedStats({ total: res.indexedCount, clip: res.clipIndexedCount });
        if (res.engine.startsWith('siglip')) {
          setClipDevice(res.engine === 'siglip-webgpu' ? 'webgpu' : 'wasm');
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
      setOutput(null);
      setSearchError(null);
      setCloudError(null);
      setCloudMatches([]);
      setActiveEngineMode(null);
      // Do NOT auto-run an engine before the user picks Cloud AI vs Local SigLIP
    };
    reader.readAsDataURL(file);
  };

  const handleRunLocal = async (url?: string, name?: string) => {
    const targetUrl = url ?? imageDataUrl;
    if (!targetUrl) return;
    setActiveEngineMode('local');
    setCloudError(null);
    setCloudMatches([]);
    setCustomQuery('');
    await executeSearch(targetUrl, name ?? fileName, {
      wiki: includeWikimedia,
      forceClip: Boolean(clipDevice)
    });
  };

  const handleCloudIdentify = async () => {
    if (!imageDataUrl || cloudLoading) return;
    setActiveEngineMode('cloud');
    setCloudLoading(true);
    setCloudError(null);
    setSearchError(null);
    try {
      let payloadDataUrl = imageDataUrl;
      if (!/^data:image\/(?:png|jpeg|webp);base64,/i.test(payloadDataUrl)) {
        throw new Error(en ? 'Use PNG, JPG, or WebP images for Cloud AI.' : 'Use imagem PNG, JPG ou WebP na IA na Nuvem.');
      }
      const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/i.exec(payloadDataUrl);
      if (!m || !m[1] || !m[2]) {
        throw new Error(en ? 'Unsupported image format.' : 'Formato de imagem inválido.');
      }
      const aiRes = await callSciRenderAi({
        mode: 'visual',
        mimeType: m[1].toLowerCase(),
        dataBase64: m[2],
        en
      });
      if (!aiRes.ok || !Array.isArray(aiRes.nodes) || aiRes.nodes.length === 0) {
        throw new Error(aiRes.error || `HTTP ${aiRes.status}`);
      }
      setCloudMatches(aiRes.nodes.slice(0, 3));
      const bestNode = aiRes.nodes[0]!;
      const bestQuery = bestNode.search || bestNode.label;
      setCustomQuery(bestQuery);
      // Pass cloudOverride=true so local SigLIP/shape guesses do NOT interfere with Gemini results!
      await executeSearch(imageDataUrl, fileName, {
        override: bestQuery,
        wiki: includeWikimedia,
        cloudOverride: true,
        cloudLabel: bestNode.label
      });
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudLoading(false);
    }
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
          ? `Could not load SigLIP model (offline or blocked CDN). Instant database shape search remains active. (${String(err)})`
          : `Não foi possível baixar o modelo SigLIP (offline ou rede bloqueada). A busca direta por forma no banco continua funcionando. (${String(err)})`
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

  const handleInsertItem = async (item: CatalogItem, keepOpen = false) => {
    await addIconToCanvas(item);
    if (keepOpen) {
      setInsertedToast(en ? `Added “${item.titleEn}”` : `“${item.titlePt || item.titleEn}” adicionado`);
      window.setTimeout(() => setInsertedToast(null), 1800);
    } else {
      onClose();
    }
  };

  const handleQuickSample = async (query: string, sampleName: string) => {
    setSearchError(null);
    setSearching(true);
    try {
      const res = await fetch(apiUrl(`/api/catalog/search?q=${encodeURIComponent(query)}&limit=1`));
      if (res.ok) {
        const data = (await res.json()) as { items?: CatalogItem[] };
        const first = data.items?.[0];
        if (first) {
          const svgRes = await fetch(apiUrl(first.thumbnailUrl));
          if (svgRes.ok) {
            const blob = await svgRes.blob();
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const rd = new FileReader();
              rd.onload = () => resolve(String(rd.result));
              rd.onerror = () => reject(rd.error);
              rd.readAsDataURL(blob);
            });
            setImageDataUrl(dataUrl);
            setFileName(sampleName);
            setCustomQuery('');
            setResultFilter('all');
            await executeSearch(dataUrl, sampleName);
            return;
          }
        }
      }
      setSearchError(en ? 'Could not load sample image.' : 'Não foi possível carregar o exemplo.');
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      setSearching(false);
    }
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
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_68px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200 sm:h-9 sm:w-9">
              <ScanSearch className="h-4 w-4 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="visual-search-title" className="truncate text-[13px] font-semibold text-slate-950 sm:text-base">
                {en ? 'AI Visual Search (Local + Optional Cloud)' : 'Busca Visual IA (Local + Nuvem opcional)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Upload or photograph lab equipment, molecules, or cells — local SigLIP or instant 0-MB Cloud AI.'
                  : 'Envie ou fotografe equipamentos, moléculas ou células — SigLIP local ou IA na Nuvem (0 MB download).'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ByokBadge mode="visual" compact className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={onClose}
              aria-label={en ? 'Close' : 'Fechar'}
              className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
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

              {/* Card 1: 100% Local AI Engine (SigLIP + Database) */}
              <div className={`space-y-2 rounded-xl border border-emerald-200/90 bg-emerald-50/40 p-3 text-[11px] ${output ? 'hidden lg:block' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Cpu className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    {en ? 'Local AI (SigLIP)' : 'IA Local (SigLIP)'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold uppercase text-emerald-800">
                    {clipDevice ? (
                      <>
                        <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                        LOCAL · {clipDevice}
                      </>
                    ) : (
                      'LOCAL'
                    )}
                  </span>
                </div>
                <p className="text-[10px] leading-snug text-slate-600">
                  {en
                    ? 'Runs inside your browser (~89 MB cached once). Your photo never leaves your device.'
                    : 'Roda no seu navegador (~89 MB em cache único). Sua foto não sai do dispositivo.'}
                </p>

                {!clipDevice && (
                  <button
                    type="button"
                    disabled={clipLoading}
                    onClick={() => void handleEnableClip()}
                    className="sf-focus flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-60"
                  >
                    {clipLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {clipLoading
                        ? en ? 'Loading SigLIP model…' : 'Carregando modelo SigLIP…'
                        : en ? 'Enable Local AI (SigLIP)' : 'Ativar IA Local (SigLIP)'}
                    </span>
                  </button>
                )}

                {clipLoading && clipProgress && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-emerald-600 transition-[width] duration-200"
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

              {/* Card 2: Online Cloud AI Engine (0 MB download) */}
              <div className={`space-y-2 rounded-xl border border-sky-200/90 bg-sky-50/40 p-3 text-[11px] ${output ? 'hidden lg:block' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <Sparkles className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                    {visualConn
                      ? en ? `Online AI (${cloudProviderName})` : `IA Online (${cloudProviderName})`
                      : en ? 'Online AI (Cloud)' : 'IA Online (Nuvem)'}
                  </span>
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[9px] font-bold uppercase text-sky-800">
                    ONLINE · 0 MB
                  </span>
                </div>
                <p className="text-[10px] leading-snug text-slate-600">
                  {en
                    ? 'Sends the photo to the online AI (free site pool or your BYOK key). Faster and more accurate, zero model download.'
                    : 'Envia a foto para a IA online (gratuita do site ou sua chave BYOK). Mais precisa e sem baixar modelo.'}
                </p>

                <button
                  type="button"
                  disabled={!imageDataUrl || cloudLoading}
                  onClick={() => void handleCloudIdentify()}
                  className="sf-focus flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0b6e66] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
                >
                  {cloudLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {cloudLoading
                      ? en
                        ? visualConn ? `Identifying with ${cloudProviderName}…` : 'Identifying online…'
                        : visualConn ? `Identificando com ${cloudProviderName}…` : 'Identificando online…'
                      : visualConn
                      ? en ? `Identify with ${cloudProviderName} (0 MB)` : `Identificar com ${cloudProviderName} (0 MB)`
                      : en ? 'Identify with Online AI (0 MB)' : 'Identificar com IA Online (0 MB)'}
                  </span>
                </button>

                {cloudError && (
                  <div className="rounded bg-red-50 px-2 py-1 text-[9.5px] leading-snug text-red-900 ring-1 ring-red-200">
                    {cloudError}
                  </div>
                )}

                {cloudMatches.length > 0 && (
                  <div className="space-y-1 rounded-lg bg-teal-50/70 p-2 ring-1 ring-teal-200">
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-teal-800">
                      {en ? 'Online AI detected' : 'Detectado pela IA online'}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {cloudMatches.map((m, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            const q = m.search || m.label;
                            setCustomQuery(q);
                            if (imageDataUrl) {
                              void executeSearch(imageDataUrl, fileName, {
                                override: q,
                                wiki: includeWikimedia,
                                cloudOverride: true,
                                cloudLabel: m.label
                              });
                            }
                          }}
                          className="sf-focus rounded-full border border-teal-300 bg-white px-2 py-0.5 text-[9.5px] font-semibold text-teal-900 hover:bg-teal-100"
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Local Vector Index Controls (hidden on mobile after search so results show immediately) */}
              <div className={`space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-[11px] ${output ? 'hidden lg:block' : ''}`}>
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
              {/* Always-visible engine switcher once a photo is loaded (desktop + mobile) */}
              {imageDataUrl && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/90 p-1.5">
                  <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Engine:' : 'Motor:'}
                  </span>
                  <button
                    type="button"
                    disabled={cloudLoading}
                    onClick={() => void handleCloudIdentify()}
                    className={`sf-focus inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      activeEngineMode === 'cloud'
                        ? 'bg-[#0b6e66] text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
                    }`}
                  >
                    {cloudLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    {visualConn
                      ? en ? `Online AI (${cloudProviderName})` : `IA Online (${cloudProviderName})`
                      : en ? 'Online AI' : 'IA Online'}
                  </button>
                  <button
                    type="button"
                    disabled={searching && activeEngineMode === 'local'}
                    onClick={() => void handleRunLocal()}
                    className={`sf-focus inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      activeEngineMode === 'local'
                        ? 'bg-slate-800 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
                    }`}
                  >
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Local (SigLIP / DB)' : 'Local (SigLIP / Banco)'}
                  </button>
                </div>
              )}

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
                <div
                  className={`rounded-xl border p-3 text-[11px] ${
                    output.lowConfidence
                      ? 'border-amber-200 bg-amber-50/70'
                      : 'border-teal-200 bg-teal-50/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`font-semibold ${output.lowConfidence ? 'text-amber-950' : 'text-teal-950'}`}>
                      {output.engine === 'cloud-gemini'
                        ? en
                          ? `Cloud AI Recognition (${cloudProviderName})`
                          : `Reconhecimento IA na Nuvem (${cloudProviderName})`
                        : output.engine.startsWith('siglip')
                        ? en ? 'SigLIP + Database Validation' : 'Validação SigLIP + Banco de Dados'
                        : output.engine === 'db-structural'
                        ? en ? 'Database Shape Validation' : 'Validação por Forma no Banco'
                        : en ? 'Visual Structure Analysis' : 'Análise Estrutural Local'}
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 text-[9.5px] font-medium text-slate-600 ring-1 ring-slate-200">
                      {output.engine === 'cloud-gemini'
                        ? `${cloudProviderName} · 0 MB`
                        : output.engine === 'siglip-webgpu'
                        ? 'SigLIP + DB · WebGPU'
                        : output.engine === 'siglip-wasm'
                        ? 'SigLIP + DB · WASM'
                        : output.engine === 'db-structural'
                        ? en ? 'DB Shape Index · 0 MB' : 'Índice do Banco · 0 MB'
                        : en ? 'Offline descriptor · 92-dim' : 'Descritor offline · 92-dim'}
                    </span>
                  </div>

                  {output.lowConfidence && (
                    <p className="mt-1.5 text-[10px] leading-snug text-amber-900">
                      {en
                        ? 'Low confidence — results below are visual approximations. Pick a concept chip or type the equipment name to refine.'
                        : 'Confiança baixa — os resultados abaixo são aproximações visuais. Clique em um conceito ou digite o nome do equipamento para refinar.'}
                    </p>
                  )}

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
                    <div className="mt-1.5 space-y-1.5">
                      <p className="text-[10px] text-slate-600">
                        {en
                          ? `Matched by shape (${output.descriptor.aspectHint}) and edge geometry. Pick a quick category below or enable local SigLIP AI:`
                          : `Buscando por forma (${output.descriptor.aspectHint === 'tall' ? 'vertical' : output.descriptor.aspectHint === 'wide' ? 'horizontal' : 'quadrada'}) e geometria. Toque numa categoria rápida ou ative a IA SigLIP local:`}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            { q: 'Agilent HPLC', label: 'HPLC' },
                            { q: 'microscope', label: en ? 'Microscope' : 'Microscópio' },
                            { q: 'centrifuge', label: en ? 'Centrifuge' : 'Centrífuga' },
                            { q: 'syringe', label: en ? 'Syringe' : 'Seringa' },
                            { q: 'erlenmeyer', label: 'Erlenmeyer' },
                            { q: 'stem cell', label: en ? 'Cell' : 'Célula' },
                            { q: 'dna', label: 'DNA' },
                            { q: 'filtration', label: en ? 'Filter' : 'Filtro' }
                          ] as const
                        ).map((chip) => (
                          <button
                            key={chip.q}
                            type="button"
                            onClick={() => {
                              setCustomQuery(chip.q);
                              if (imageDataUrl) {
                                void executeSearch(imageDataUrl, fileName, { override: chip.q });
                              }
                            }}
                            className="sf-focus rounded-full border border-teal-200 bg-white px-2 py-0.5 text-[10px] font-medium text-teal-800 hover:border-teal-500 hover:bg-teal-100"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Results Grid */}
              {insertedToast && (
                <div role="status" className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-[11px] font-medium text-teal-900">
                  {insertedToast}
                </div>
              )}

              {output && output.results.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]" role="group" aria-label={en ? 'Filter matches' : 'Filtrar correspondências'}>
                  {(
                    [
                      { id: 'all', label: en ? `All (${output.results.length})` : `Todos (${output.results.length})` },
                      { id: 'exact', label: en ? `Exact/High (${output.results.filter((r) => r.tier === 'exact').length})` : `Exata/Alta (${output.results.filter((r) => r.tier === 'exact').length})` },
                      { id: 'similar', label: en ? `Similar (${output.results.filter((r) => r.tier === 'similar').length})` : `Semelhantes (${output.results.filter((r) => r.tier === 'similar').length})` },
                      { id: 'wikimedia', label: `Wikimedia (${output.results.filter((r) => r.item.source === 'wikimedia').length})` }
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={resultFilter === f.id}
                      onClick={() => setResultFilter(f.id)}
                      className={`sf-focus rounded-full border px-2.5 py-0.5 font-semibold transition-colors ${
                        resultFilter === f.id
                          ? 'border-teal-600 bg-teal-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {imageDataUrl && !output && !searching && !cloudLoading && (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-teal-200 bg-teal-50/35 px-5 py-8 text-center">
                  <Sparkles className="h-8 w-8 text-teal-700" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-bold text-slate-900">
                    {en ? 'How would you like to analyze this photo?' : 'Como deseja analisar esta foto?'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-600">
                    {en
                      ? 'Choose an engine below. You can switch between them anytime with 1 click.'
                      : 'Escolha o motor abaixo. Você pode alternar entre eles depois em 1 clique.'}
                  </p>
                  <div className="mt-4 grid w-full max-w-md grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => void handleCloudIdentify()}
                      className="sf-focus flex flex-col items-center gap-1 rounded-xl border border-teal-600 bg-[#0b6e66] px-4 py-3 text-white shadow-sm hover:bg-[#085952]"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span className="text-xs font-bold">
                        {visualConn
                          ? en ? `Online AI (${cloudProviderName})` : `Usar IA Online (${cloudProviderName})`
                          : en ? 'Online AI (0 MB)' : 'Usar IA Online (0 MB)'}
                      </span>
                      <span className="text-[10px] text-teal-100">
                        {en ? 'High accuracy · 0 MB download' : 'Mais preciso · 0 MB download'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRunLocal()}
                      className="sf-focus flex flex-col items-center gap-1 rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-800 shadow-sm hover:border-teal-500 hover:bg-teal-50/50"
                    >
                      <Cpu className="h-4 w-4 text-teal-700" aria-hidden="true" />
                      <span className="text-xs font-bold">
                        {en ? 'Local (SigLIP / DB)' : 'Usar Local (SigLIP)'}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {en ? '100% browser · zero API' : '100% navegador · sem API'}
                      </span>
                    </button>
                  </div>
                  {cloudError && (
                    <div className="mt-3 max-w-md rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-900">
                      {cloudError}
                    </div>
                  )}
                </div>
              )}

              {!imageDataUrl && !searching ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
                  <ScanSearch className="h-9 w-9 text-teal-600/70" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold text-slate-800">
                    {en ? 'Upload or photograph any scientific object' : 'Envie ou fotografe qualquer objeto científico'}
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500">
                    {en
                      ? '1. Send/paste photo → 2. Check detected concept → 3. Click to insert open-licensed SVG.'
                      : '1. Envie/cole a foto → 2. Confira o conceito → 3. Insira o vetor aberto em 1 clique.'}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {en ? 'Try sample:' : 'Testar agora:'}
                    </span>
                    {(
                      [
                        { q: 'Agilent HPLC', file: 'hplc-sample.svg', label: 'HPLC' },
                        { q: 'microscope', file: 'microscope-sample.svg', label: en ? 'Microscope' : 'Microscópio' },
                        { q: 'stem cell', file: 'cell-sample.svg', label: en ? 'Cell' : 'Célula' },
                        { q: 'erlenmeyer', file: 'erlenmeyer-sample.svg', label: 'Erlenmeyer' }
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.file}
                        type="button"
                        onClick={() => void handleQuickSample(s.q, s.file)}
                        className="sf-focus rounded-full border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:border-teal-500 hover:bg-teal-50"
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : searching ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-36 animate-pulse rounded-xl border border-slate-100 bg-slate-100" />
                  ))}
                </div>
              ) : output && output.results.length > 0 ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {output.results
                    .filter((res) => {
                      if (resultFilter === 'exact') return res.tier === 'exact';
                      if (resultFilter === 'similar') return res.tier === 'similar';
                      if (resultFilter === 'wikimedia') return res.item.source === 'wikimedia';
                      return true;
                    })
                    .map((res) => {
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
                          <span
                            title={en ? 'Visual shape & edge similarity score' : 'Similaridade visual de forma e bordas'}
                          >
                            V{res.visualScore}
                          </span>
                        </div>
                        <div className="mt-2 flex gap-1">
                          <button
                            type="button"
                            onClick={() => void handleInsertItem(res.item, false)}
                            className="sf-focus flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#0b6e66] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#085952]"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            {en ? 'Insert' : 'Inserir'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleInsertItem(res.item, true)}
                            title={en ? 'Add & keep searching' : 'Adicionar e continuar buscando'}
                            aria-label={en ? 'Add & keep open' : 'Adicionar e manter aberto'}
                            className="sf-focus flex items-center justify-center rounded-lg border border-teal-200 bg-teal-50 px-1.5 text-teal-800 hover:bg-teal-100"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          </button>
                          {res.item.sourceUrl && /^https?:\/\//i.test(res.item.sourceUrl) && (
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
