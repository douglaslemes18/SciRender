import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Globe,
  HardDrive,
  Laptop,
  Loader2,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  WifiOff,
  X
} from 'lucide-react';
import type { TextNode } from '@scifig/editor-core';
import {
  deleteCustomFont,
  FONT_PAIRINGS,
  getFavoriteFontIds,
  getPrimaryFontName,
  getRecentFontFamilies,
  getSavedFontProvider,
  importCustomFontFile,
  isLocalFontAccessSupported,
  isLocalFontCached,
  isLocalOnlyFontFamily,
  listCustomFonts,
  loadCatalogFont,
  loadFontCatalog,
  loadSystemFonts,
  recordRecentFontFamily,
  SCIENTIFIC_FONT_PRESETS,
  setSavedFontProvider,
  toggleFavoriteFontId,
  type CustomFontRecord,
  type FontCatalogEntry,
  type FontCategory,
  type FontProvider,
  type SystemFontRecord
} from '../lib/fonts.js';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface FontPickerModalProps {
  open: boolean;
  targetNodeId?: string | null;
  onClose: () => void;
}

type SourceFilter = 'all' | 'system' | 'google' | 'fontsource' | 'imported';

interface UnifiedFontItem {
  id: string;
  label: string;
  family: string;
  category: FontCategory;
  source: 'preset-system' | 'catalog' | 'imported' | 'local-pc';
  weights: number[];
  italic: boolean;
  ptBr: boolean;
  sci?: boolean;
  tags: string[];
  catalogEntry?: FontCatalogEntry;
  customId?: string;
}

const DEFAULT_SAMPLE = 'H₂O → Ca²⁺ · µm · α β ±  Ágil 0123';

