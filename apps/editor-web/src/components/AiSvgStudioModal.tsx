import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Shapes,
  Sparkles,
  Trash2,
  Wand2,
  X
} from 'lucide-react';
import { countNodeAnchoredConnectors, extractColorsFromSvg } from '@scifig/editor-core';
import { BYOK_PROVIDERS, callSciRenderAi, useByokVault } from '../lib/ai-client.js';
import { ByokBadge } from './ByokBadge.js';
import { useI18n } from '../lib/i18n.js';
import {
  vectorizeImageDataUrl,
  type VectorizeMode,
  type VectorizeResult
} from '../lib/image-vectorizer.js';
import { sanitizeSvgClient } from '../lib/sanitize-svg.js';
import { processUploadedSvgFile } from '../lib/upload-sanitizer.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface AiSvgStudioModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: 'generate' | 'vectorize';
  /** When set, inserts replace this exact icon node IN PLACE keeping all arrows connected. */
  replaceNodeId?: string | null;
  /** Optional pre-filled prompt (e.g. forwarded from Visual Search). */
  initialPrompt?: string;
  /** Optional pre-attached reference image data URL (PNG/JPG/WebP). */
  initialRefDataUrl?: string | null;
  /** Optional filename for pre-attached reference image. */
  initialRefFileName?: string | null;
}

type SvgStyleId = 'flat' | 'lineart' | 'isometric' | 'schematic';

const STYLE_OPTIONS: Array<{ id: SvgStyleId; pt: string; en: string; descPt: string; descEn: string }> = [
  { id: 'flat', pt: 'Flat Científico', en: 'Flat Scientific', descPt: 'Estilo BioRender suave', descEn: 'Soft BioRender-like' },
  { id: 'lineart', pt: 'Line Art', en: 'Line Art', descPt: 'Traço limpo P&B', descEn: 'Crisp B&W stroke' },
  { id: 'isometric', pt: 'Isométrico', en: 'Isometric', descPt: '2.5D com camadas', descEn: '2.5D layered flat' },
  { id: 'schematic', pt: 'Esquemático', en: 'Schematic', descPt: 'Didático / livro-texto', descEn: 'Textbook diagram' }
];

const PROMPT_EXAMPLES: Array<{ labelPt: string; labelEn: string; pt: string; en: string }> = [
  {
    labelPt: 'Frasco Kitasato',
    labelEn: 'Kitasato flask',
    pt: 'Frasco Kitasato cônico de filtração a vácuo com braço lateral e líquido azul claro',
    en: 'Conical Kitasato vacuum filtration flask with side arm and light blue liquid'
  },
  {
    labelPt: 'Filtro de seringa',
    labelEn: 'Syringe filter',
    pt: 'Filtro de seringa PTFE circular azul visto em perspectiva leve',
    en: 'Blue circular PTFE syringe filter in slight perspective'
  },
  {
    labelPt: 'Receptor de membrana',
    labelEn: 'Membrane receptor',
    pt: 'Receptor transmembrana em bicamada fosfolipídica com canal iônico',
    en: 'Transmembrane receptor inside phospholipid bilayer with ion channel'
  },
  {
    labelPt: 'Eletrodo de pH',
    labelEn: 'pH electrode',
    pt: 'Eletrodo combinado de pH com bulbo de vidro e cabo superior',
    en: 'Combined pH electrode with glass bulb and top cable'
  }
];

function svgToSafeDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function formatBytes(n: number): string {
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'scirender-icon'
  );
}

function downloadSvgFile(svg: string, filename: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.svg') ? filename : `${filename}.svg`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Falha ao ler arquivo local.'));
    reader.readAsDataURL(file);
  });
}

const CHECKER_BG: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
  backgroundSize: '14px 14px',
  backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
  backgroundColor: '#f8fafc'
};

