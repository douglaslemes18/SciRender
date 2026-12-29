import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  Check,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Loader2,
  Plus,
  Square,
  X
} from 'lucide-react';
import {
  DRAFT_SAMPLE_EN,
  DRAFT_SAMPLE_PT,
  parseScientificDraft,
  rankCatalogCandidates,
  type CatalogItem,
  type DraftRelationKind,
  type ScientificDraftPlan
} from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { searchStaticCatalog } from '../lib/static-catalog.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface TextToDraftModalProps {
  open: boolean;
  onClose: () => void;
}

type DraftLayout = 'horizontal' | 'snake' | 'vertical';
type DraftPlacement = 'replace' | 'below' | 'side';
type InsertMode = 'both' | 'iconsOnly' | 'schematicOnly';

const REL_META: Record<DraftRelationKind, { pt: string; en: string; color: string; cls: string }> = {
  activate: { pt: 'ativa →', en: 'activates →', color: '#0f766e', cls: 'bg-teal-50 text-teal-800 ring-teal-200' },
  inhibit: { pt: 'inibe ⊣', en: 'inhibits ⊣', color: '#dc2626', cls: 'bg-red-50 text-red-800 ring-red-200' },
  convert: { pt: 'converte →', en: 'converts →', color: '#1d4ed8', cls: 'bg-blue-50 text-blue-800 ring-blue-200' },
  process: { pt: 'etapa →', en: 'step →', color: '#475569', cls: 'bg-slate-100 text-slate-700 ring-slate-200' }
};