function FontRow({
  item,
  isActive,
  isFav,
  sampleText,
  provider,
  isOnline,
  onSelect,
  onToggleFav,
  onDeleteCustom
}: {
  item: UnifiedFontItem;
  isActive: boolean;
  isFav: boolean;
  sampleText: string;
  provider: FontProvider;
  isOnline: boolean;
  onSelect: (it: UnifiedFontItem) => void;
  onToggleFav: (id: string) => void;
  onDeleteCustom?: (id: string) => void;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [loaded, setLoaded] = useState(() => isLocalFontCached(item.family));

  useEffect(() => {
    if (!item.catalogEntry || loaded || !isOnline) return;
    const el = rowRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let active = true;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void loadCatalogFont(item.catalogEntry!, {
          provider,
          weight: item.weights.includes(400) ? 400 : item.weights[0] ?? 400,
          previewText: sampleText.slice(0, 48)
        }).then((res) => {
          if (active && res.ok) setLoaded(true);
        });
      },
      { rootMargin: '120px' }
    );
    io.observe(el);
    return () => {
      active = false;
      io.disconnect();
    };
  }, [item.catalogEntry, loaded, provider, sampleText, isOnline, item.weights]);

  const offlineReady =
    item.source === 'preset-system' ||
    item.source === 'imported' ||
    item.source === 'local-pc' ||
    loaded ||
    isLocalFontCached(item.family);

  return (
    <div
      ref={rowRef}
      className={`group flex items-center gap-2 rounded-xl border px-3 py-2 transition-colors ${
        isActive
          ? 'border-teal-500 bg-teal-50/75 ring-1 ring-teal-200'
          : 'border-slate-200/85 bg-white hover:border-teal-400 hover:bg-slate-50/70'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="sf-focus min-w-0 flex-1 text-left"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="truncate text-[11px] font-semibold text-slate-900">{item.label}</span>
          {item.sci && (
            <span className="rounded bg-teal-100/80 px-1 py-0.5 text-[8.5px] font-semibold text-teal-800">
              Científica
            </span>
          )}
          {item.ptBr && (
            <span className="rounded bg-slate-100 px-1 py-0.5 text-[8.5px] font-medium text-slate-600">
              PT-BR
            </span>
          )}
          <span className="text-[9px] uppercase text-slate-400">{item.category}</span>
          {!isOnline && !offlineReady && (
            <span className="rounded bg-amber-100 px-1 py-0.5 text-[8.5px] font-medium text-amber-800">
              Online
            </span>
          )}
          {isActive && <Check className="h-3 w-3 shrink-0 text-teal-700" aria-hidden="true" />}
        </div>
        <div
          className="mt-0.5 truncate text-[15px] leading-snug text-slate-800"
          style={{ fontFamily: item.family }}
        >
          {sampleText || DEFAULT_SAMPLE}
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1">
        {item.customId && onDeleteCustom && (
          <button
            type="button"
            onClick={() => onDeleteCustom(item.customId!)}
            aria-label={`Remover ${item.label}`}
            className="sf-focus flex h-7 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onToggleFav(item.id)}
          aria-label={isFav ? `Desfavoritar ${item.label}` : `Favoritar ${item.label}`}
          className={`sf-focus flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
            isFav ? 'text-amber-500 hover:bg-amber-50' : 'text-slate-300 hover:bg-slate-100 hover:text-amber-500'
          }`}
        >
          <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-amber-400' : ''}`} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function FontPickerModal({ open, targetNodeId, onClose }: FontPickerModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const doc = useEditorStore((s) => s.doc);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const updateNode = useEditorStore((s) => s.updateNode);
  const applyFontToAllTexts = useEditorStore((s) => s.applyFontToAllTexts);
  const applyFontPairing = useEditorStore((s) => s.applyFontPairing);
  const bumpBitmapVersion = useEditorStore((s) => s.bumpBitmapVersion);
  const setStatus = useEditorStore((s) => s.setStatus);

  const activeNodeId =
    targetNodeId && doc.nodes[targetNodeId]?.type === 'text'
      ? targetNodeId
      : selectedNodeIds.find((id) => doc.nodes[id]?.type === 'text') ?? null;
  const activeText = activeNodeId ? (doc.nodes[activeNodeId] as TextNode) : null;

  const [catalog, setCatalog] = useState<FontCatalogEntry[]>([]);
  const [loadingCat, setLoadingCat] = useState(false);
  const [customFonts, setCustomFonts] = useState<CustomFontRecord[]>([]);
  const [systemFonts, setSystemFonts] = useState<SystemFontRecord[]>([]);
  const [sysLoading, setSysLoading] = useState(false);
  const [sysMsg, setSysMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | FontCategory>('all');
  const [srcFilter, setSrcFilter] = useState<SourceFilter>('all');
  const [sample, setSample] = useState(DEFAULT_SAMPLE);
  const [provider, setProvider] = useState<FontProvider>(() => getSavedFontProvider());
  const [favIds, setFavIds] = useState<string[]>(() => getFavoriteFontIds());
  const [recents, setRecents] = useState<string[]>(() => getRecentFontFamilies());
  const [showPairings, setShowPairings] = useState(false);
  const [loadingFamily, setLoadingFamily] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onNet = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    return () => {
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    void listCustomFonts().then(setCustomFonts);
    if (catalog.length === 0) {
      setLoadingCat(true);
      void loadFontCatalog()
        .then(setCatalog)
        .catch(() => setNotice(en ? 'Offline mode: showing local/cached fonts.' : 'Modo offline: exibindo fontes locais/em cache.'))
        .finally(() => setLoadingCat(false));
    }
  }, [open, catalog.length, en]);

  const allItems = useMemo<UnifiedFontItem[]>(() => {
    const sysPresets: UnifiedFontItem[] = SCIENTIFIC_FONT_PRESETS.filter((p) => !p.googleFamily).map((p) => ({
      id: `sys:${p.label}`,
      label: p.label,
      family: p.family,
      category: p.group,
      source: 'preset-system',
      weights: [400, 700],
      italic: true,
      ptBr: true,
      sci: true,
      tags: ['sistema', 'offline', 'científica', p.group === 'serif' ? 'serifada' : p.group]
    }));

    const importedItems: UnifiedFontItem[] = customFonts.map((f) => ({
      id: `imp:${f.id}`,
      customId: f.id,
      label: f.name,
      family: f.family,
      category: 'sans',
      source: 'imported',
      weights: [400, 700],
      italic: false,
      ptBr: true,
      tags: ['importada', 'local', 'offline']
    }));

    const localPcItems: UnifiedFontItem[] = systemFonts.map((f) => ({
      id: `pc:${f.label}`,
      label: f.label,
      family: f.family,
      category: f.category,
      source: 'local-pc',
      weights: f.weights,
      italic: f.italic,
      ptBr: true,
      tags: ['sistema', 'pc', 'local', 'offline', f.category]
    }));

    const catItems: UnifiedFontItem[] = catalog.map((c) => ({
      id: `cat:${c.id}`,
      label: c.label,
      family: c.family,
      category: c.category,
      source: 'catalog',
      weights: c.weights,
      italic: c.italic,
      ptBr: c.ptBr,
      sci: c.sci,
      tags: [
        ...(c.tags ?? []),
        c.category,
        c.category === 'serif' ? 'serifada' : '',
        c.category === 'handwriting' ? 'manuscrita' : ''
      ].filter(Boolean),
      catalogEntry: c
    }));

    return [...importedItems, ...sysPresets, ...localPcItems, ...catItems];
  }, [catalog, customFonts, systemFonts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return allItems.filter((it) => {
      if (catFilter !== 'all' && it.category !== catFilter) return false;
      if (srcFilter === 'imported' && it.source !== 'imported') return false;
      if (srcFilter === 'system' && it.source !== 'preset-system' && it.source !== 'local-pc') return false;
      if ((srcFilter === 'google' || srcFilter === 'fontsource') && it.source !== 'catalog') return false;
      if (!q) return true;
      const hay = `${it.label} ${it.category} ${it.tags.join(' ')}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return hay.includes(q);
    });
  }, [allItems, search, catFilter, srcFilter]);

  const favItems = useMemo(() => allItems.filter((i) => favIds.includes(i.id)), [allItems, favIds]);
  const recentItems = useMemo(
    () =>
      recents
        .map((fam) => allItems.find((i) => i.family === fam))
        .filter((x): x is UnifiedFontItem => Boolean(x)),
    [allItems, recents]
  );

  const activeFontItem = useMemo(() => {
    if (!activeText) return null;
    const primary = getPrimaryFontName(activeText.fontFamily).toLowerCase();
    return (
      allItems.find((i) => i.family === activeText.fontFamily) ??
      allItems.find((i) => i.label.toLowerCase() === primary) ??
      null
    );
  }, [allItems, activeText]);

  if (!open) return null;

  const currentLocalOnly = activeText
    ? isLocalOnlyFontFamily(activeText.fontFamily, customFonts, systemFonts)
    : false;

  const handleSelectItem = async (item: UnifiedFontItem) => {
    setNotice(null);
    if (item.catalogEntry) {
      setLoadingFamily(item.id);
      const res = await loadCatalogFont(item.catalogEntry, {
        provider,
        weight: activeText ? (activeText.fontWeight === 'bold' ? 700 : activeText.fontWeight === 'normal' ? 400 : Number(activeText.fontWeight)) : 400,
        italic: activeText?.fontStyle === 'italic'
      });
      setLoadingFamily(null);
      if (!res.ok) {
        setNotice(
          en
            ? `Could not download “${item.label}” (offline or blocked). System fallback active.`
            : `Não foi possível baixar “${item.label}” (offline ou bloqueado). Usando fallback do sistema.`
        );
      } else if (res.usedProvider !== provider && res.usedProvider !== 'offline-fallback') {
        setNotice(
          en
            ? `Loaded “${item.label}” via ${res.usedProvider} fallback.`
            : `“${item.label}” carregada via fallback automático (${res.usedProvider}).`
        );
      }
    }

    setRecents(recordRecentFontFamily(item.family));

    if (activeText) {
      updateNode(
        activeText.id,
        (n) => {
          if (n.type !== 'text') return;
          n.fontFamily = item.family;
          // Ensure selected weight exists in the chosen font
          const curW = n.fontWeight === 'bold' ? 700 : n.fontWeight === 'normal' ? 400 : Number(n.fontWeight);
          if (!item.weights.includes(curW)) {
            const fallbackW = item.weights.includes(400) ? 400 : item.weights[0] ?? 400;
            n.fontWeight = String(fallbackW) as TextNode['fontWeight'];
          }
          if (!item.italic && n.fontStyle === 'italic') n.fontStyle = 'normal';
        },
        `Aplicar fonte ${item.label}`
      );
      setTimeout(() => bumpBitmapVersion(), 180);
      setStatus(en ? `Font “${item.label}” applied.` : `Fonte “${item.label}” aplicada.`);
    }
  };

  const handleLoadSystemFonts = async () => {
    if (!isLocalFontAccessSupported()) {
      setSysMsg(
        en
          ? 'Local Font Access API is only supported in Chromium browsers (Chrome, Edge, Brave). Upload .ttf/.otf/.woff2 instead.'
          : 'A leitura automática de fontes do PC está disponível apenas no Chrome/Edge/Brave (Chromium). Em Firefox/Safari, use o botão Importar (.ttf/.otf/.woff2).'
      );
      return;
    }
    setSysLoading(true);
    setSysMsg(null);
    try {
      const list = await loadSystemFonts();
      setSystemFonts(list);
      setSysMsg(
        en
          ? `${list.length} system font(s) loaded locally.`
          : `${list.length} fonte(s) deste computador carregada(s).`
      );
    } catch (err) {
      setSysMsg(
        en
          ? `Permission declined or unavailable (${err instanceof Error ? err.message : String(err)}).`
          : `Permissão recusada ou indisponível (${err instanceof Error ? err.message : String(err)}).`
      );
    } finally {
      setSysLoading(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rec = await importCustomFontFile(file);
      setCustomFonts((prev) => [...prev.filter((f) => f.id !== rec.id), rec].sort((a, b) => a.name.localeCompare(b.name)));
      setRecents(recordRecentFontFamily(rec.family));
      if (activeText) {
        updateNode(activeText.id, (n) => { if (n.type === 'text') n.fontFamily = rec.family; }, 'Aplicar fonte importada');
        bumpBitmapVersion();
      }
      setNotice(en ? `Imported “${rec.name}” locally (IndexedDB).` : `Fonte “${rec.name}” importada localmente (IndexedDB).`);
    } catch (err) {
      setNotice(String(err));
    }
  };

  const switchProvider = (p: FontProvider) => {
    setProvider(p);
    setSavedFontProvider(p);
  };

  const availableWeights = activeFontItem?.weights ?? [400, 700];
  const currentWeightNum = activeText
    ? activeText.fontWeight === 'bold'
      ? 700
      : activeText.fontWeight === 'normal'
      ? 400
      : Number(activeText.fontWeight)
    : 400;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 backdrop-blur-[2px] sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="font-picker-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 id="font-picker-title" className="truncate text-sm font-semibold text-slate-900">
              {en ? 'Typography Explorer (200+ fonts)' : 'Explorador de Tipografia (200+ fontes)'}
            </h2>
            <p className="truncate text-[11px] text-slate-500">
              {en
                ? 'On-demand previews · Zero tracking option (Fontsource) · Offline system & imported fonts.'
                : 'Preview sob demanda · Opção sem rastreamento (Fontsource) · Fontes offline.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] sm:flex">
              <button
                type="button"
                onClick={() => switchProvider('google')}
                className={`sf-focus inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                  provider === 'google' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-500'
                }`}
              >
                <Globe className="h-3 w-3" aria-hidden="true" />
                Google
              </button>
              <button
                type="button"
                onClick={() => switchProvider('fontsource')}
                title={en ? 'Privacy-friendly open source CDN (no Google tracking)' : 'CDN open source sem rastreamento do Google'}
                className={`sf-focus inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-semibold ${
                  provider === 'fontsource' ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-500'
                }`}
              >
                <HardDrive className="h-3 w-3" aria-hidden="true" />
                Fontsource
              </button>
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
        </div>

        {/* Search, Sample & Filters */}
        <div className="shrink-0 space-y-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 sm:px-5">
          {!isOnline && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {en
                  ? 'You are offline — System, Imported, and previously cached fonts work normally.'
                  : 'Você está offline — fontes do Sistema, Importadas e já em cache funcionam normalmente.'}
              </span>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="text"
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={en ? 'Search name, scientific, serif, mono…' : 'Buscar nome, científica, serifada, mono…'}
                className="sf-focus w-full rounded-lg border border-slate-200 bg-white py-2 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpar busca"
                  className="sf-focus absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label={en ? 'Sample preview text' : 'Texto de amostra'}
                value={sample}
                onChange={(e) => setSample(e.target.value)}
                className="sf-focus min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-teal-600"
              />
              <button
                type="button"
                onClick={() => setSample(DEFAULT_SAMPLE)}
                title={en ? 'Reset scientific symbol sample' : 'Testar símbolos científicos'}
                className="sf-focus shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-2 text-[10px] font-semibold text-teal-800 hover:bg-teal-50"
              >
                H₂O/µm
              </button>
            </div>
          </div>

          {/* Category + Provider pills */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="sf-scroll flex flex-nowrap gap-1 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'all', label: en ? 'All' : 'Todas' },
                  { id: 'sans', label: 'Sans' },
                  { id: 'serif', label: 'Serif' },
                  { id: 'mono', label: 'Mono' },
                  { id: 'display', label: 'Display' },
                  { id: 'handwriting', label: en ? 'Script' : 'Manuscrita' }
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter(c.id)}
                  className={`sf-focus shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    catFilter === c.id
                      ? 'border-teal-600 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowPairings((v) => !v)}
                className={`sf-focus inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  showPairings ? 'border-teal-500 bg-teal-50 text-teal-900' : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                }`}
              >
                <Sparkles className="h-3 w-3 text-teal-600" aria-hidden="true" />
                {en ? 'Pairings' : 'Pares'}
              </button>
              <button
                type="button"
                onClick={() => uploadRef.current?.click()}
                className="sf-focus inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-teal-400"
              >
                <Upload className="h-3 w-3 text-teal-700" aria-hidden="true" />
                {en ? 'Import' : 'Importar'}
              </button>
              <button
                type="button"
                onClick={() => void handleLoadSystemFonts()}
                disabled={sysLoading}
                className="sf-focus inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-teal-400 disabled:opacity-50"
              >
                <Laptop className="h-3 w-3 text-teal-700" aria-hidden="true" />
                {sysLoading ? '…' : en ? 'PC fonts' : 'Fontes do PC'}
              </button>
              <input
                ref={uploadRef}
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                onChange={(e) => void handleUpload(e)}
                className="hidden"
              />
            </div>
          </div>

          <div className="sf-scroll flex flex-nowrap gap-1 overflow-x-auto text-[10px]">
            {(
              [
                { id: 'all', label: en ? 'All sources' : 'Todas fontes' },
                { id: 'system', label: en ? 'System' : 'Sistema' },
                { id: 'google', label: 'Google Fonts' },
                { id: 'fontsource', label: 'Fontsource' },
                { id: 'imported', label: en ? `Imported (${customFonts.length})` : `Importadas (${customFonts.length})` }
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSrcFilter(s.id);
                  if (s.id === 'google' || s.id === 'fontsource') switchProvider(s.id);
                }}
                className={`sf-focus shrink-0 rounded-md px-2 py-0.5 font-medium ${
                  srcFilter === s.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {sysMsg && (
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] text-slate-700">
              {sysMsg}
            </div>
          )}
          {notice && (
            <div className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[10px] text-teal-900">
              {notice}
            </div>
          )}

          {/* Recommended Journal Font Pairings */}
          {showPairings && (
            <div className="grid gap-1.5 rounded-xl border border-teal-200 bg-white p-2 sm:grid-cols-2">
              {FONT_PAIRINGS.map((pair) => (
                <button
                  key={pair.id}
                  type="button"
                  onClick={() => {
                    const tEntry = catalog.find((c) => c.label === pair.titleLabel);
                    const bEntry = catalog.find((c) => c.label === pair.bodyLabel);
                    if (tEntry) void loadCatalogFont(tEntry, { provider });
                    if (bEntry) void loadCatalogFont(bEntry, { provider });
                    applyFontPairing(pair.titleFamily, pair.bodyFamily);
                    setTimeout(() => bumpBitmapVersion(), 280);
                    setNotice(
                      en
                        ? `Applied pairing: ${pair.titleLabel} + ${pair.bodyLabel} (Ctrl+Z to undo).`
                        : `Par aplicado: ${pair.titleLabel} + ${pair.bodyLabel} (Ctrl+Z desfaz).`
                    );
                  }}
                  className="sf-focus flex flex-col rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-left hover:border-teal-500 hover:bg-teal-50"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-teal-900">
                    <span>{en ? pair.nameEn : pair.namePt}</span>
                    <span className="font-normal text-slate-500">{pair.titleLabel} + {pair.bodyLabel}</span>
                  </div>
                  <div className="text-[9.5px] text-slate-500">{en ? pair.noteEn : pair.notePt}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Scrollable Font List */}
        <div className="sf-scroll min-h-[200px] flex-1 space-y-3 overflow-y-auto p-4 sm:px-5">
          {loadingCat && catalog.length === 0 && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
              {en ? 'Loading font catalog…' : 'Carregando catálogo de fontes…'}
            </div>
          )}

          {!search.trim() && catFilter === 'all' && srcFilter === 'all' && (
            <>
              {favItems.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-500" aria-hidden="true" />
                    {en ? 'Favorites' : 'Favoritas'} ({favItems.length})
                  </div>
                  <div className="space-y-1.5">
                    {favItems.map((it) => (
                      <FontRow
                        key={`fav-${it.id}`}
                        item={it}
                        isActive={activeText?.fontFamily === it.family}
                        isFav
                        sampleText={sample}
                        provider={provider}
                        isOnline={isOnline}
                        onSelect={(x) => void handleSelectItem(x)}
                        onToggleFav={(id) => setFavIds(toggleFavoriteFontId(id))}
                      />
                    ))}
                  </div>
                </section>
              )}

              {recentItems.length > 0 && (
                <section className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Recent' : 'Recentes'} ({recentItems.length})
                  </div>
                  <div className="space-y-1.5">
                    {recentItems.slice(0, 6).map((it) => (
                      <FontRow
                        key={`rec-${it.id}`}
                        item={it}
                        isActive={activeText?.fontFamily === it.family}
                        isFav={favIds.includes(it.id)}
                        sampleText={sample}
                        provider={provider}
                        isOnline={isOnline}
                        onSelect={(x) => void handleSelectItem(x)}
                        onToggleFav={(id) => setFavIds(toggleFavoriteFontId(id))}
                      />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          <section className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              <span>{en ? `Fonts (${filtered.length})` : `Fontes (${filtered.length})`}</span>
              {loadingFamily && (
                <span className="inline-flex items-center gap-1 normal-case text-teal-700">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  {en ? 'Loading font…' : 'Carregando fonte…'}
                </span>
              )}
            </div>
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-8 text-center text-xs text-slate-500">
                {en ? 'No fonts match this filter.' : 'Nenhuma fonte encontrada para este filtro.'}
              </div>
            ) : (
              <div className="space-y-1.5">
                {filtered.map((it) => (
                  <FontRow
                    key={it.id}
                    item={it}
                    isActive={activeText?.fontFamily === it.family}
                    isFav={favIds.includes(it.id)}
                    sampleText={sample}
                    provider={provider}
                    isOnline={isOnline}
                    onSelect={(x) => void handleSelectItem(x)}
                    onToggleFav={(id) => setFavIds(toggleFavoriteFontId(id))}
                    onDeleteCustom={(cid) => {
                      void deleteCustomFont(cid).then(() =>
                        setCustomFonts((prev) => prev.filter((f) => f.id !== cid))
                      );
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer: Real Weights, Italic, Apply-to-All & Portability Notice */}
        <div className="shrink-0 space-y-2 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
          {currentLocalOnly && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                {en
                  ? 'Local/imported font: exported SVG may substitute this font on another computer. Prefer PNG or PDF for identical rendering.'
                  : 'Fonte local/importada: ao abrir um SVG em outro computador ela pode ser substituída. Prefira exportar PNG ou PDF para manter a aparência exata.'}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {activeText ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[10px] font-semibold text-slate-600">
                  {en ? 'Weight:' : 'Peso:'}
                </span>
                {availableWeights.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      updateNode(
                        activeText.id,
                        (n) => { if (n.type === 'text') n.fontWeight = String(w) as TextNode['fontWeight']; },
                        `Peso ${w}`
                      );
                      bumpBitmapVersion();
                    }}
                    className={`sf-focus rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                      currentWeightNum === w
                        ? 'border-teal-600 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                    }`}
                  >
                    {w}
                  </button>
                ))}
                {(activeFontItem?.italic ?? true) && (
                  <button
                    type="button"
                    onClick={() => {
                      updateNode(
                        activeText.id,
                        (n) => { if (n.type === 'text') n.fontStyle = n.fontStyle === 'italic' ? 'normal' : 'italic'; },
                        'Itálico'
                      );
                      bumpBitmapVersion();
                    }}
                    className={`sf-focus ml-1 rounded-md border px-2 py-0.5 text-[10px] italic font-semibold ${
                      activeText.fontStyle === 'italic'
                        ? 'border-teal-600 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                    }`}
                  >
                    I
                  </button>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-slate-500">
                {en ? 'Select a text box or apply a pairing/font to all texts.' : 'Selecione um texto ou aplique a todos os textos da figura.'}
              </span>
            )}

            <div className="flex items-center gap-2">
              {activeText && (
                <button
                  type="button"
                  onClick={() => {
                    applyFontToAllTexts(activeText.fontFamily, activeText.fontWeight, activeText.fontStyle);
                    bumpBitmapVersion();
                    setNotice(
                      en
                        ? `Applied “${getPrimaryFontName(activeText.fontFamily)}” to all texts (Ctrl+Z to undo).`
                        : `“${getPrimaryFontName(activeText.fontFamily)}” aplicada a todos os textos (Ctrl+Z desfaz).`
                    );
                  }}
                  className="sf-focus rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-900 hover:bg-teal-100"
                >
                  {en ? 'Apply to all' : 'Aplicar a todos'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="sf-focus rounded-lg bg-[#0b6e66] px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#085952]"
              >
                {en ? 'Done' : 'Concluir'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
