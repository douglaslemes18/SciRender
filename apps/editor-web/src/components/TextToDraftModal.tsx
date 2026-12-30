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
  Sparkles,
  Square,
  X
} from 'lucide-react';
import {
  computeDraftLabelPlacement,
  DRAFT_SAMPLE_EN,
  DRAFT_SAMPLE_PT,
  parseScientificDraft,
  rankCatalogCandidates,
  type CatalogItem,
  type DraftEntity,
  type DraftLabelPreference,
  type DraftRelation,
  type DraftRelationKind,
  type ScientificDraftPlan,
  type SvgStyleId
} from '@scifig/editor-core';
import { callSciRenderAi } from '../lib/ai-client.js';
import { apiUrl } from '../lib/api.js';
import {
  buildDefaultSvgPrompt,
  estimateBatchSeconds,
  getSelectedVariant,
  isUsingByokForSvg,
  runBatchSvgQueue,
  type BatchSvgItem
} from '../lib/batch-svg-queue.js';
import { BatchSvgReviewView } from './BatchSvgReviewView.js';
import { ByokBadge } from './ByokBadge.js';
import { useI18n } from '../lib/i18n.js';
import {
  enhanceDraftSemantically,
  isSemanticDraftLoaded,
  loadSemanticDraftModel,
  SEMANTIC_MODEL_SIZE_LABEL
} from '../lib/semantic-draft-client.js';
import { searchStaticCatalog } from '../lib/static-catalog.js';
import { processUploadedSvgFile, type ProcessedUserUpload } from '../lib/upload-sanitizer.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

const LABEL_PREF_STORAGE_KEY = 'scirender.draftLabelPref';

function loadLabelPref(): DraftLabelPreference {
  try {
    return window.localStorage.getItem(LABEL_PREF_STORAGE_KEY) === 'side' ? 'side' : 'above';
  } catch {
    return 'above';
  }
}

function saveLabelPref(pref: DraftLabelPreference): void {
  try {
    window.localStorage.setItem(LABEL_PREF_STORAGE_KEY, pref);
  } catch {
    // ignore storage errors
  }
}

