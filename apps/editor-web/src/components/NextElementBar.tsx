import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Plus, Sparkles, X } from 'lucide-react';
import { getContextualNextSuggestions, rankCatalogCandidates, type CatalogItem } from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { searchStaticCatalog } from '../lib/static-catalog.js';
import { useEditorStore } from '../store/editor-store.js';

interface NextSuggestionResolved {
  query: string;
  label: string;
  reason: string;
  item: CatalogItem | null;
}

/**
 * Discreet, zero-model contextual "Next likely element" ribbon.
 * Uses pure co-occurrence rules + existing catalog search (0 MB extra download).
 */
export function NextElementBar({ compactMobile = false }: { compactMobile?: boolean }) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const doc = useEditorStore((s) => s.doc);
  const selectedCount = useEditorStore((s) => s.selectedNodeIds.length);
  const addIconToCanvas = useEditorStore((s) => s.addIconToCanvas);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [dismissedKey, setDismissedKey] = useState<string>('');
  const [resolved, setResolved] = useState<NextSuggestionResolved[]>([]);
  const [inserting, setInserting] = useState<string | null>(null);
  const cacheRef = useRef<Map<string, CatalogItem | null>>(new Map());
  const prevNodeCountRef = useRef<number>(doc.nodeOrder.length);

  // Re-show contextual suggestions whenever the user inserts a new element into the figure
  useEffect(() => {
    if (doc.nodeOrder.length > prevNodeCountRef.current && dismissedKey) {
      setDismissedKey('');
    }
    prevNodeCountRef.current = doc.nodeOrder.length;
  }, [doc.nodeOrder.length, dismissedKey]);

  // Content-sensitive signature so editing a text or renaming a layer refreshes suggestions immediately
  const contentSig = useMemo(() => {
    const parts: string[] = [doc.document.title];
    for (const id of doc.nodeOrder) {
      const nd = doc.nodes[id];
      if (!nd || !nd.visible) continue;
      if (nd.name) parts.push(nd.name);
      if (nd.type === 'text') parts.push(nd.text);
    }
    return parts.join('|');
  }, [doc]);

  const chips = useMemo(
    () => getContextualNextSuggestions(doc, compactMobile ? 3 : 4),
    [contentSig, compactMobile]
  );

  const sigKey = chips.map((c) => c.query).join(',');

  useEffect(() => {
    if (chips.length === 0 || doc.nodeOrder.length === 0) {
      setResolved([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const out: NextSuggestionResolved[] = [];
      for (const c of chips) {
        let item = cacheRef.current.get(c.query);
        if (item === undefined) {
          item = null;
          try {
            const res = await fetch(apiUrl(`/api/catalog/search?q=${encodeURIComponent(c.query)}&limit=8`));
            if (res.ok) {
              const data = (await res.json()) as { items?: CatalogItem[] };
              item = rankCatalogCandidates(data.items ?? [], c.query, { preferIllustrated: true });
            }
          } catch {
            // Static fallback below
          }
          if (!item) {
            try {
              const sRes = await searchStaticCatalog({ q: c.query, limit: 8 });
              item = rankCatalogCandidates(sRes.items, c.query, { preferIllustrated: true });
            } catch {
              item = null;
            }
          }
          cacheRef.current.set(c.query, item);
        }
        if (cancelled) return;
        out.push({
          query: c.query,
          label: en ? c.labelEn : c.labelPt,
          reason: en ? c.reasonEn : c.reasonPt,
          item
        });
      }
      if (!cancelled) setResolved(out);
    })();
    return () => {
      cancelled = true;
    };
  }, [sigKey, en, doc.nodeOrder.length]);

  // Keep mobile canvas clean during active selection or empty starter board
  if (doc.nodeOrder.length === 0 || resolved.length === 0 || dismissedKey === sigKey) return null;
  if (compactMobile && selectedCount > 0) return null;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={en ? 'Suggested next elements' : 'Próximos elementos sugeridos'}
      className={`pointer-events-auto sf-scroll absolute left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-full border border-slate-200/90 bg-white/95 px-2.5 py-1 text-[11px] shadow-[0_6px_18px_rgba(15,23,42,0.10)] backdrop-blur-xs ${
        compactMobile ? 'bottom-[54px]' : 'bottom-[52px]'
      }`}
    >
      <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-teal-800">
        <Sparkles className="h-3 w-3 text-teal-600" aria-hidden="true" />
        <span className="hidden sm:inline">{en ? 'Next:' : 'Sugestão:'}</span>
      </span>

      {resolved.map((r) => (
        <button
          key={r.query}
          type="button"
          disabled={!r.item || inserting === r.query}
          title={`${r.reason} — ${en ? '1-click insert' : 'inserir em 1 clique'}`}
          onClick={async () => {
            if (!r.item) return;
            setInserting(r.query);
            try {
              await addIconToCanvas(r.item);
              setStatus(
                en
                  ? `Suggested icon “${r.label}” inserted.`
                  : `Ícone sugerido “${r.label}” inserido.`
              );
            } finally {
              setInserting(null);
            }
          }}
          className="sf-focus flex shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-800 transition-colors hover:border-teal-500 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-50"
        >
          {inserting === r.query ? (
            <Loader2 className="h-3 w-3 animate-spin text-teal-600" aria-hidden="true" />
          ) : r.item ? (
            <img
              src={apiUrl(r.item.thumbnailUrl)}
              alt=""
              width={14}
              height={14}
              className="h-3.5 w-3.5 shrink-0 object-contain"
            />
          ) : (
            <Plus className="h-2.5 w-2.5 text-teal-600" aria-hidden="true" />
          )}
          <span className="whitespace-nowrap">{r.label}</span>
        </button>
      ))}

      <button
        type="button"
        onClick={() => setDismissedKey(sigKey)}
        aria-label={en ? 'Hide suggestions' : 'Ocultar sugestões'}
        className="sf-focus flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}
