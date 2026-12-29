import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  FileText,
  GitBranch,
  Loader2,
  Plus,
  X
} from 'lucide-react';
import {
  DRAFT_SAMPLE_EN,
  DRAFT_SAMPLE_PT,
  parseScientificDraft,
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

const REL_META: Record<DraftRelationKind, { pt: string; en: string; color: string; cls: string }> = {
  activate: { pt: 'ativa →', en: 'activates →', color: '#0f766e', cls: 'bg-teal-50 text-teal-800 ring-teal-200' },
  inhibit: { pt: 'inibe ⊣', en: 'inhibits ⊣', color: '#dc2626', cls: 'bg-red-50 text-red-800 ring-red-200' },
  convert: { pt: 'converte →', en: 'converts →', color: '#1d4ed8', cls: 'bg-blue-50 text-blue-800 ring-blue-200' },
  process: { pt: 'etapa →', en: 'step →', color: '#475569', cls: 'bg-slate-100 text-slate-700 ring-slate-200' }
};

function DraftSchematicPreview({ plan, layout }: { plan: ScientificDraftPlan; layout: DraftLayout }) {
  const n = plan.entities.length;
  if (n === 0) return null;
  const cols = layout === 'vertical' ? 1 : layout === 'horizontal' ? n : Math.min(n, Math.max(2, Math.ceil(n / 2)));
  const rows = Math.ceil(n / cols);
  const cw = 124;
  const ch = 68;
  const w = cols * cw + 24;
  const h = rows * ch + 30;

  const pos = new Map<string, { cx: number; cy: number; row: number; col: number }>();
  plan.entities.forEach((ent, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const colEff = layout === 'snake' && r % 2 === 1 ? cols - 1 - c : c;
    pos.set(ent.id, { cx: 12 + colEff * cw + cw / 2, cy: 18 + r * ch + ch / 2, row: r, col: colEff });
  });

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="Pré-visualização esquemática do rascunho"
      className="sf-paper-preview block max-h-40 w-full rounded-lg border border-slate-200 bg-white p-1"
    >
      <defs>
        {(['activate', 'inhibit', 'convert', 'process'] as DraftRelationKind[]).map((k) => (
          <marker
            key={k}
            id={`dp-${k}`}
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

      {plan.relations.map((rel, idx) => {
        const a = pos.get(rel.fromId);
        const b = pos.get(rel.toId);
        if (!a || !b) return null;
        const sameRow = a.row === b.row;
        const nonAdj = sameRow && Math.abs(a.col - b.col) > 1;
        const stroke = REL_META[rel.kind].color;
        if (nonAdj) {
          const midX = (a.cx + b.cx) / 2;
          const topY = Math.min(a.cy, b.cy) - 34;
          return (
            <path
              key={idx}
              d={`M ${a.cx} ${a.cy - 15} Q ${midX} ${Math.max(4, topY)} ${b.cx} ${b.cy - 15}`}
              fill="none"
              stroke={stroke}
              strokeWidth="1.5"
              markerEnd={`url(#dp-${rel.kind})`}
            />
          );
        }
        const x1 = sameRow ? (b.col >= a.col ? a.cx + 49 : a.cx - 49) : a.cx;
        const y1 = sameRow ? a.cy : b.row > a.row ? a.cy + 16 : a.cy - 16;
        const x2 = sameRow ? (b.col >= a.col ? b.cx - 49 : b.cx + 49) : b.cx;
        const y2 = sameRow ? b.cy : b.row > a.row ? b.cy - 16 : b.cy + 16;
        return (
          <line
            key={idx}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeWidth="1.5"
            markerEnd={`url(#dp-${rel.kind})`}
          />
        );
      })}

      {plan.entities.map((ent, idx) => {
        const p = pos.get(ent.id)!;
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
        return (
          <g key={ent.id}>
            <rect x={p.cx - 48} y={p.cy - 15} width={96} height={30} rx={7} fill={fill} stroke={stroke} strokeWidth="1.3" />
            <text x={p.cx} y={p.cy + 3} fontSize="7.6" fontWeight="600" fill="#0f172a" textAnchor="middle">
              {displayLbl.length > 19 ? `${displayLbl.slice(0, 18)}…` : displayLbl}
            </text>
          </g>
        );
      })}
    </svg>
  );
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
  const [building, setBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  if (!open) return null;

  const pickBestScientificIcon = (items: CatalogItem[], query: string, preferIllustrated: boolean): CatalogItem | null => {
    if (items.length === 0) return null;
    const tokens = query
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ''))
      .filter((t) => t.length >= 2);
    const wordRe = (tok: string) => new RegExp(`\\b${tok}\\b`, 'i');

    let best: CatalogItem = items[0]!;
    let bestScore = -1e9;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      const title = `${it.titleEn ?? ''} ${it.titlePt ?? ''}`;
      const tags = (it.tags ?? []).join(' ');
      const isPhylo = it.source.toLowerCase().includes('phylopic');
      let score = items.length - i;
      if (preferIllustrated && isPhylo) score -= 40;
      for (const tok of tokens) {
        if (wordRe(tok).test(title)) score += 18;
        else if (wordRe(tok).test(tags)) score += 8;
        else if (title.toLowerCase().includes(tok)) score -= 6;
      }
      if (score > bestScore) {
        bestScore = score;
        best = it;
      }
    }
    return best;
  };

  const resolveBestIcon = async (query: string, categoryHint: string): Promise<CatalogItem | null> => {
    const preferIllustrated = categoryHint !== 'organism';
    try {
      const res = await fetch(apiUrl(`/api/catalog/search?q=${encodeURIComponent(query)}&limit=10`));
      if (res.ok) {
        const data = (await res.json()) as { items?: CatalogItem[] };
        const picked = pickBestScientificIcon(data.items ?? [], query, preferIllustrated);
        if (picked) return picked;
      }
    } catch {
      // Fallback below
    }
    try {
      const sRes = await searchStaticCatalog({ q: query, limit: 10 });
      return pickBestScientificIcon(sRes.items, query, preferIllustrated);
    } catch {
      return null;
    }
  };

  const handleGenerate = async () => {
    if (plan.entities.length === 0 || building) return;
    setBuilding(true);
    setErrorMsg(null);
    try {
      const iconMap = new Map<string, CatalogItem | null>();
      await Promise.all(
        plan.entities.map(async (ent) => {
          const hit = await resolveBestIcon(ent.searchQuery, ent.categoryHint);
          iconMap.set(ent.id, hit);
        })
      );
      await insertDraftFromText(plan, iconMap, { layout, placement });
      setStatus(
        en
          ? `Editable draft created (${plan.entities.length} elements, ${plan.relations.length} arrows).`
          : `Rascunho editável criado (${plan.entities.length} elementos, ${plan.relations.length} setas).`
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
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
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
                  ? '100% local · No LLM download (0 MB) · Matches real catalog icons & magnetic arrows.'
                  : '100% local · Sem LLM (0 MB) · Ícones reais do catálogo e setas magnéticas.'}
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

        <div className="sf-scroll flex-1 space-y-3.5 overflow-y-auto p-4 sm:p-5">
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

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
          </div>

          <div>
            <label htmlFor="draft-source-text" className="sr-only">
              {en ? 'Scientific paragraph' : 'Parágrafo científico'}
            </label>
            <textarea
              id="draft-source-text"
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                en
                  ? 'Paste a Methods or Abstract paragraph in English or Portuguese…'
                  : 'Cole um parágrafo de Métodos ou Resumo em português ou inglês…'
              }
              className="sf-focus w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white"
            />
          </div>

          {/* Layout & Placement controls */}
          <div className="grid gap-2.5 sm:grid-cols-2">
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
                {en ? 'Placement on canvas' : 'Posição na prancheta'}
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

          <div className="space-y-2">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {en
                ? `Schematic preview (${plan.entities.length} elements · ${plan.relations.length} links)`
                : `Pré-visualização (${plan.entities.length} elementos · ${plan.relations.length} conexões)`}
            </div>
            {plan.entities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-xs text-slate-500">
                {en
                  ? 'No scientific entities recognized yet. Try mentioning terms like HPLC, cell, DNA, ELISA, receptor, inhibitor, or PCR.'
                  : 'Nenhum elemento científico detectado ainda. Cite termos como HPLC, célula, DNA, ELISA, receptor, inibidor ou PCR.'}
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <DraftSchematicPreview plan={plan} layout={layout} />
                {plan.relations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {plan.relations.map((rel, idx) => {
                      const from = plan.entities.find((e) => e.id === rel.fromId);
                      const to = plan.entities.find((e) => e.id === rel.toId);
                      const meta = REL_META[rel.kind];
                      return (
                        <span
                          key={`${rel.fromId}-${rel.toId}-${idx}`}
                          className="inline-flex items-center gap-1 text-[10px] text-slate-600"
                        >
                          <span className="font-medium text-slate-800">{from?.label}</span>
                          <span className={`rounded px-1.5 py-0.5 font-semibold ring-1 ${meta.cls}`}>
                            {en ? meta.en : meta.pt}
                          </span>
                          <span className="font-medium text-slate-800">{to?.label}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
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
            disabled={plan.entities.length === 0 || building}
            onClick={() => void handleGenerate()}
            className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
          >
            {building ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {building
              ? en ? 'Fetching icons…' : 'Buscando ícones…'
              : en ? 'Insert editable draft' : 'Inserir rascunho editável'}
          </button>
        </div>
      </div>
    </div>
  );
}