function slugifyKeyword(raw: string): string {
  return (
    raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'scirender-icon'
  );
}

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
  showVerbLabels = false,
  iconByEntId,
  customSvgByEntId,
  showSvgs,
  labelPreference = 'above'
}: {
  plan: ScientificDraftPlan;
  layout: DraftLayout;
  showArrows: boolean;
  showVerbLabels?: boolean;
  iconByEntId?: ReadonlyMap<string, CatalogItem | null>;
  customSvgByEntId?: ReadonlyMap<string, string>;
  showSvgs?: boolean;
  labelPreference?: DraftLabelPreference;
}) {
  const n = plan.entities.length;
  if (n === 0) return null;
  const cols = layout === 'vertical' ? 1 : layout === 'horizontal' ? n : Math.min(n, Math.max(2, Math.ceil(n / 2)));
  const rows = Math.ceil(n / cols);
  const cw = showVerbLabels ? 136 : layout === 'vertical' && labelPreference === 'side' ? 196 : 132;
  const ch = showSvgs ? 92 : 80;
  const padX = labelPreference === 'side' ? 38 : 16;
  const padTop = 26;
  const w = cols * cw + padX * 2;
  const h = rows * ch + padTop + 22;

  const pos = new Map<string, { cx: number; cy: number; row: number; col: number }>();
  plan.entities.forEach((ent, i) => {
    const r = Math.floor(i / cols);
    const c = i % cols;
    const colEff = layout === 'snake' && r % 2 === 1 ? cols - 1 - c : c;
    pos.set(ent.id, { cx: padX + colEff * cw + cw / 2, cy: padTop + r * ch + ch / 2, row: r, col: colEff });
  });

  const occupiedByEnt = new Map<string, Set<'top' | 'bottom' | 'left' | 'right'>>();
  if (showArrows) {
    for (const rel of plan.relations) {
      const a = pos.get(rel.fromId);
      const b = pos.get(rel.toId);
      if (!a || !b) continue;
      const sameRow = a.row === b.row;
      const nonAdj = sameRow && Math.abs(a.col - b.col) > 1;
      const srcSide: 'top' | 'bottom' | 'left' | 'right' = nonAdj
        ? 'top'
        : sameRow
        ? b.col >= a.col ? 'right' : 'left'
        : b.row > a.row ? 'bottom' : 'top';
      const tgtSide: 'top' | 'bottom' | 'left' | 'right' = nonAdj
        ? 'top'
        : sameRow
        ? b.col >= a.col ? 'left' : 'right'
        : b.row > a.row ? 'top' : 'bottom';
      if (!occupiedByEnt.has(rel.fromId)) occupiedByEnt.set(rel.fromId, new Set());
      if (!occupiedByEnt.has(rel.toId)) occupiedByEnt.set(rel.toId, new Set());
      occupiedByEnt.get(rel.fromId)!.add(srcSide);
      occupiedByEnt.get(rel.toId)!.add(tgtSide);
    }
  }

  const boxHalfW = 46;
  const boxHalfH = showSvgs ? 24 : 15;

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
            const topY = Math.min(a.cy, b.cy) - boxHalfH - 20;
            const lblY = Math.max(9, topY + 6);
            return (
              <g key={idx}>
                <path
                  d={`M ${a.cx} ${a.cy - boxHalfH} Q ${midX} ${Math.max(4, topY)} ${b.cx} ${b.cy - boxHalfH}`}
                  fill="none"
                  stroke={stroke}
                  strokeWidth="1.6"
                  markerEnd={markerId}
                />
                {showVerbLabels && rel.verb && (
                  <text
                    x={midX}
                    y={lblY}
                    fontSize="7.2"
                    fontWeight="700"
                    fill={stroke}
                    textAnchor="middle"
                    style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}
                  >
                    {rel.verb.slice(0, 12)}
                  </text>
                )}
              </g>
            );
          }
          const x1 = sameRow ? (b.col >= a.col ? a.cx + boxHalfW + 1 : a.cx - boxHalfW - 1) : a.cx;
          const y1 = sameRow ? a.cy : b.row > a.row ? a.cy + boxHalfH + 1 : a.cy - boxHalfH - 1;
          const x2 = sameRow ? (b.col >= a.col ? b.cx - boxHalfW - 1 : b.cx + boxHalfW + 1) : b.cx;
          const y2 = sameRow ? b.cy : b.row > a.row ? b.cy - boxHalfH - 1 : b.cy + boxHalfH + 1;
          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2;
          return (
            <g key={idx}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={stroke}
                strokeWidth="1.6"
                markerEnd={markerId}
              />
              {showVerbLabels && rel.verb && rel.verb !== 'segue' && rel.verb !== 'next' && (
                <text
                  x={sameRow ? midX : midX + 6}
                  y={sameRow ? midY - 4 : midY + 2}
                  fontSize="7"
                  fontWeight="700"
                  fill={stroke}
                  textAnchor={sameRow ? 'middle' : 'start'}
                  style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}
                >
                  {rel.verb.slice(0, 12)}
                </text>
              )}
            </g>
          );
        })}

      {plan.entities.map((ent, idx) => {
        const p = pos.get(ent.id)!;
        const hit = iconByEntId?.get(ent.id) ?? null;
        const customSvg = customSvgByEntId?.get(ent.id) ?? null;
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

        if (showSvgs && (hit || customSvg)) {
          const occupied = occupiedByEnt.get(ent.id) ?? new Set();
          const place = computeDraftLabelPlacement(
            { x: p.cx - boxHalfW, y: p.cy - boxHalfH, w: boxHalfW * 2, h: boxHalfH * 2 },
            occupied,
            labelPreference,
            { labelWidth: 84, labelHeight: 14, gap: 4, sideGap: 5, preferredSideHint: cols > 1 && p.col === 0 ? 'left' : 'right' }
          );
          const lblX =
            place.side === 'right' ? place.x : place.side === 'left' ? place.x + place.width : p.cx;
          const lblY =
            place.side === 'above' ? p.cy - boxHalfH - 5
              : place.side === 'below' ? p.cy + boxHalfH + 10
              : p.cy + 3;
          const anchor =
            place.side === 'right' ? 'start' : place.side === 'left' ? 'end' : 'middle';
          const imgHref = customSvg
            ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(customSvg)}`
            : apiUrl(hit!.thumbnailUrl);
          return (
            <g key={ent.id}>
              <rect
                x={p.cx - boxHalfW}
                y={p.cy - boxHalfH}
                width={boxHalfW * 2}
                height={boxHalfH * 2}
                rx={7}
                fill={customSvg ? '#f0fdfa' : '#f8fafc'}
                stroke={customSvg ? '#0d9488' : '#cbd5e1'}
                strokeWidth="1"
              />
              <image
                href={imgHref}
                x={p.cx - 18}
                y={p.cy - 18}
                width={36}
                height={36}
                preserveAspectRatio="xMidYMid meet"
              />
              <text
                x={lblX}
                y={lblY}
                fontSize="7.2"
                fontWeight="600"
                fill="#0f172a"
                textAnchor={anchor}
                style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 2.5 }}
              >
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
  const saveGeneratedSvgsToLibrary = useEditorStore((s) => s.saveGeneratedSvgsToLibrary);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [text, setText] = useState<string>(en ? DRAFT_SAMPLE_EN : DRAFT_SAMPLE_PT);
  const [layout, setLayout] = useState<DraftLayout>('snake');
  const [placement, setPlacement] = useState<DraftPlacement>(hasExistingNodes ? 'below' : 'replace');
  // By default only SVG icons are active; "Both" is off unless user explicitly toggles both cards/button
  const [insertMode, setInsertMode] = useState<InsertMode>('iconsOnly');
  const [autoArrowsForIcons, setAutoArrowsForIcons] = useState<boolean>(true);
  const [keywordMode, setKeywordMode] = useState<boolean>(false);
  const [labelPreference, setLabelPreference] = useState<DraftLabelPreference>(() => loadLabelPref());
  const [building, setBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Batch AI SVG generation & dedicated review view (inside this modal)
  const [activeView, setActiveView] = useState<'draft' | 'review'>('draft');
  const [batchStyle, setBatchStyle] = useState<SvgStyleId>('flat');
  const [batchItems, setBatchItems] = useState<BatchSvgItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number; label: string }>({
    done: 0,
    total: 0,
    label: ''
  });
  const batchAbortRef = useRef<AbortController | null>(null);

  const changeLabelPreference = (pref: DraftLabelPreference) => {
    setLabelPreference(pref);
    saveLabelPref(pref);
  };

  // Live catalog SVG candidates & per-entity user selection
  const [candidatesByEnt, setCandidatesByEnt] = useState<Record<string, CatalogItem[]>>({});
  const [selectedIconByEnt, setSelectedIconByEnt] = useState<Record<string, string | null>>({});
  const [includedEntIds, setIncludedEntIds] = useState<Record<string, boolean>>({});
  const [searchingIcons, setSearchingIcons] = useState(false);
  const searchCacheRef = useRef<Map<string, CatalogItem[]>>(new Map());
  const dragPaintRef = useRef<boolean | null>(null);

  // Optional lightweight semantic AI (~23 MB MiniLM q8, off by default)
  const [semanticEnabled, setSemanticEnabled] = useState(false);
  const [semanticConfirmOpen, setSemanticConfirmOpen] = useState(false);
  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticStatus, setSemanticStatus] = useState<string>('');
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticExtras, setSemanticExtras] = useState<DraftEntity[]>([]);
  const [semanticRelations, setSemanticRelations] = useState<DraftRelation[] | null>(null);
  const semanticCancelRef = useRef(false);

  // Optional Cloud AI (Gemini Flash-Lite, 0 MB download, PT/EN)
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudPlan, setCloudPlan] = useState<ScientificDraftPlan | null>(null);
  const [cloudSourceText, setCloudSourceText] = useState<string>('');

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
    } else {
      batchAbortRef.current?.abort();
    }
  }, [open, hasExistingNodes]);

  useEffect(() => {
    return () => {
      batchAbortRef.current?.abort();
    };
  }, []);

  const basePlan = useMemo(
    () => parseScientificDraft(text, en ? 'en' : 'pt-BR', { keywordMode }),
    [text, en, keywordMode]
  );

  // Run optional semantic AI enhancement when enabled by user
  useEffect(() => {
    if (!open || !semanticEnabled || !isSemanticDraftLoaded()) {
      setSemanticExtras([]);
      setSemanticRelations(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(async () => {
      setSemanticStatus(en ? 'Analyzing context…' : 'Analisando contexto…');
      try {
        const res = await enhanceDraftSemantically(
          text,
          basePlan.entities,
          basePlan.relations,
          en ? 'en' : 'pt-BR'
        );
        if (cancelled) return;
        setSemanticExtras(res.extraEntities);
        setSemanticRelations(res.refinedRelations);
        setSemanticStatus(
          res.extraEntities.length > 0
            ? en
              ? `AI added ${res.extraEntities.length} implied concept(s).`
              : `IA detectou +${res.extraEntities.length} conceito(s) implícito(s).`
            : en
              ? 'Context AI active (no extra concepts needed).'
              : 'IA de contexto ativa (tudo já mapeado).'
        );
      } catch {
        if (!cancelled) {
          setSemanticStatus(en ? 'Fast mode fallback.' : 'Fallback p/ modo rápido.');
        }
      }
    }, 380);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, semanticEnabled, text, basePlan, en]);

  const handleCloudDraft = async () => {
    const trimmed = text.trim();
    if (trimmed.length < 10 || cloudLoading) return;
    setCloudLoading(true);
    setErrorMsg(null);
    try {
      const aiRes = await callSciRenderAi({
        mode: 'text',
        text: trimmed.slice(0, 4000),
        en,
        keywordMode
      });
      if (!aiRes.ok || !Array.isArray(aiRes.nodes) || aiRes.nodes.length === 0) {
        throw new Error(aiRes.error || `HTTP ${aiRes.status}`);
      }
      const entities: DraftEntity[] = aiRes.nodes.map((n, idx) => ({
        id: `gem_${idx}`,
        key: `gem_${idx}`,
        label: n.label,
        searchQuery: n.search || n.label,
        categoryHint: n.categoryHint ?? 'general',
        ...(n.svgPrompt ? { svgPrompt: n.svgPrompt } : {})
      }));
      const relations: DraftRelation[] = (aiRes.edges ?? []).map((e) => ({
        fromId: `gem_${e.from}`,
        toId: `gem_${e.to}`,
        kind: e.kind ?? 'process',
        verb: e.label ?? ''
      }));
      setCloudPlan({ entities, relations });
      setCloudSourceText(trimmed);
      setSemanticStatus(
        aiRes.fallbackFrom
          ? en
            ? `Failover: ${aiRes.fallbackFrom} failed → served by ${aiRes.providerLabel} (${entities.length} steps).`
            : `Fallback: ${aiRes.fallbackFrom} falhou → atendido por ${aiRes.providerLabel} (${entities.length} etapas).`
          : en
          ? `${aiRes.source === 'byok' ? aiRes.providerLabel : 'Cloud AI'} generated ${entities.length} steps & ${relations.length} arrows.`
          : `${aiRes.source === 'byok' ? aiRes.providerLabel : 'IA na nuvem'} gerou ${entities.length} etapas e ${relations.length} setas.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setCloudLoading(false);
    }
  };

  const plan = useMemo<ScientificDraftPlan>(() => {
    if (cloudPlan && cloudSourceText === text.trim()) return cloudPlan;
    if (!semanticEnabled || (semanticExtras.length === 0 && !semanticRelations)) return basePlan;
    const mergedEntities = [...basePlan.entities];
    for (const extra of semanticExtras) {
      if (!mergedEntities.some((e) => e.key === extra.key) && mergedEntities.length < 8) {
        mergedEntities.push(extra);
      }
    }
    const baseRels = semanticRelations ?? basePlan.relations;
    const mergedRels = [...baseRels];
    // Connect newly inferred entities cleanly to the preceding node so they fit the flow
    if (semanticExtras.length > 0 && basePlan.entities.length > 0) {
      let prevId = basePlan.entities[basePlan.entities.length - 1]!.id;
      for (const extra of semanticExtras) {
        if (mergedEntities.some((e) => e.id === extra.id) && !mergedRels.some((r) => r.toId === extra.id)) {
          mergedRels.push({
            fromId: prevId,
            toId: extra.id,
            kind: 'process',
            verb: en ? 'implied' : 'contexto'
          });
          prevId = extra.id;
        }
      }
    }
    return { entities: mergedEntities, relations: mergedRels };
  }, [basePlan, cloudPlan, cloudSourceText, text, semanticEnabled, semanticExtras, semanticRelations, en]);

  const semanticExtraIds = useMemo(() => new Set(semanticExtras.map((e) => e.id)), [semanticExtras]);

  const activateSemanticAi = async () => {
    setSemanticConfirmOpen(false);
    setSemanticError(null);
    if (isSemanticDraftLoaded()) {
      setSemanticEnabled(true);
      return;
    }
    semanticCancelRef.current = false;
    setSemanticLoading(true);
    try {
      await loadSemanticDraftModel((lbl) => {
        if (!semanticCancelRef.current) setSemanticStatus(lbl);
      });
      if (!semanticCancelRef.current) {
        setSemanticEnabled(true);
      }
    } catch {
      if (!semanticCancelRef.current) {
        setSemanticError(
          en
            ? 'Could not load optional context AI (offline or blocked). Staying on instant mode.'
            : 'Não foi possível carregar a IA de contexto opcional (sem rede ou bloqueado). Mantendo modo instantâneo.'
        );
        setSemanticEnabled(false);
      }
    } finally {
      setSemanticLoading(false);
    }
  };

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
        const usedIds = new Set<string>();
        // Reserve icons already explicitly chosen by the user
        for (const ent of plan.entities) {
          const existing = next[ent.id];
          if (typeof existing === 'string' && (nextCands[ent.id] ?? []).some((c) => c.id === existing)) {
            usedIds.add(existing);
          }
        }
        // Pick first unused candidate per entity so we never repeat the same icon 3×!
        for (const ent of plan.entities) {
          if (next[ent.id] === undefined) {
            const cands = nextCands[ent.id] ?? [];
            const uniquePick = cands.find((c) => !usedIds.has(c.id)) ?? cands[0] ?? null;
            next[ent.id] = uniquePick?.id ?? null;
            if (uniquePick) usedIds.add(uniquePick.id);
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

  // Always keep ALL flow arrows between checked elements visible inside both preview cards
  const previewPlan = useMemo<ScientificDraftPlan>(() => {
    const keptEntities = plan.entities.filter((e) => includedEntIds[e.id] !== false);
    const keptIds = new Set(keptEntities.map((e) => e.id));
    const keptRelations = plan.relations.filter((r) => keptIds.has(r.fromId) && keptIds.has(r.toId));
    return { entities: keptEntities, relations: keptRelations };
  }, [plan, includedEntIds]);

  const effectivePlan = useMemo<ScientificDraftPlan>(() => {
    if (insertMode === 'iconsOnly' && !autoArrowsForIcons) {
      return { entities: previewPlan.entities, relations: [] };
    }
    if (insertMode === 'iconsOnly' && autoArrowsForIcons && previewPlan.relations.length === 0 && previewPlan.entities.length >= 2) {
      return {
        entities: previewPlan.entities,
        relations: previewPlan.entities.slice(0, -1).map((e, i) => ({
          id: `seq_${i}`,
          fromId: e.id,
          toId: previewPlan.entities[i + 1]!.id,
          kind: 'process' as const,
          verb: '',
          label: ''
        }))
      };
    }
    return previewPlan;
  }, [previewPlan, insertMode, autoArrowsForIcons]);

  const approvedSvgByEntId = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of batchItems) {
      if (it.decision !== 'approved') continue;
      const v = getSelectedVariant(it);
      if (v?.svg) m.set(it.entityId, v.svg);
    }
    return m;
  }, [batchItems]);

  const batchByEntId = useMemo(() => {
    const m = new Map<string, BatchSvgItem>();
    for (const it of batchItems) m.set(it.entityId, it);
    return m;
  }, [batchItems]);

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

  const missingEntities = useMemo(() => {
    return previewPlan.entities.filter((ent) => {
      const cat = chosenIconMap.get(ent.id) ?? null;
      const batchItem = batchByEntId.get(ent.id);
      if (batchItem?.decision === 'approved' && getSelectedVariant(batchItem)) return false;
      return cat === null;
    });
  }, [previewPlan.entities, chosenIconMap, batchByEntId]);

  const usingByokForSvg = isUsingByokForSvg();

  const updateBatchItem = (entityId: string, patch: (prev: BatchSvgItem) => BatchSvgItem) => {
    setBatchItems((prev) => prev.map((it) => (it.entityId === entityId ? patch(it) : it)));
  };

  const runQueueForItems = async (targetItems: BatchSvgItem[]) => {
    if (targetItems.length === 0 || batchRunning) return;
    batchAbortRef.current?.abort();
    const ac = new AbortController();
    batchAbortRef.current = ac;
    setBatchRunning(true);
    setBatchProgress({ done: 0, total: targetItems.length, label: targetItems[0]?.label ?? '' });
    try {
      await runBatchSvgQueue({
        items: targetItems,
        en,
        signal: ac.signal,
        usingByok: isUsingByokForSvg(),
        callbacks: {
          onItemUpdate: updateBatchItem,
          onProgress: (done, total, label) => setBatchProgress({ done, total, label })
        }
      });
    } finally {
      if (batchAbortRef.current === ac) batchAbortRef.current = null;
      setBatchRunning(false);
    }
  };

  const openAndStartBatchForMissing = () => {
    const existingById = new Map(batchItems.map((it) => [it.entityId, it]));
    const merged: BatchSvgItem[] = [];
    for (const ent of missingEntities) {
      const prev = existingById.get(ent.id);
      if (prev) merged.push(prev);
      else {
        merged.push({
          entityId: ent.id,
          label: ent.label,
          prompt: buildDefaultSvgPrompt(ent.label, ent.searchQuery, ent.svgPrompt),
          style: batchStyle,
          status: 'idle',
          decision: 'pending',
          variants: [],
          selectedVariantId: null
        });
      }
    }
    // Keep any previously approved items for entities still in the draft
    const mergedIds = new Set(merged.map((m) => m.entityId));
    for (const prev of batchItems) {
      if (!mergedIds.has(prev.entityId) && previewPlan.entities.some((e) => e.id === prev.entityId)) {
        merged.push(prev);
      }
    }
    setBatchItems(merged);
    setActiveView('review');
    const toGenerate = merged.filter((it) => it.variants.length === 0 && it.decision !== 'box' && it.decision !== 'catalog');
    if (toGenerate.length > 0) {
      void runQueueForItems(toGenerate);
    }
  };

  const handleRegenerateOne = (entityId: string) => {
    const item = batchItems.find((it) => it.entityId === entityId);
    if (!item || batchRunning) return;
    void runQueueForItems([item]);
  };

  const handleGenerateMissingInReview = () => {
    if (batchRunning) return;
    const toGen = batchItems.filter(
      (it) => it.variants.length === 0 && it.decision !== 'box' && it.decision !== 'catalog'
    );
    if (toGen.length > 0) void runQueueForItems(toGen);
  };

  const handleApproveAllReady = () => {
    setBatchItems((prev) =>
      prev.map((it) =>
        it.variants.length > 0 && it.decision !== 'box' && it.decision !== 'catalog'
          ? { ...it, decision: 'approved' }
          : it
      )
    );
  };

  const handleChangeGlobalStyle = (style: SvgStyleId) => {
    setBatchStyle(style);
    setBatchItems((prev) => prev.map((it) => (it.variants.length === 0 ? { ...it, style } : it)));
  };

  if (!open) return null;

  const useIcons = insertMode !== 'schematicOnly';
  const useSchematic = insertMode !== 'iconsOnly';
  const includeArrows = useSchematic || autoArrowsForIcons;

  const handleGenerate = async () => {
    if (effectivePlan.entities.length === 0 || building) return;
    setBuilding(true);
    setErrorMsg(null);
    try {
      // Process ONLY approved batch SVGs and save them permanently to My Uploads
      const customSvgByEntId = new Map<string, ProcessedUserUpload>();
      const approvedUploads: ProcessedUserUpload[] = [];
      for (const it of batchItems) {
        if (it.decision !== 'approved') continue;
        const v = getSelectedVariant(it);
        if (!v?.svg) continue;
        try {
          const file = new File([v.svg], `${slugifyKeyword(it.label)}.svg`, { type: 'image/svg+xml' });
          const processed = await processUploadedSvgFile(file);
          const labeled: ProcessedUserUpload = { ...processed, title: it.label };
          customSvgByEntId.set(it.entityId, labeled);
          approvedUploads.push(labeled);
        } catch {
          // Skip invalid SVG safely (falls back to catalog/box)
        }
      }
      if (approvedUploads.length > 0) {
        saveGeneratedSvgsToLibrary(approvedUploads);
      }

      // Respect "catalog" / "box" overrides chosen inside Review
      const effectiveIconMap = new Map(chosenIconMap);
      for (const it of batchItems) {
        if (it.decision === 'box') effectiveIconMap.set(it.entityId, null);
        else if (it.decision === 'catalog' && !effectiveIconMap.get(it.entityId)) {
          const firstCand = (candidatesByEnt[it.entityId] ?? [])[0];
          if (firstCand) effectiveIconMap.set(it.entityId, firstCand);
        }
      }

      if (insertMode === 'both') {
        await insertDraftFromText(effectivePlan, effectiveIconMap, {
          layout,
          placement,
          includeArrows: false,
          useIcons: true,
          labelPreference,
          customSvgByEntId
        });
        await insertDraftFromText(effectivePlan, effectiveIconMap, {
          layout,
          placement: 'below',
          includeArrows: true,
          useIcons: false,
          labelPreference
        });
        setStatus(
          en
            ? `Inserted ${effectivePlan.entities.length} SVG icon(s) + schematic (${effectivePlan.entities.length} boxes, ${effectivePlan.relations.length} arrows).`
            : `Inserido(s) ${effectivePlan.entities.length} ícone(s) SVG + esquema (${effectivePlan.entities.length} caixas, ${effectivePlan.relations.length} setas).`
        );
      } else {
        await insertDraftFromText(effectivePlan, effectiveIconMap, {
          layout,
          placement,
          includeArrows,
          useIcons,
          labelPreference,
          customSvgByEntId
        });
        setStatus(
          en
            ? `Inserted ${effectivePlan.entities.length} element(s)${approvedUploads.length > 0 ? ` (${approvedUploads.length} new AI SVG(s) saved to My Uploads)` : ''}${includeArrows && effectivePlan.relations.length > 0 ? ` and ${effectivePlan.relations.length} arrow(s)` : ''}.`
            : `Inserido(s) ${effectivePlan.entities.length} elemento(s)${approvedUploads.length > 0 ? ` (${approvedUploads.length} SVG(s) IA salvo(s) em Meus Uploads)` : ''}${includeArrows && effectivePlan.relations.length > 0 ? ` e ${effectivePlan.relations.length} seta(s)` : ''}.`
        );
      }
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

  const toggleCardMode = (card: 'icons' | 'schematic') => {
    setInsertMode((cur) => {
      if (card === 'icons') {
        if (cur === 'both') return 'schematicOnly';
        if (cur === 'schematicOnly') return 'both';
        return 'iconsOnly';
      } else {
        if (cur === 'both') return 'iconsOnly';
        if (cur === 'iconsOnly') return 'both';
        return 'schematicOnly';
      }
    });
  };

  const toggleAllEntities = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const ent of plan.entities) next[ent.id] = checked;
    setIncludedEntIds(next);
  };

  const insertButtonLabel = (() => {
    const count = effectivePlan.entities.length;
    if (count === 0) return en ? 'Select at least 1 item' : 'Selecione ao menos 1 item';
    if (insertMode === 'both') {
      const arrows = effectivePlan.relations.length;
      return en
        ? `Insert ${count} SVGs + schematic (${arrows} arrows)`
        : `Inserir ${count} SVGs + esquema (${arrows} setas)`;
    }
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
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="text-draft-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en
                  ? 'Methods / Abstract → Figure Draft (Local + Cloud AI)'
                  : 'Texto → Rascunho de Figura (Local + Nuvem opcional)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Live dual preview (real SVGs + flow) · Pick icons & choose exactly what to insert.'
                  : 'Pré-visualização dupla ao vivo (SVGs reais + esquema) · Escolha os ícones e o que inserir.'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ByokBadge mode="text" compact className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={onClose}
              aria-label={en ? 'Close' : 'Fechar'}
              className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body: Review step vs Draft step */}
        {activeView === 'review' ? (
          <BatchSvgReviewView
            en={en}
            items={batchItems}
            catalogCandidatesByEnt={candidatesByEnt}
            running={batchRunning}
            usingByok={usingByokForSvg}
            progressLabel={batchProgress.label}
            progressDone={batchProgress.done}
            progressTotal={batchProgress.total}
            globalStyle={batchStyle}
            onChangeGlobalStyle={handleChangeGlobalStyle}
            onUpdateItem={updateBatchItem}
            onRegenerateOne={handleRegenerateOne}
            onGenerateMissing={handleGenerateMissingInReview}
            onCancelQueue={() => batchAbortRef.current?.abort()}
            onApproveAllReady={handleApproveAllReady}
            onBack={() => setActiveView('draft')}
            onInsertDiagram={() => void handleGenerate()}
            inserting={building}
          />
        ) : (
        <>
        <div className="sf-modal-body sf-scroll space-y-3 p-3.5 sm:p-5">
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
                  setLayout('snake');
                }}
                className="sf-focus rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
              >
                RTK / MAPK (EN)
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {searchingIcons && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-teal-700">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  {en ? 'Searching SVG icons…' : 'Buscando ícones SVG…'}
                </span>
              )}
              <button
                type="button"
                disabled={cloudLoading || text.trim().length < 10}
                onClick={() => {
                  if (cloudPlan && cloudSourceText === text.trim()) {
                    setCloudPlan(null);
                    setSemanticStatus('');
                  } else {
                    void handleCloudDraft();
                  }
                }}
                title={
                  en
                    ? 'Optional Cloud AI (0 MB, PT/EN). Sends only the pasted text.'
                    : 'IA na Nuvem opcional (0 MB, PT/EN). Envia apenas o texto colado.'
                }
                className={`sf-focus inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-45 ${
                  cloudPlan && cloudSourceText === text.trim()
                    ? 'border-teal-600 bg-[#0b6e66] text-white hover:bg-[#085952]'
                    : 'border-teal-400 bg-white text-teal-800 hover:bg-teal-50'
                }`}
              >
                {cloudLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                <span>
                  {cloudLoading
                    ? en ? 'Analyzing…' : 'Analisando…'
                    : cloudPlan && cloudSourceText === text.trim()
                    ? en ? 'Cloud AI [PT/EN]: ON' : 'IA Nuvem [PT/EN]: ATIVA'
                    : en ? 'Cloud AI [PT/EN] (0 MB)' : 'IA Nuvem [PT/EN] (0 MB)'}
                </span>
              </button>
              {semanticLoading ? (
                <button
                  type="button"
                  onClick={() => {
                    semanticCancelRef.current = true;
                    setSemanticLoading(false);
                    setSemanticStatus('');
                  }}
                  className="sf-focus inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span className="max-w-[180px] truncate">{semanticStatus || (en ? 'Loading AI…' : 'Carregando IA…')}</span>
                  <span className="underline">{en ? 'Cancel' : 'Cancelar'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  aria-pressed={semanticEnabled}
                  onClick={() => {
                    if (semanticEnabled) {
                      setSemanticEnabled(false);
                      setSemanticStatus('');
                    } else if (isSemanticDraftLoaded()) {
                      setSemanticEnabled(true);
                    } else {
                      setSemanticConfirmOpen((v) => !v);
                    }
                  }}
                  title={en ? 'Optional English-only semantic AI (~23 MB)' : 'IA semântica opcional — funciona apenas em inglês [EN] (~23 MB)'}
                  className={`sf-focus inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                    semanticEnabled
                      ? 'border-teal-500 bg-teal-600 text-white hover:bg-teal-700'
                      : 'border-slate-200 bg-white text-teal-800 hover:border-teal-400 hover:bg-teal-50'
                  }`}
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {semanticEnabled
                      ? en ? 'Context AI [EN]: ON' : 'IA de contexto [EN]: ATIVA'
                      : en ? `Context AI [EN] (${SEMANTIC_MODEL_SIZE_LABEL})` : `IA de contexto [EN] (${SEMANTIC_MODEL_SIZE_LABEL})`}
                  </span>
                </button>
              )}
            </div>
          </div>

          {semanticConfirmOpen && !semanticEnabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
              <div className="min-w-0 flex-1">
                <strong>{en ? 'Optional semantic AI [EN] (MiniLM-L6-v2, ~23 MB)' : 'IA semântica opcional [EN] (MiniLM-L6-v2, ~23 MB)'}:</strong>{' '}
                {en
                  ? 'Single cached download in your browser (free, no API key). English-only model: understands implied scientific concepts & verb intent beyond keywords. May be slower on older phones.'
                  : 'Download único em cache no navegador (gratuito, sem chave). Funciona apenas em inglês [EN] — para textos em português, use o modo rápido. Pode ficar mais lento em celulares simples.'}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSemanticConfirmOpen(false)}
                  className="sf-focus rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-amber-900 hover:bg-amber-100"
                >
                  {en ? 'Use fast mode' : 'Usar modo rápido'}
                </button>
                <button
                  type="button"
                  onClick={() => void activateSemanticAi()}
                  className="sf-focus rounded-lg bg-teal-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-teal-800"
                >
                  {en ? 'Download & enable' : 'Baixar e ativar'}
                </button>
              </div>
            </div>
          )}

          {semanticError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-900">
              {semanticError}
            </div>
          )}

          {semanticEnabled && semanticStatus && !semanticLoading && (
            <div className="text-[10px] font-medium text-teal-800">{semanticStatus}</div>
          )}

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

          {/* Controls: What to insert + Layout + Placement + Label position */}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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

            <div className="space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Label w/ vertical arrow' : 'Rótulo (seta abaixo)'}
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]" role="group" aria-label={en ? 'Label placement when bottom has an arrow' : 'Posição do rótulo quando houver seta saindo por baixo'}>
                {(
                  [
                    { id: 'above', label: en ? 'Above' : 'Acima' },
                    { id: 'side', label: en ? 'Side' : 'Ao lado' }
                  ] as const
                ).map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={labelPreference === id}
                    onClick={() => changeLabelPreference(id)}
                    title={
                      id === 'above'
                        ? en ? 'Default: place label above the node when an arrow leaves the bottom' : 'Padrão: coloca o texto acima do bloco quando houver seta saindo por baixo'
                        : en ? 'Place label on the free outer side when an arrow leaves the bottom' : 'Coloca o texto na lateral livre quando houver seta saindo por baixo'
                    }
                    className={`sf-focus rounded-md py-1 font-semibold ${
                      labelPreference === id ? 'bg-white text-teal-800 shadow-xs ring-1 ring-teal-200' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Keyword extraction mode + Batch missing SVG trigger */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Extraction:' : 'Filtro:'}
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[10px]" role="group" aria-label={en ? 'Keyword granularity' : 'Granularidade das palavras-chave'}>
                <button
                  type="button"
                  aria-pressed={!keywordMode}
                  onClick={() => {
                    setKeywordMode(false);
                    setCloudPlan(null);
                  }}
                  className={`sf-focus rounded-md px-2 py-0.5 font-semibold ${
                    !keywordMode ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {en ? 'Detailed' : 'Detalhado'}
                </button>
                <button
                  type="button"
                  aria-pressed={keywordMode}
                  onClick={() => {
                    setKeywordMode(true);
                    setCloudPlan(null);
                  }}
                  className={`sf-focus rounded-md px-2 py-0.5 font-semibold ${
                    keywordMode ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {en ? 'Keywords (1 word)' : 'Palavras-chave (1 palavra)'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {batchItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveView('review')}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-teal-900 hover:bg-teal-50"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {en
                    ? `Review SVGs (${approvedSvgByEntId.size}/${batchItems.length})`
                    : `Revisar SVGs (${approvedSvgByEntId.size}/${batchItems.length})`}
                </button>
              )}
              {missingEntities.length > 0 && (
                <button
                  type="button"
                  onClick={openAndStartBatchForMissing}
                  className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#085952]"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {en
                      ? `Generate ${missingEntities.length} missing SVGs (~${estimateBatchSeconds(missingEntities.length, usingByokForSvg)}s)`
                      : `Criar ${missingEntities.length} SVGs faltantes (~${estimateBatchSeconds(missingEntities.length, usingByokForSvg)}s)`}
                  </span>
                </button>
              )}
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
                  onClick={() => toggleCardMode('icons')}
                  className={`sf-focus space-y-1 rounded-xl border p-2 text-left transition-all ${
                    useIcons
                      ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-slate-50/70 opacity-75 hover:border-teal-300 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                    <span>{en ? '1. Real SVG icons preview' : '1. Ícones SVG reais'}</span>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      {insertMode === 'iconsOnly' && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={autoArrowsForIcons}
                          onClick={(e) => {
                            e.stopPropagation();
                            setAutoArrowsForIcons((v) => !v);
                          }}
                          title={en ? 'Connect SVG icons with automatic magnetic arrows' : 'Conectar ícones SVG com setas magnéticas automáticas'}
                          className={`sf-focus inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold normal-case transition-colors ${
                            autoArrowsForIcons
                              ? 'border-teal-500 bg-teal-50 text-teal-800'
                              : 'border-slate-300 bg-white text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          <span>{en ? 'Auto arrows' : 'Setas auto.'}</span>
                          <span>{autoArrowsForIcons ? 'ON' : 'OFF'}</span>
                        </button>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-semibold normal-case ${
                          useIcons ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {useIcons ? (en ? '✓ Selected' : '✓ Ativo') : (en ? 'Click to add' : 'Clique p/ ativar')}
                      </span>
                    </div>
                  </div>
                  <DraftSchematicPreview
                    plan={insertMode === 'iconsOnly' && autoArrowsForIcons ? effectivePlan : previewPlan}
                    layout={layout}
                    showArrows={includeArrows}
                    iconByEntId={chosenIconMap}
                    customSvgByEntId={approvedSvgByEntId}
                    showSvgs
                    labelPreference={labelPreference}
                  />
                </button>

                <button
                  type="button"
                  aria-pressed={useSchematic}
                  onClick={() => toggleCardMode('schematic')}
                  className={`sf-focus space-y-1 rounded-xl border p-2 text-left transition-all ${
                    useSchematic
                      ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-500/20'
                      : 'border-slate-200 bg-slate-50/70 opacity-75 hover:border-teal-300 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-700">
                    <span>{en ? '2. Schematic boxes & flow' : '2. Esquema (caixas + fluxo)'}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-semibold normal-case ${
                        useSchematic ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {useSchematic ? (en ? '✓ Selected' : '✓ Ativo') : (en ? 'Click to add' : 'Clique p/ ativar')}
                    </span>
                  </div>
                  <DraftSchematicPreview
                    plan={previewPlan}
                    layout={layout}
                    showArrows
                    showVerbLabels
                    labelPreference={labelPreference}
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
                          {semanticExtraIds.has(ent.id) && (
                            <span className="ml-auto shrink-0 rounded bg-teal-100 px-1 py-0.5 text-[8px] font-bold text-teal-800">
                              IA
                            </span>
                          )}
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
        <div className="sf-modal-footer justify-between bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="sf-focus min-h-9 shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            disabled={effectivePlan.entities.length === 0 || building}
            onClick={() => void handleGenerate()}
            className="sf-focus inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
          >
            {building ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" /> : <Plus className="h-3.5 w-3.5 shrink-0" />}
            <span className="truncate">{building ? (en ? 'Inserting…' : 'Inserindo…') : insertButtonLabel}</span>
          </button>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
