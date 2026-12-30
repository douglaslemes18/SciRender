import { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  RefreshCw,
  Search,
  Shapes,
  Sparkles,
  Upload,
  Wand2,
  X
} from 'lucide-react';
import {
  countNodeAnchoredConnectors,
  type CatalogItem,
  type IconNode,
  type ShapeNode
} from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { searchStaticCatalog } from '../lib/static-catalog.js';
import { processUploadedImageFile, processUploadedSvgFile } from '../lib/upload-sanitizer.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface ReplaceItemModalProps {
  open: boolean;
  nodeId: string | null;
  onClose: () => void;
  onOpenSvgStudio: (nodeId: string, tab: 'generate' | 'vectorize') => void;
}

function svgToSafeDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Replaces an existing icon node strictly IN PLACE — keeping its exact ID, center,
 * rotation/flips/locks, and EVERY anchored arrow/connector (recomputed to the new bounds).
 * Supports library search, My Uploads, local SVG/PNG upload, and AI SVG generation.
 */
export function ReplaceItemModal({
  open,
  nodeId,
  onClose,
  onOpenSvgStudio
}: ReplaceItemModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const doc = useEditorStore((s) => s.doc);
  const userUploads = useEditorStore((s) => s.userUploads);
  const replaceIconWithCatalogItem = useEditorStore((s) => s.replaceIconWithCatalogItem);
  const replaceIconWithUpload = useEditorStore((s) => s.replaceIconWithUpload);
  const setStatus = useEditorStore((s) => s.setStatus);

  const targetNode = nodeId ? (doc.nodes[nodeId] as IconNode | ShapeNode | undefined) : undefined;
  const arrowCount = nodeId ? countNodeAnchoredConnectors(doc, nodeId) : 0;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CatalogItem[]>([]);
  const [totalResults, setTotalResults] = useState<number | null>(null);
  const [pageLimit, setPageLimit] = useState(36);
  const [showAllUploads, setShowAllUploads] = useState(false);
  const [loading, setLoading] = useState(false);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !targetNode) return;
    setError(null);
    setReplacingId(null);
    setPageLimit(36);
    setShowAllUploads(false);
    const generic = /^(rect|rectangle|ret[aâ]ngulo|circle|c[ií]rculo|ellipse|elipse|shape|forma|roundedrect|box|caixa)$/i;
    const rawName = (targetNode.name ?? '').replace(/[*_~`]+/g, '').trim();
    setQuery(generic.test(rawName) ? '' : rawName);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [open, nodeId]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          apiUrl(`/api/catalog/search?q=${encodeURIComponent(q)}&limit=${pageLimit}`)
        );
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { items?: CatalogItem[]; total?: number };
          if (Array.isArray(data.items) && data.items.length > 0) {
            setResults(data.items);
            setTotalResults(typeof data.total === 'number' ? data.total : null);
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fallback to static catalog
      }
      try {
        const stat = await searchStaticCatalog({ q, limit: pageLimit });
        if (!cancelled) {
          setResults(stat.items);
          setTotalResults(typeof stat.total === 'number' ? stat.total : null);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
          setTotalResults(0);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, pageLimit]);

  if (!open || !nodeId || !targetNode || (targetNode.type !== 'icon' && targetNode.type !== 'shape')) return null;

  const handlePickCatalog = async (item: CatalogItem) => {
    setReplacingId(item.id);
    setError(null);
    try {
      await replaceIconWithCatalogItem(nodeId, item);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setReplacingId(null);
    }
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
      if (isSvg) {
        const processed = await processUploadedSvgFile(file);
        replaceIconWithUpload(nodeId, processed);
      } else {
        const processed = await processUploadedImageFile(file);
        const match = /href="(data:image\/[^"]+)"/i.exec(processed.svg);
        replaceIconWithUpload(nodeId, processed, match?.[1] ? { originalDataUrl: match[1] } : undefined);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : en ? 'Upload failed.' : 'Falha ao enviar arquivo.');
      setStatus(en ? 'Could not replace item.' : 'Não foi possível substituir o item.');
    }
  };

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
        aria-labelledby="replace-item-title"
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="sf-modal-header flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="replace-item-title" className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {en ? `Replace “${targetNode.name}”` : `Substituir “${targetNode.name}”`}
              </h2>
              <p className="text-[11px] text-slate-500">
                {arrowCount > 0
                  ? en
                    ? `${arrowCount} connected arrow(s) will stay anchored right where they are.`
                    : `${arrowCount} seta(s) conectada(s) serão mantidas exatamente onde estão.`
                  : en
                  ? 'Keeps the exact position, rotation, flips, and locks (Ctrl+Z undoes).'
                  : 'Mantém a posição, rotação, espelhamento e travas (Ctrl+Z desfaz).'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="sf-modal-body min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {/* Quick Creation Actions */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSvgStudio(nodeId, 'generate');
              }}
              className="sf-focus flex items-center gap-2 rounded-xl border border-teal-300 bg-teal-50 px-3 py-2.5 text-left hover:bg-teal-100"
            >
              <Wand2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold text-teal-950">
                  {en ? 'Generate new SVG' : 'Gerar SVG novo (IA)'}
                </div>
                <div className="truncate text-[9px] text-teal-800/80">
                  {en ? 'Create & replace in place' : 'Cria e substitui no lugar'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSvgStudio(nodeId, 'vectorize');
              }}
              className="sf-focus flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left hover:border-teal-300 hover:bg-teal-50/40"
            >
              <Shapes className="h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold text-slate-900">
                  {en ? 'Vectorize image' : 'Vetorizar imagem'}
                </div>
                <div className="truncate text-[9px] text-slate-500">
                  {en ? '100% local · 0 MB' : '100% local · 0 MB'}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="sf-focus flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left hover:border-teal-300 hover:bg-teal-50/40"
            >
              <Upload className="h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate text-[11px] font-bold text-slate-900">
                  {en ? 'Upload SVG / PNG' : 'Enviar SVG / PNG'}
                </div>
                <div className="truncate text-[9px] text-slate-500">
                  {en ? 'Replace from disk' : 'Substituir do arquivo'}
                </div>
              </div>
            </button>
            <input
              ref={uploadRef}
              type="file"
              accept="image/svg+xml,image/png,image/jpeg,image/webp,.svg"
              className="hidden"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800">
              {error}
            </div>
          )}

          {/* Library search */}
          <div className="space-y-1.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPageLimit(36);
                }}
                placeholder={
                  en
                    ? 'Search library (e.g., HPLC, pump, syringe, flask, cell)…'
                    : 'Buscar na biblioteca (ex.: bomba, HPLC, seringa, frasco, célula)…'
                }
                className="sf-focus w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-9 text-xs text-slate-900 placeholder:text-slate-400"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setPageLimit(36);
                    inputRef.current?.focus();
                  }}
                  aria-label={en ? 'Clear search' : 'Limpar busca'}
                  className="sf-focus absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1 text-[10px]">
              {[
                { labelPt: 'Todos', labelEn: 'All', q: '' },
                { labelPt: 'Frascos', labelEn: 'Flasks', q: 'flask' },
                { labelPt: 'HPLC / Lab', labelEn: 'HPLC / Lab', q: 'hplc' },
                { labelPt: 'Célula', labelEn: 'Cell', q: 'cell' },
                { labelPt: 'Molécula', labelEn: 'Molecule', q: 'dna' },
                { labelPt: 'Seringa', labelEn: 'Syringe', q: 'syringe' },
                { labelPt: 'Órgãos', labelEn: 'Organs', q: 'liver' }
              ].map((chip) => {
                const active = query.trim().toLowerCase() === chip.q;
                return (
                  <button
                    key={chip.labelEn}
                    type="button"
                    onClick={() => {
                      setQuery(chip.q);
                      setPageLimit(36);
                    }}
                    className={`sf-focus rounded-full border px-2 py-0.5 font-semibold transition-colors ${
                      active
                        ? 'border-teal-600 bg-teal-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900'
                    }`}
                  >
                    {en ? chip.labelEn : chip.labelPt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Catalog results */}
          <section className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <span>
                {en ? 'Scientific library' : 'Biblioteca científica'}
                {results.length > 0 && (
                  <span className="ml-1 font-normal normal-case text-slate-400 tabular-nums">
                    ({results.length}
                    {totalResults && totalResults > results.length ? ` / ${totalResults}` : ''})
                  </span>
                )}
              </span>
              {loading && (
                <span className="inline-flex items-center gap-1 text-teal-700">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {en ? 'Searching…' : 'Buscando…'}
                </span>
              )}
            </div>
            {results.length === 0 && !loading ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
                <span className="text-[11px] font-medium text-slate-500">
                  {en ? 'No icons found.' : 'Nenhum ícone encontrado.'}
                </span>
                <div className="flex items-center gap-1.5">
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setPageLimit(36);
                      }}
                      className="sf-focus rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:text-teal-900"
                    >
                      {en ? 'Browse all' : 'Ver todos'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSvgStudio(nodeId, 'generate');
                    }}
                    className="sf-focus inline-flex items-center gap-1 rounded-lg bg-[#0b6e66] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#085952]"
                  >
                    <Wand2 className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Generate SVG (AI)' : 'Gerar SVG (IA)'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                  {results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={replacingId !== null}
                      onClick={() => void handlePickCatalog(item)}
                      title={en ? item.titleEn : item.titlePt}
                      className="sf-focus group flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-2 text-center hover:border-teal-500 hover:bg-teal-50/50 disabled:opacity-60"
                    >
                      <div className="flex h-12 w-full items-center justify-center">
                        {replacingId === item.id ? (
                          <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
                        ) : (
                          <img
                            src={apiUrl(item.thumbnailUrl)}
                            alt={en ? item.titleEn : item.titlePt}
                            loading="lazy"
                            className="h-11 w-11 object-contain transition-transform group-hover:scale-105"
                          />
                        )}
                      </div>
                      <span className="line-clamp-2 w-full text-[9px] font-medium leading-tight text-slate-700">
                        {en ? item.titleEn : item.titlePt}
                      </span>
                    </button>
                  ))}
                </div>
                {(results.length >= pageLimit || (totalResults !== null && totalResults > results.length)) && pageLimit < 240 && (
                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setPageLimit((p) => Math.min(240, p + 48))}
                      className="sf-focus rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:border-teal-400 hover:bg-teal-50 disabled:opacity-50"
                    >
                      {loading
                        ? en ? 'Loading more…' : 'Carregando mais…'
                        : totalResults && totalResults > results.length
                        ? en
                          ? `Load more (${totalResults - results.length} remaining)`
                          : `Carregar mais (${totalResults - results.length} restantes)`
                        : en ? 'Load more from library' : 'Carregar mais da biblioteca'}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* My Uploads quick picks */}
          {userUploads.length > 0 && (
            <section className="space-y-1.5 border-t border-slate-100 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  <Sparkles className="h-3 w-3 text-teal-600" aria-hidden="true" />
                  <span>{en ? `My uploads & generated SVGs (${userUploads.length})` : `Meus uploads e SVGs gerados (${userUploads.length})`}</span>
                </div>
                {userUploads.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setShowAllUploads((v) => !v)}
                    className="sf-focus text-[10px] font-semibold text-teal-700 hover:underline"
                  >
                    {showAllUploads
                      ? en ? 'Show less' : 'Ver menos'
                      : en ? `Show all (${userUploads.length})` : `Ver todos (${userUploads.length})`}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                {(showAllUploads ? userUploads : userUploads.slice(0, 12)).map((u) => (
                  <button
                    key={u.assetId}
                    type="button"
                    onClick={() => {
                      replaceIconWithUpload(
                        nodeId,
                        {
                          assetId: u.assetId,
                          title: u.title,
                          svg: u.svg,
                          viewBox: u.viewBox,
                          extractedColors: u.extractedColors,
                          hash: u.hash,
                          neutralizedThreats: 0
                        },
                        { originalDataUrl: u.originalDataUrl, skipSaveLibrary: true }
                      );
                      onClose();
                    }}
                    title={u.title}
                    className="sf-focus flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50/60 p-2 text-center hover:border-teal-500 hover:bg-teal-50/50"
                  >
                    <img
                      src={svgToSafeDataUrl(u.svg)}
                      alt={u.title}
                      className="h-11 w-11 object-contain"
                    />
                    <span className="line-clamp-2 w-full text-[9px] font-medium leading-tight text-slate-700">
                      {u.title}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="sf-modal-footer flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 sm:px-5">
          <span className="truncate text-[10px] text-slate-500">
            {en
              ? 'Click any icon to replace instantly (Ctrl+Z undoes in 1 step).'
              : 'Clique em qualquer ícone para substituir na hora (Ctrl+Z desfaz em 1 passo).'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="sf-focus shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
        </div>
      </div>
    </div>
  );
}