function DraftSchematicPreview({
  plan,
  layout,
  showArrows,
  iconByEntId,
  showSvgs
}: {
  plan: ScientificDraftPlan;
  layout: DraftLayout;
  showArrows: boolean;
  iconByEntId?: ReadonlyMap<string, CatalogItem | null>;
  showSvgs?: boolean;
}) {
  const n = plan.entities.length;
  if (n === 0) return null;
  const cols = layout === 'vertical' ? 1 : layout === 'horizontal' ? n : Math.min(n, Math.max(2, Math.ceil(n / 2)));
  const rows = Math.ceil(n / cols);
  const cw = 124;
  const ch = showSvgs ? 78 : 66;
  const w = cols * cw + 24;
  const h = rows * ch + 28;

  const pos = new Map<string, { cx: number; cy: number; row: number; col: number }>();
  plan.entities.forEach((ent, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const colEff = layout === 'snake' && r % 2 === 1 ? cols - 1 - c : c;
    pos.set(ent.id, { cx: 12 + colEff * cw + cw / 2, cy: 18 + r * ch + ch / 2, row: r, col: colEff });
  });

  const boxHalfW = 48;
  const boxHalfH = showSvgs ? 26 : 15;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={showSvgs ? 'Pré-visualização com ícones SVG reais' : 'Pré-visualização esquemática do rascunho'}
      className="sf-paper-preview block max-h-44 w-full rounded-lg border border-slate-200 bg-white p-1"
    >
      <defs>
        {(['activate', 'inhibit', 'convert', 'process'] as DraftRelationKind[]).map((k) => (
          <marker
            key={k}
            id={`dp-${showSvgs ? 'svg-' : 'box-'}${k}`}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5"
            markerHeight="5"
            orient="auto-start-reverse"
          >
            {k === 'inhibit' ? (
              <line x1="8" y1="1" x2="8" y2="9" stroke={REL_META[k].color} strokeWidth="2.4" />
            ) : (
              <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill={REL_META[k].color} />
            )}
          </marker>
        ))}
      </defs>

      {showArrows &&
        plan.relations.map((rel, idx) => {
          const a = pos.get(rel.fromId);
          const b = pos.get(rel.toId);
          if (!a || !b) return null;
          const sameRow = a.row === b.row;
          const nonAdj = sameRow && Math.abs(a.col - b.col) > 1;
          const stroke = REL_META[rel.kind].color;
          const markerId = `url(#dp-${showSvgs ? 'svg-' : 'box-'}${rel.kind})`;
          if (nonAdj) {
            const midX = (a.cx + b.cx) / 2;
            const topY = Math.min(a.cy, b.cy) - boxHalfH - 18;
            return (
              <path
                key={idx}
                d={`M ${a.cx} ${a.cy - boxHalfH} Q ${midX} ${Math.max(4, topY)} ${b.cx} ${b.cy - boxHalfH}`}
                fill="none"
                stroke={stroke}
                strokeWidth="1.5"
                markerEnd={markerId}
              />
            );
          }
          const x1 = sameRow ? (b.col >= a.col ? a.cx + boxHalfW + 1 : a.cx - boxHalfW - 1) : a.cx;
          const y1 = sameRow ? a.cy : b.row > a.row ? a.cy + boxHalfH + 1 : a.cy - boxHalfH - 1;
          const x2 = sameRow ? (b.col >= a.col ? b.cx - boxHalfW - 1 : b.cx + boxHalfW + 1) : b.cx;
          const y2 = sameRow ? b.cy : b.row > a.row ? b.cy - boxHalfH - 1 : b.cy + boxHalfH + 1;
          return (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={stroke}
              strokeWidth="1.5"
              markerEnd={markerId}
            />
          );
        })}

      {plan.entities.map((ent, idx) => {
        const p = pos.get(ent.id)!;
        const hit = iconByEntId?.get(ent.id) ?? null;
        const fill =
          ent.categoryHint === 'instrument' ? '#e0f2fe'
            : ent.categoryHint === 'molecule' ? '#fef3c7'
            : ent.categoryHint === 'cell' ? '#ccfbf1'
            : '#f1f5f9';
        const stroke =
          ent.categoryHint === 'instrument' ? '#0284c7'
            : ent.categoryHint === 'molecule' ? '#d97706'
            : ent.categoryHint === 'cell' ? '#0f766e'
            : '#64748b';
        const shortLbl = ent.label.includes(' / ') && ent.label.length > 13
          ? ent.label.split(' / ')[0]!
          : ent.label;
        const displayLbl = `${idx + 1}. ${shortLbl}`;
        const clippedLbl = displayLbl.length > 19 ? `${displayLbl.slice(0, 18)}…` : displayLbl;

        if (showSvgs && hit) {
          return (
            <g key={ent.id}>
              <rect
                x={p.cx - boxHalfW}
                y={p.cy - boxHalfH}
                width={boxHalfW * 2}
                height={boxHalfH * 2}
                rx={7}
                fill="#f8fafc"
                stroke="#cbd5e1"
                strokeWidth="1"
              />
              <image
                href={apiUrl(hit.thumbnailUrl)}
                x={p.cx - 18}
                y={p.cy - 22}
                width={36}
                height={32}
                preserveAspectRatio="xMidYMid meet"
              />
              <text x={p.cx} y={p.cy + 20} fontSize="7.4" fontWeight="600" fill="#0f172a" textAnchor="middle">
                {clippedLbl}
              </text>
            </g>
          );
        }

        return (
          <g key={ent.id}>
            <rect x={p.cx - boxHalfW} y={p.cy - 15} width={boxHalfW * 2} height={30} rx={7} fill={fill} stroke={stroke} strokeWidth="1.3" />
            <text x={p.cx} y={p.cy + 3} fontSize="7.6" fontWeight="600" fill="#0f172a" textAnchor="middle">
              {clippedLbl}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function orderCandidates(items: CatalogItem[], query: string, preferIllustrated: boolean): CatalogItem[] {
  const remaining = [...items];
  const ordered: CatalogItem[] = [];
  const seen = new Set<string>();
  while (remaining.length > 0 && ordered.length < 4) {
    const best = rankCatalogCandidates(remaining, query, { preferIllustrated });
    if (!best) break;
    const idx = remaining.findIndex((x) => x.id === best.id);
    if (idx >= 0) remaining.splice(idx, 1);
    if (!seen.has(best.id)) {
      seen.add(best.id);
      ordered.push(best);
    }
  }
  return ordered;
}

export function TextToDraftModal({ open, onClose }: TextToDraftModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const hasExistingNodes = useEditorStore((s) => s.doc.nodeOrder.some((id) => s.doc.nodes[id]?.visible));
  const insertDraftFromText = useEditorStore((s) => s.insertDraftFromText);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [text, setText] = useState<string>(en ? DRAFT_SAMPLE_EN : DRAFT_SAMPLE_PT);
  const [layout, setLayout] = useState<DraftLayout>('snake');
  const [placement, setPlacement] = useState<DraftPlacement>(hasExistingNodes ? 'below' : 'replace');
  const [insertMode, setInsertMode] = useState<InsertMode>('both');
  const [building, setBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live catalog SVG candidates & per-entity user selection
  const [candidatesByEnt, setCandidatesByEnt] = useState<Record<string, CatalogItem[]>>({});
  const [selectedIconByEnt, setSelectedIconByEnt] = useState<Record<string, string | null>>({});
  const [includedEntIds, setIncludedEntIds] = useState<Record<string, boolean>>({});
  const [searchingIcons, setSearchingIcons] = useState(false);
  const searchCacheRef = useRef<Map<string, CatalogItem[]>>(new Map());
  const dragPaintRef = useRef<boolean | null>(null);

  // Stop drag-to-toggle batch selection wherever the user releases pointer
  useEffect(() => {
    const stop = () => {
      dragPaintRef.current = null;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setPlacement(hasExistingNodes ? 'below' : 'replace');
    }
  }, [open, hasExistingNodes]);

  const plan = useMemo(
    () => parseScientificDraft(text, en ? 'en' : 'pt-BR'),
    [text, en]
  );

  // Keep every detected entity enabled by default when text changes
  useEffect(() => {
    setIncludedEntIds((prev) => {
      const next: Record<string, boolean> = {};
      for (const ent of plan.entities) {
        next[ent.id] = prev[ent.id] ?? true;
      }
      return next;
    });
  }, [plan.entities]);

  // Automatically fetch real SVG icon candidates so BOTH previews (schematic + real SVGs) are always live!
  useEffect(() => {
    if (!open || plan.entities.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingIcons(true);
      const nextCands: Record<string, CatalogItem[]> = {};
      await Promise.all(
        plan.entities.map(async (ent) => {
          const cacheKey = `${ent.searchQuery}::${ent.categoryHint}`;
          const cached = searchCacheRef.current.get(cacheKey);
          if (cached) {
            nextCands[ent.id] = cached;
            return;
          }
          const preferIllustrated = ent.categoryHint !== 'organism';
          let items: CatalogItem[] = [];
          try {
            const res = await fetch(apiUrl(`/api/catalog/search?q=${encodeURIComponent(ent.searchQuery)}&limit=10`));
            if (res.ok) {
              const data = (await res.json()) as { items?: CatalogItem[] };
              items = orderCandidates(data.items ?? [], ent.searchQuery, preferIllustrated);
            }
          } catch {
            // fallback below
          }
          if (items.length === 0) {
            try {
              const sRes = await searchStaticCatalog({ q: ent.searchQuery, limit: 10 });
              items = orderCandidates(sRes.items, ent.searchQuery, preferIllustrated);
            } catch {
              items = [];
            }
          }
          searchCacheRef.current.set(cacheKey, items);
          nextCands[ent.id] = items;
        })
      );
      if (cancelled) return;
      setCandidatesByEnt(nextCands);
      setSelectedIconByEnt((prev) => {
        const next = { ...prev };
        for (const ent of plan.entities) {
          if (next[ent.id] === undefined) {
            next[ent.id] = nextCands[ent.id]?.[0]?.id ?? null;
          }
        }
        return next;
      });
      setSearchingIcons(false);
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, plan.entities]);

  const effectivePlan = useMemo<ScientificDraftPlan>(() => {
    const keptEntities = plan.entities.filter((e) => includedEntIds[e.id] !== false);
    const keptIds = new Set(keptEntities.map((e) => e.id));
    const keptRelations =
      insertMode === 'iconsOnly'
        ? []
        : plan.relations.filter((r) => keptIds.has(r.fromId) && keptIds.has(r.toId));
    return { entities: keptEntities, relations: keptRelations };
  }, [plan, includedEntIds, insertMode]);

  const chosenIconMap = useMemo(() => {
    const m = new Map<string, CatalogItem | null>();
    for (const ent of plan.entities) {
      const cands = candidatesByEnt[ent.id] ?? [];
      const chosenId = selectedIconByEnt[ent.id];
      if (chosenId === null) {
        m.set(ent.id, null);
      } else {
        m.set(ent.id, cands.find((c) => c.id === chosenId) ?? cands[0] ?? null);
      }
    }
    return m;
  }, [plan.entities, candidatesByEnt, selectedIconByEnt]);

  if (!open) return null;

  const useIcons = insertMode !== 'schematicOnly';
  const includeArrows = insertMode !== 'iconsOnly';

  const handleGenerate = async () => {
    if (effectivePlan.entities.length === 0 || building) return;
    setBuilding(true);
    setErrorMsg(null);
    try {
      await insertDraftFromText(effectivePlan, chosenIconMap, {
        layout,
        placement,
        includeArrows,
        useIcons
      });
      setStatus(
        en
          ? `Inserted ${effectivePlan.entities.length} element(s)${includeArrows && effectivePlan.relations.length > 0 ? ` and ${effectivePlan.relations.length} arrow(s)` : ''}.`
          : `Inserido(s) ${effectivePlan.entities.length} elemento(s)${includeArrows && effectivePlan.relations.length > 0 ? ` e ${effectivePlan.relations.length} seta(s)` : ''}.`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(
        en
          ? `Could not build draft (${msg}). Try again or use a different sample.`
          : `Não foi possível gerar o rascunho (${msg}). Tente novamente ou escolha outro exemplo.`
      );
    } finally {
      setBuilding(false);
    }
  };

  const toggleAllEntities = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const ent of plan.entities) next[ent.id] = checked;
    setIncludedEntIds(next);
  };

  const insertButtonLabel = (() => {
    const count = effectivePlan.entities.length;
    if (count === 0) return en ? 'Select at least 1 item' : 'Selecione ao menos 1 item';
    const arrowCount = includeArrows ? effectivePlan.relations.length : 0;
    const itemWord = useIcons
      ? en ? (count === 1 ? 'icon' : 'icons') : (count === 1 ? 'ícone' : 'ícones')
      : en ? (count === 1 ? 'box' : 'boxes') : (count === 1 ? 'caixa' : 'caixas');
    if (arrowCount > 0) {
      return en
        ? `Insert ${count} ${itemWord} + ${arrowCount} arrows`
        : `Inserir ${count} ${itemWord} + ${arrowCount} setas`;
    }
    return en ? `Insert ${count} ${itemWord}` : `Inserir ${count} ${itemWord}`;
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
        aria-labelledby="text-draft-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="text-draft-title" className="text-sm font-semibold text-slate-900">
                {en ? 'Methods / Abstract → Figure Draft' : 'Texto (Methods / Abstract) → Rascunho de Figura'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {en
                  ? 'Live dual preview (real SVGs + flow) · Pick icons & choose exactly what to insert.'
                  : 'Pré-visualização dupla ao vivo (SVGs reais + esquema) · Escolha os ícones e o que inserir.'}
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

        {/* Body */}
        <div className="sf-scroll flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Samples */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={en ? 'Sample texts' : 'Exemplos de texto'}>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Samples:' : 'Exemplos:'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setText(DRAFT_SAMPLE_PT);
                  setLayout('snake');
                }}
                className="sf-focus rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
              >
                HPLC-UV (PT)
              </button>
              <button
                type="button"
                onClick={() => {
                  setText(DRAFT_SAMPLE_EN);
                  setLayout('horizontal');
                }}
                className="sf-focus rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
              >
                RTK / MAPK (EN)
              </button>
            </div>
            {searchingIcons && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-teal-700">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                {en ? 'Searching SVG icons…' : 'Buscando ícones SVG…'}
              </span>
            )}
          </div>

          <textarea
            id="draft-source-text"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={en ? 'Scientific paragraph' : 'Parágrafo científico'}
            placeholder={
              en
                ? 'Paste a Methods or Abstract paragraph in English or Portuguese…'
                : 'Cole um parágrafo de Métodos ou Resumo em português ou inglês…'
            }
            className="sf-focus w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white"
          />

          {/* Controls: What to insert + Layout + Placement */}
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'What to insert' : 'O que inserir'}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]" role="group" aria-label={en ? 'Insert mode' : 'O que inserir'}>
                {(
                  [
                    { id: 'both', label: en ? 'Both' : 'Ambos', Icon: Plus },
                    { id: 'iconsOnly', label: en ? 'SVGs' : 'Só SVGs', Icon: ImageIcon },
                    { id: 'schematicOnly', label: en ? 'Boxes' : 'Só caixas', Icon: Square }
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={insertMode === id}
                    onClick={() => setInsertMode(id)}
                    className={`sf-focus flex items-center justify-center gap-1 rounded-md py-1 font-semibold ${
                      insertMode === id ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Layout' : 'Disposição'}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]" role="group" aria-label={en ? 'Draft layout' : 'Layout do rascunho'}>
                {(
                  [
                    { id: 'horizontal', label: 'Horizontal', Icon: ArrowRight },
                    { id: 'snake', label: en ? 'Snake' : '2 linhas', Icon: GitBranch },
                    { id: 'vertical', label: 'Vertical', Icon: ArrowDown }
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={layout === id}
                    onClick={() => setLayout(id)}
                    className={`sf-focus flex items-center justify-center gap-1 rounded-md py-1 font-semibold ${
                      layout === id ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Placement' : 'Posição'}
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]" role="group" aria-label={en ? 'Placement on canvas' : 'Posição na prancheta'}>
                {(
                  [
                    { id: 'below', label: en ? 'Below' : 'Abaixo' },
                    { id: 'side', label: en ? 'Side' : 'Ao lado' },
                    { id: 'replace', label: en ? 'Replace' : 'Substituir' }
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={placement === id}
                    onClick={() => setPlacement(id)}
                    className={`sf-focus rounded-md py-1 font-semibold ${
                      placement === id ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Mandatory DUAL PREVIEW: (1) Real SVG icons + (2) Schematic flow */}
          {plan.entities.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
              {en
                ? 'No scientific entities recognized yet. Try mentioning terms like HPLC, cell, DNA, ELISA, receptor, inhibitor, or PCR.'
                : 'Nenhum elemento científico detectado ainda. Cite termos como HPLC, célula, DNA, ELISA, receptor, inibidor ou PCR.'}
            </div>
          ) : (
            <>
              <div className="grid gap-2.5 md:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={useIcons}
                  onClick={() => setInsertMode(insertMode === 'both' ? 'iconsOnly' : 'both')}
                  className={`sf-focus space-y-1 rounded-xl border p-2 text-left transition-all ${
                    useIcons
                      ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-slate-50/70 opacity-75 hover:border-teal-300 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                    <span>{en ? '1. Real SVG icons preview' : '1. Ícones SVG reais'}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-semibold normal-case ${
                        useIcons ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {useIcons ? (en ? '✓ Selected' : '✓ Selecionado') : (en ? 'Click to use' : 'Clique p/ usar')}
                    </span>
                  </div>
                  <DraftSchematicPreview
                    plan={effectivePlan}
                    layout={layout}
                    showArrows={includeArrows}
                    iconByEntId={chosenIconMap}
                    showSvgs
                  />
                </button>

                <button
                  type="button"
                  aria-pressed={!useIcons}
                  onClick={() => setInsertMode('schematicOnly')}
                  className={`sf-focus space-y-1 rounded-xl border p-2 text-left transition-all ${
                    !useIcons
                      ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-slate-50/70 opacity-75 hover:border-teal-300 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                    <span>{en ? '2. Schematic boxes & flow' : '2. Esquema (caixas + fluxo)'}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-semibold normal-case ${
                        !useIcons ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {!useIcons ? (en ? '✓ Selected' : '✓ Selecionado') : (en ? 'Click to use' : 'Clique p/ usar')}
                    </span>
                  </div>
                  <DraftSchematicPreview
                    plan={effectivePlan}
                    layout={layout}
                    showArrows={includeArrows}
                  />
                </button>
              </div>

              {/* Per-element selection (click & drag batch toggle) + SVG icon switcher */}
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5 select-none">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {en
                        ? `Choose elements & SVGs (${effectivePlan.entities.length}/${plan.entities.length})`
                        : `Escolha os elementos e SVGs (${effectivePlan.entities.length}/${plan.entities.length})`}
                    </span>
                    <span className="text-[9px] text-slate-400">
                      {en ? '· Click & drag headers to toggle many' : '· Clique e arraste nos nomes p/ marcar em lote'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => toggleAllEntities(true)}
                      className="sf-focus rounded px-1.5 py-0.5 font-medium text-teal-700 hover:bg-teal-50"
                    >
                      {en ? 'All' : 'Todos'}
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleAllEntities(false)}
                      className="sf-focus rounded px-1.5 py-0.5 font-medium text-slate-500 hover:bg-slate-100"
                    >
                      {en ? 'None' : 'Nenhum'}
                    </button>
                  </div>
                </div>

                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                  {plan.entities.map((ent, idx) => {
                    const included = includedEntIds[ent.id] !== false;
                    const cands = candidatesByEnt[ent.id] ?? [];
                    const activeId = selectedIconByEnt[ent.id];
                    const activeItem = activeId === null ? null : cands.find((c) => c.id === activeId) ?? cands[0] ?? null;

                    return (
                      <div
                        key={ent.id}
                        onPointerEnter={() => {
                          if (dragPaintRef.current === null) return;
                          const targetVal = dragPaintRef.current;
                          setIncludedEntIds((prev) =>
                            prev[ent.id] === targetVal ? prev : { ...prev, [ent.id]: targetVal }
                          );
                        }}
                        className={`flex flex-col gap-1.5 rounded-lg border p-1.5 transition-colors ${
                          included ? 'border-teal-200 bg-teal-50/35' : 'border-slate-200 bg-slate-50 opacity-55'
                        }`}
                      >
                        <div
                          role="checkbox"
                          tabIndex={0}
                          aria-checked={included}
                          aria-label={`${en ? 'Include' : 'Incluir'} ${ent.label}`}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.preventDefault();
                            const nextVal = !included;
                            dragPaintRef.current = nextVal;
                            setIncludedEntIds((prev) => ({ ...prev, [ent.id]: nextVal }));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === ' ' || e.key === 'Enter') {
                              e.preventDefault();
                              setIncludedEntIds((prev) => ({ ...prev, [ent.id]: !included }));
                            }
                          }}
                          className="sf-focus flex cursor-pointer items-center gap-1.5 rounded px-0.5 py-0.5 hover:bg-teal-100/40"
                        >
                          <span
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              included
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {included && <Check className="h-3 w-3" aria-hidden="true" />}
                          </span>
                          <span className="truncate text-[10px] font-semibold text-slate-800">
                            {`${idx + 1}. ${ent.label}`}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                          {cands.slice(0, 3).map((cand) => {
                            const selected = activeItem?.id === cand.id;
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                title={`${cand.titleEn} (${cand.source})`}
                                onClick={() => {
                                  setSelectedIconByEnt((prev) => ({ ...prev, [ent.id]: cand.id }));
                                  setIncludedEntIds((prev) => ({ ...prev, [ent.id]: true }));
                                }}
                                className={`sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded border bg-white p-0.5 ${
                                  selected
                                    ? 'border-teal-600 ring-1 ring-teal-500'
                                    : 'border-slate-200 hover:border-teal-400'
                                }`}
                              >
                                <img
                                  src={apiUrl(cand.thumbnailUrl)}
                                  alt={cand.titleEn}
                                  className="h-full w-full object-contain"
                                />
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            title={en ? 'Use colored box instead of SVG' : 'Usar caixa colorida em vez de SVG'}
                            onClick={() => {
                              setSelectedIconByEnt((prev) => ({ ...prev, [ent.id]: null }));
                              setIncludedEntIds((prev) => ({ ...prev, [ent.id]: true }));
                            }}
                            className={`sf-focus flex h-8 shrink-0 items-center justify-center rounded border px-1.5 text-[9px] font-semibold ${
                              activeId === null
                                ? 'border-teal-600 bg-teal-50 text-teal-800 ring-1 ring-teal-500'
                                : 'border-slate-200 bg-white text-slate-500 hover:border-teal-400'
                            }`}
                          >
                            {en ? 'Box' : 'Caixa'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="sf-focus shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            disabled={effectivePlan.entities.length === 0 || building}
            onClick={() => void handleGenerate()}
            className="sf-focus inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
          >
            {building ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{building ? (en ? 'Inserting…' : 'Inserindo…') : insertButtonLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