export function AiSvgStudioModal({
  open,
  onClose,
  initialTab = 'generate',
  replaceNodeId = null,
  initialPrompt = '',
  initialRefDataUrl = null,
  initialRefFileName = null
}: AiSvgStudioModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const doc = useEditorStore((s) => s.doc);
  const addUserUpload = useEditorStore((s) => s.addUserUpload);
  const replaceIconWithUpload = useEditorStore((s) => s.replaceIconWithUpload);
  const setStatus = useEditorStore((s) => s.setStatus);
  const replaceTarget =
    replaceNodeId &&
    (doc.nodes[replaceNodeId]?.type === 'icon' || doc.nodes[replaceNodeId]?.type === 'shape')
      ? doc.nodes[replaceNodeId]!
      : null;
  const replaceArrowCount = replaceTarget ? countNodeAnchoredConnectors(doc, replaceTarget.id) : 0;
  const byokVault = useByokVault();
  const byokCfg = (() => {
    const t = byokVault.routes.svg;
    if (!t || t === 'site') return null;
    return byokVault.connections.find((c) => c.id === t) ?? null;
  })();

  const [tab, setTab] = useState<'generate' | 'vectorize'>(initialTab);
  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    if (initialPrompt) setPrompt(initialPrompt.slice(0, 500));
    if (initialRefDataUrl) {
      const m = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(initialRefDataUrl);
      if (m?.[1]) {
        if (initialTab === 'vectorize') {
          setVecSrcUrl(initialRefDataUrl);
          setVecFileName(initialRefFileName || 'reference.png');
        } else {
          setRefDataUrl(initialRefDataUrl);
          setRefMime(m[1].toLowerCase());
          setRefFileName(initialRefFileName || 'reference.png');
        }
      }
    }
  }, [open, initialTab, initialPrompt, initialRefDataUrl, initialRefFileName]);

  // --- Tab 1: AI SVG Generation (Gemini via /api/ai/diagram mode='svg') ---
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState<SvgStyleId>('flat');
  const [refFileName, setRefFileName] = useState<string | null>(null);
  const [refDataUrl, setRefDataUrl] = useState<string | null>(null);
  const [refMime, setRefMime] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [genTitle, setGenTitle] = useState('');
  const [genSvg, setGenSvg] = useState<string | null>(null);
  const [genColors, setGenColors] = useState<string[]>([]);
  const [insertingGen, setInsertingGen] = useState(false);
  const refInputRef = useRef<HTMLInputElement | null>(null);

  // --- Tab 2: Local 0-cost Image -> SVG Vectorizer ---
  const [vecFileName, setVecFileName] = useState<string | null>(null);
  const [vecSrcUrl, setVecSrcUrl] = useState<string | null>(null);
  const [vecMode, setVecMode] = useState<VectorizeMode>('poster');
  const [vecColors, setVecColors] = useState(5);
  const [vecThreshold, setVecThreshold] = useState(185);
  const [vecFgHex, setVecFgHex] = useState('#0f766e');
  const [vecMaxDim, setVecMaxDim] = useState(120);
  const [vecSimplify, setVecSimplify] = useState(0.9);
  const [vectorizing, setVectorizing] = useState(false);
  const [vecError, setVecError] = useState<string | null>(null);
  const [vecResult, setVecResult] = useState<VectorizeResult | null>(null);
  const [insertingVec, setInsertingVec] = useState(false);
  const vecInputRef = useRef<HTMLInputElement | null>(null);

  const [previewBg, setPreviewBg] = useState<'checker' | 'white'>('checker');

  const handleRefImage = async (file: File | null) => {
    if (!file) return;
    setGenError(null);
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.type)) {
      setGenError(en ? 'Use PNG, JPG, or WebP reference image.' : 'Use uma imagem de referência PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setGenError(en ? 'Reference image must be ≤ 3 MB.' : 'Imagem de referência deve ter no máximo 3 MB.');
      return;
    }
    try {
      const url = await readFileAsDataUrl(file);
      setRefDataUrl(url);
      setRefMime(file.type);
      setRefFileName(file.name);
    } catch {
      setGenError(en ? 'Failed to read image.' : 'Falha ao ler a imagem.');
    }
  };

  const handleGenerate = async () => {
    const trimmed = prompt.trim();
    if (trimmed.length < 3 && !refDataUrl) {
      setGenError(
        en
          ? 'Describe the icon or upload a reference image.'
          : 'Descreva o ícone ou envie uma imagem de referência.'
      );
      return;
    }
    setGenerating(true);
    setGenError(null);
    try {
      const aiRes = await callSciRenderAi({
        mode: 'svg',
        text: trimmed,
        style,
        en,
        ...(refDataUrl && refMime
          ? (() => {
              const commaIdx = refDataUrl.indexOf(',');
              const dataBase64 = commaIdx >= 0 ? refDataUrl.slice(commaIdx + 1) : '';
              return dataBase64 ? { mimeType: refMime, dataBase64 } : {};
            })()
          : {})
      });
      if (!aiRes.ok || !aiRes.svg) {
        setGenError(aiRes.error || (en ? 'Failed to generate SVG.' : 'Não foi possível gerar o SVG agora.'));
        return;
      }

      // Already double-sanitized by ai-client; keep explicit defense in depth before rendering
      const safe = sanitizeSvgClient(aiRes.svg);
      if (!safe.toLowerCase().includes('<svg')) {
        setGenError(en ? 'Generated SVG was blocked by sanitizer.' : 'O SVG retornado foi bloqueado pela sanitização.');
        return;
      }
      setGenTitle(aiRes.title?.trim() || trimmed.slice(0, 40) || (en ? 'AI Icon' : 'Ícone IA'));
      setGenSvg(safe);
      setGenColors(extractColorsFromSvg(safe).slice(0, 12));
      if (aiRes.fallbackFrom) {
        setStatus(
          en
            ? `Failover: ${aiRes.fallbackFrom} failed → SVG generated by ${aiRes.providerLabel}.`
            : `Fallback: ${aiRes.fallbackFrom} falhou → SVG gerado por ${aiRes.providerLabel}.`
        );
      }
    } catch {
      setGenError(
        en
          ? 'Network error calling cloud AI. Try the 0 MB local vectorizer tab.'
          : 'Erro de rede ao chamar a IA na nuvem. Você pode usar a aba Vetorizar (0 MB local).'
      );
    } finally {
      setGenerating(false);
    }
  };

  const runVectorize = useCallback(async (src: string) => {
    setVectorizing(true);
    setVecError(null);
    try {
      const res = await vectorizeImageDataUrl(src, {
        mode: vecMode,
        colors: vecColors,
        threshold: vecThreshold,
        foregroundHex: vecFgHex,
        maxDim: vecMaxDim,
        simplify: vecSimplify
      });
      const safe = sanitizeSvgClient(res.svg);
      if (!safe.toLowerCase().includes('<svg')) {
        setVecError(en ? 'Vectorized output was empty.' : 'A vetorização resultou em um SVG vazio.');
        setVecResult(null);
      } else {
        setVecResult({ ...res, svg: safe, bytes: safe.length });
      }
    } catch (err) {
      setVecError(err instanceof Error ? err.message : en ? 'Vectorization failed.' : 'Falha na vetorização.');
      setVecResult(null);
    } finally {
      setVectorizing(false);
    }
  }, [vecMode, vecColors, vecThreshold, vecFgHex, vecMaxDim, vecSimplify, en]);

  useEffect(() => {
    if (!open || tab !== 'vectorize' || !vecSrcUrl) return;
    const t = setTimeout(() => {
      void runVectorize(vecSrcUrl);
    }, 180);
    return () => clearTimeout(t);
  }, [open, tab, vecSrcUrl, runVectorize]);

  const handleVecImage = async (file: File | null) => {
    if (!file) return;
    setVecError(null);
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.type)) {
      setVecError(en ? 'Use PNG, JPG, or WebP image.' : 'Use uma imagem PNG, JPG ou WebP.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setVecError(en ? 'Image must be ≤ 6 MB.' : 'Imagem deve ter no máximo 6 MB.');
      return;
    }
    try {
      const url = await readFileAsDataUrl(file);
      setVecSrcUrl(url);
      setVecFileName(file.name);
    } catch {
      setVecError(en ? 'Failed to read image.' : 'Falha ao ler a imagem.');
    }
  };

  const insertSvgToCanvas = async (svg: string, title: string, kind: 'gen' | 'vec') => {
    if (kind === 'gen') setInsertingGen(true);
    else setInsertingVec(true);
    try {
      const file = new File([svg], `${slugify(title)}.svg`, { type: 'image/svg+xml' });
      const processed = await processUploadedSvgFile(file);
      if (replaceTarget) {
        replaceIconWithUpload(replaceTarget.id, processed);
      } else {
        addUserUpload(processed, { initialWidth: 130 });
        setStatus(
          en ? `Inserted SVG icon "${processed.title}".` : `Ícone SVG "${processed.title}" inserido na figura.`
        );
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : en ? 'Failed to insert SVG.' : 'Falha ao inserir SVG.';
      if (kind === 'gen') setGenError(msg);
      else setVecError(msg);
    } finally {
      if (kind === 'gen') setInsertingGen(false);
      else setInsertingVec(false);
    }
  };

  const genPreviewUrl = useMemo(() => (genSvg ? svgToSafeDataUrl(genSvg) : null), [genSvg]);
  const vecPreviewUrl = useMemo(() => (vecResult?.svg ? svgToSafeDataUrl(vecResult.svg) : null), [vecResult?.svg]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-2 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-svg-studio-title"
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="sf-modal-header flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <Wand2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="ai-svg-studio-title" className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {en ? 'SVG Studio — AI Generator & Local Vectorizer' : 'Estúdio SVG — Gerador IA & Vetorizador Local'}
              </h2>
              <p className="hidden text-xs text-slate-500 sm:block">
                {en
                  ? 'Create clean editable scientific icons via cloud AI or vectorize images 100% locally (0 cost).'
                  : 'Crie ícones científicos vetoriais editáveis via IA na nuvem ou vetorize imagens 100% local (custo zero).'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ByokBadge mode="svg" compact className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={onClose}
              aria-label={en ? 'Close' : 'Fechar'}
              className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab bar */}
        <div role="tablist" className="flex shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white px-4 py-2 sm:px-5">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'generate'}
            onClick={() => setTab('generate')}
            className={`sf-focus inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'generate'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {en ? 'Generate SVG (AI)' : 'Gerar SVG (IA)'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'vectorize'}
            onClick={() => setTab('vectorize')}
            className={`sf-focus inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
              tab === 'vectorize'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Shapes className="h-3.5 w-3.5" aria-hidden="true" />
            {en ? 'Vectorize Image (0 MB Local)' : 'Vetorizar Imagem (0 MB Local)'}
          </button>
          <div className="ml-auto hidden items-center gap-1 rounded-lg bg-slate-100 p-0.5 sm:flex">
            <button
              type="button"
              onClick={() => setPreviewBg('checker')}
              className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                previewBg === 'checker' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              {en ? 'Grid' : 'Grade'}
            </button>
            <button
              type="button"
              onClick={() => setPreviewBg('white')}
              className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                previewBg === 'white' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              {en ? 'White' : 'Branco'}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="sf-modal-body min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {replaceTarget && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-[11px] font-medium text-teal-950">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
              <span>
                {en
                  ? `Replacing “${replaceTarget.name}” in place${replaceArrowCount > 0 ? ` — ${replaceArrowCount} arrow(s) will stay connected` : ''}.`
                  : `Substituindo “${replaceTarget.name}” no lugar${replaceArrowCount > 0 ? ` — ${replaceArrowCount} seta(s) serão mantidas conectadas` : ''}.`}
              </span>
            </div>
          )}
          {tab === 'generate' ? (
            <div className="grid gap-4 md:grid-cols-[1.15fr_0.85fr]">
              {/* Left controls */}
              <div className="space-y-3">
                <div>
                  <label htmlFor="svg-ai-prompt" className="mb-1 block text-xs font-semibold text-slate-700">
                    {en ? 'Describe the scientific icon' : 'Descreva o ícone científico'}
                  </label>
                  <textarea
                    id="svg-ai-prompt"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    maxLength={500}
                    rows={3}
                    placeholder={
                      en
                        ? 'e.g., minimalist flat Kitasato vacuum filtration flask with blue liquid and side arm'
                        : 'Ex.: frasco Kitasato de filtração a vácuo com braço lateral e líquido azul claro'
                    }
                    className="sf-focus w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {PROMPT_EXAMPLES.map((ex, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPrompt(en ? ex.en : ex.pt)}
                        className="sf-focus rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-medium text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
                      >
                        {en ? ex.labelEn : ex.labelPt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-semibold text-slate-700">
                    {en ? 'Vector style' : 'Estilo vetorial'}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStyle(opt.id)}
                        className={`sf-focus rounded-xl border px-2.5 py-2 text-left transition ${
                          style === opt.id
                            ? 'border-teal-600 bg-teal-50 text-teal-900 ring-1 ring-teal-500/30'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-[11px] font-semibold">{en ? opt.en : opt.pt}</div>
                        <div className="text-[10px] text-slate-500">{en ? opt.descEn : opt.descPt}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-semibold text-slate-700">
                    {en ? 'Reference image (optional, max 3 MB)' : 'Imagem de referência (opcional, máx. 3 MB)'}
                  </span>
                  <input
                    ref={refInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      void handleRefImage(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                  {refDataUrl ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-teal-200 bg-teal-50/50 p-2">
                      <img
                        src={refDataUrl}
                        alt={refFileName ?? 'ref'}
                        className="h-12 w-12 shrink-0 rounded-lg border border-white bg-white object-contain"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-semibold text-slate-800">{refFileName}</div>
                        <div className="text-[10px] text-slate-500">
                          {en ? 'AI will trace this shape as SVG' : 'A IA vai usar esta forma como base'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRefDataUrl(null);
                          setRefMime(null);
                          setRefFileName(null);
                        }}
                        aria-label={en ? 'Remove reference' : 'Remover referência'}
                        className="sf-focus flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => refInputRef.current?.click()}
                      className="sf-focus flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2.5 text-xs font-medium text-slate-600 hover:border-teal-400 hover:bg-teal-50/50 hover:text-teal-800"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      {en ? 'Attach photo or sketch (PNG/JPG/WebP)' : 'Anexar foto ou rascunho (PNG/JPG/WebP)'}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => void handleGenerate()}
                    className="sf-focus inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700 disabled:opacity-60"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        {en ? 'Generating vector…' : 'Gerando vetor…'}
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {en
                          ? `Generate SVG with ${byokCfg ? BYOK_PROVIDERS[byokCfg.provider].shortLabel : 'AI'}`
                          : `Gerar SVG com ${byokCfg ? BYOK_PROVIDERS[byokCfg.provider].shortLabel : 'IA'}`}
                      </>
                    )}
                  </button>
                </div>

                <p className="text-[10px] leading-relaxed text-slate-500">
                  {byokCfg
                    ? en
                      ? `Routing exclusively to your ${BYOK_PROVIDERS[byokCfg.provider].label} key (no fallback to site API). Double SVG sanitization enabled.`
                      : `Usando exclusivamente sua chave ${BYOK_PROVIDERS[byokCfg.provider].label} (sem fallback para a API do site). Dupla sanitização do SVG ativa.`
                    : en
                    ? 'Uses the free site proxy (/api/ai/diagram) with double SVG sanitization. Click the API badge to use your own key, or switch to "Vectorize Image (0 MB Local)".'
                    : 'Usa o proxy gratuito do site (/api/ai/diagram) com dupla sanitização do SVG. Clique no selo de API para usar sua chave própria, ou use a aba "Vetorizar Imagem (0 MB Local)".'}
                </p>

                {genError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{genError}</span>
                  </div>
                )}
              </div>

              {/* Right preview */}
              <div className="flex flex-col gap-2.5">
                <div
                  style={previewBg === 'checker' ? CHECKER_BG : { backgroundColor: '#ffffff' }}
                  className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 p-4"
                >
                  {genPreviewUrl ? (
                    <img
                      src={genPreviewUrl}
                      alt={genTitle || 'SVG'}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <div className="px-4 text-center text-xs text-slate-400">
                      {generating
                        ? en
                          ? 'Drawing vector primitives…'
                          : 'Desenhando primitivas vetoriais…'
                        : en
                        ? 'Your generated editable SVG preview will appear here.'
                        : 'A pré-visualização do ícone SVG editável aparecerá aqui.'}
                    </div>
                  )}
                </div>

                {genSvg && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900">{genTitle}</span>
                      <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                        {formatBytes(genSvg.length)}
                      </span>
                    </div>
                    {genColors.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {genColors.map((hex) => (
                          <span
                            key={hex}
                            title={hex}
                            style={{ backgroundColor: hex }}
                            className="h-4 w-4 rounded-full border border-slate-300/80 shadow-xs"
                          />
                        ))}
                      </div>
                    )}
                    <div className="flex gap-1.5 pt-0.5">
                      <button
                        type="button"
                        disabled={insertingGen}
                        onClick={() => void insertSvgToCanvas(genSvg, genTitle, 'gen')}
                        className="sf-focus inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        {replaceTarget
                          ? en ? 'Replace item (keep arrows)' : 'Substituir item (manter setas)'
                          : en ? 'Insert on canvas' : 'Inserir no canvas'}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadSvgFile(genSvg, slugify(genTitle))}
                        className="sf-focus inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        .svg
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Tab 2: 100% Local Zero-Cost Vectorizer */
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={vecInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleVecImage(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => vecInputRef.current?.click()}
                  className="sf-focus inline-flex items-center gap-2 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-700"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {vecSrcUrl
                    ? en
                      ? 'Change image'
                      : 'Trocar imagem'
                    : en
                    ? 'Choose PNG / JPG / WebP'
                    : 'Escolher PNG / JPG / WebP'}
                </button>
                {vecFileName && (
                  <span className="max-w-[200px] truncate text-xs text-slate-600">{vecFileName}</span>
                )}
                <span className="ml-auto rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-200">
                  {en ? '100% local · 0 API · 0 MB' : '100% local · 0 API · 0 MB'}
                </span>
              </div>

              {/* Controls grid */}
              <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    {en ? 'Mode' : 'Modo'}
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setVecMode('poster')}
                      className={`sf-focus flex-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                        vecMode === 'poster'
                          ? 'bg-teal-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {en ? 'Color' : 'Colorido'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVecMode('silhouette')}
                      className={`sf-focus flex-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                        vecMode === 'silhouette'
                          ? 'bg-teal-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      {en ? 'Silhouette' : 'Silhueta'}
                    </button>
                  </div>
                </div>

                {vecMode === 'poster' ? (
                  <div>
                    <label className="mb-1 flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <span>{en ? 'Colors' : 'Cores'}</span>
                      <span className="text-slate-800">{vecColors}</span>
                    </label>
                    <input
                      type="range"
                      min={2}
                      max={8}
                      step={1}
                      value={vecColors}
                      onChange={(e) => setVecColors(Number(e.target.value))}
                      className="w-full accent-teal-600"
                    />
                  </div>
                ) : (
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="mb-1 flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        <span>
                          {vecResult?.usedAlpha
                            ? en ? 'Opacity' : 'Opacidade'
                            : en ? 'Threshold' : 'Limiar'}
                        </span>
                        <span className="text-slate-800">{vecThreshold}</span>
                      </label>
                      <input
                        type="range"
                        min={40}
                        max={235}
                        step={5}
                        value={vecThreshold}
                        onChange={(e) => setVecThreshold(Number(e.target.value))}
                        className="w-full accent-teal-600"
                      />
                    </div>
                    <input
                      type="color"
                      value={vecFgHex}
                      onChange={(e) => setVecFgHex(e.target.value)}
                      aria-label={en ? 'Fill color' : 'Cor do preenchimento'}
                      className="h-7 w-7 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <span>{en ? 'Resolution' : 'Detalhe'}</span>
                    <span className="text-slate-800">{vecMaxDim}px</span>
                  </label>
                  <input
                    type="range"
                    min={72}
                    max={160}
                    step={8}
                    value={vecMaxDim}
                    onChange={(e) => setVecMaxDim(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />
                </div>

                <div>
                  <label className="mb-1 flex justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <span>{en ? 'Smoothing' : 'Suavização'}</span>
                    <span className="text-slate-800">{vecSimplify.toFixed(1)}</span>
                  </label>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.1}
                    value={vecSimplify}
                    onChange={(e) => setVecSimplify(Number(e.target.value))}
                    className="w-full accent-teal-600"
                  />
                </div>
              </div>

              {vecError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{vecError}</span>
                </div>
              )}

              {/* Side-by-side preview */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-600">
                    {en ? 'Original raster' : 'Imagem original'}
                  </div>
                  <div
                    style={previewBg === 'checker' ? CHECKER_BG : { backgroundColor: '#ffffff' }}
                    className="flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-3 sm:h-60"
                  >
                    {vecSrcUrl ? (
                      <img src={vecSrcUrl} alt="Original" className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-center text-xs text-slate-400">
                        {en
                          ? 'Upload a transparent PNG, icon, logo, or sketch.'
                          : 'Envie um PNG sem fundo, ícone, logo ou rascunho.'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                    <span>{en ? 'Vectorized SVG' : 'SVG vetorizado'}</span>
                    {vecResult && (
                      <span className="text-[10px] font-normal text-slate-500">
                        {vecResult.pathCount} paths · {formatBytes(vecResult.bytes)}
                      </span>
                    )}
                  </div>
                  <div
                    style={previewBg === 'checker' ? CHECKER_BG : { backgroundColor: '#ffffff' }}
                    className="relative flex h-52 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-3 sm:h-60"
                  >
                    {vectorizing && (
                      <div className="absolute inset-0 flex items-center justify-center bg-white/60 backdrop-blur-[1px]">
                        <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
                      </div>
                    )}
                    {vecPreviewUrl ? (
                      <img src={vecPreviewUrl} alt="Vectorized" className="h-full w-full object-contain" />
                    ) : (
                      <span className="text-center text-xs text-slate-400">
                        {en ? 'Live SVG output appears here.' : 'O SVG vetorizado aparece aqui em tempo real.'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {vecResult && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {vecResult.colors.map((hex) => (
                      <span
                        key={hex}
                        title={hex}
                        style={{ backgroundColor: hex }}
                        className="h-4 w-4 rounded-full border border-slate-300/80"
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => vecSrcUrl && void runVectorize(vecSrcUrl)}
                      className="sf-focus ml-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-white"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      {en ? 'Re-run' : 'Recalcular'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        downloadSvgFile(vecResult.svg, `${slugify(vecFileName ?? 'vector')}-svg`)
                      }
                      className="sf-focus inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      .svg
                    </button>
                    <button
                      type="button"
                      disabled={insertingVec}
                      onClick={() =>
                        void insertSvgToCanvas(
                          vecResult.svg,
                          vecFileName?.replace(/\.(png|jpe?g|webp)$/i, '') || 'Vetorizado',
                          'vec'
                        )
                      }
                      className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {replaceTarget
                        ? en ? 'Replace item (keep arrows)' : 'Substituir item (manter setas)'
                        : en ? 'Insert on canvas' : 'Inserir no canvas'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sf-modal-footer flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 sm:px-5">
          <span className="truncate text-[10px] text-slate-500">
            {en
              ? 'All inserted SVGs are sanitized, recolorable, and saved to My Uploads.'
              : 'Todos os SVGs inseridos são sanitizados, recoloríveis e salvos em Meus Uploads.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="sf-focus shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Close' : 'Fechar'}
          </button>
        </div>
      </div>
    </div>
  );
}
