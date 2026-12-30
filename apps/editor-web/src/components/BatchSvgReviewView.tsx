import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  Loader2,
  Plus,
  RefreshCw,
  Square,
  StopCircle,
  Sparkles,
  Info
} from 'lucide-react';
import type { CatalogItem, SvgStyleId } from '@scifig/editor-core';
import {
  FREE_SITE_BATCH_WARN_THRESHOLD,
  estimateBatchSeconds,
  getSelectedVariant,
  type BatchSvgItem
} from '../lib/batch-svg-queue.js';
import { ByokBadge } from './ByokBadge.js';

interface BatchSvgReviewViewProps {
  en: boolean;
  items: BatchSvgItem[];
  catalogCandidatesByEnt: Readonly<Record<string, CatalogItem[]>>;
  running: boolean;
  usingByok: boolean;
  progressLabel: string;
  progressDone: number;
  progressTotal: number;
  globalStyle: SvgStyleId;
  onChangeGlobalStyle: (style: SvgStyleId) => void;
  onUpdateItem: (entityId: string, patch: (prev: BatchSvgItem) => BatchSvgItem) => void;
  onRegenerateOne: (entityId: string) => void;
  onGenerateMissing: () => void;
  onCancelQueue: () => void;
  onApproveAllReady: () => void;
  onBack: () => void;
  onInsertDiagram: () => void;
  inserting: boolean;
}

const STYLE_LABELS: ReadonlyArray<{ id: SvgStyleId; pt: string; en: string; descPt: string; descEn: string }> = [
  { id: 'flat', pt: 'Flat', en: 'Flat', descPt: 'BioRender suave', descEn: 'Soft BioRender' },
  { id: 'lineart', pt: 'Traço', en: 'Line', descPt: 'Line art P&B', descEn: 'Crisp B&W lines' },
  { id: 'isometric', pt: 'Isométrico', en: 'Iso', descPt: '2.5D camadas', descEn: '2.5D layered' },
  { id: 'schematic', pt: 'Esquemático', en: 'Schema', descPt: 'Livro-texto', descEn: 'Textbook style' }
];

const CHECKER_BG: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
  backgroundSize: '12px 12px',
  backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
  backgroundColor: '#f8fafc'
};

function svgToSafeDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function BatchSvgReviewView({
  en,
  items,
  catalogCandidatesByEnt,
  running,
  usingByok,
  progressLabel,
  progressDone,
  progressTotal,
  globalStyle,
  onChangeGlobalStyle,
  onUpdateItem,
  onRegenerateOne,
  onGenerateMissing,
  onCancelQueue,
  onApproveAllReady,
  onBack,
  onInsertDiagram,
  inserting
}: BatchSvgReviewViewProps) {
  const [previewBg, setPreviewBg] = useState<'checker' | 'white'>('checker');

  const stats = useMemo(() => {
    let approved = 0;
    let pending = 0;
    let box = 0;
    let catalog = 0;
    let readyToApprove = 0;
    let missing = 0;
    for (const it of items) {
      const hasVar = it.variants.length > 0;
      if (it.decision === 'approved' && hasVar) approved++;
      else if (it.decision === 'box') box++;
      else if (it.decision === 'catalog') catalog++;
      else {
        pending++;
        if (hasVar) readyToApprove++;
        else missing++;
      }
    }
    return { approved, pending, box, catalog, readyToApprove, missing };
  }, [items]);

  const showFreeQuotaInfo = !usingByok && items.length > FREE_SITE_BATCH_WARN_THRESHOLD;
  const etaForMissing = estimateBatchSeconds(stats.missing, usingByok);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Review sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3.5 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="sf-focus inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{en ? 'Back to draft' : 'Voltar ao rascunho'}</span>
          </button>
          <span className="truncate text-xs font-semibold text-slate-800">
            {en
              ? `Review generated SVGs (${items.length})`
              : `Revisar SVGs gerados (${items.length})`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <ByokBadge mode="svg" compact />
          <div className="hidden items-center gap-0.5 rounded-lg bg-slate-200/70 p-0.5 sm:flex">
            <button
              type="button"
              onClick={() => setPreviewBg('checker')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                previewBg === 'checker' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {en ? 'Grid' : 'Grade'}
            </button>
            <button
              type="button"
              onClick={() => setPreviewBg('white')}
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                previewBg === 'white' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {en ? 'White' : 'Branco'}
            </button>
          </div>
          <select
            aria-label={en ? 'Default SVG style' : 'Estilo padrão dos SVGs'}
            value={globalStyle}
            onChange={(e) => onChangeGlobalStyle(e.target.value as SvgStyleId)}
            className="sf-focus h-7 rounded-lg border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700"
          >
            {STYLE_LABELS.map((s) => (
              <option key={s.id} value={s.id}>
                {en ? s.en : s.pt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="sf-modal-body sf-scroll min-h-0 flex-1 space-y-3 p-3.5 sm:p-5">
        {/* Pre-generation style picker (asked BEFORE spending API calls!) */}
        {!running && stats.missing > 0 && (
          <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50/45 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  {en
                    ? 'Choose the visual style before generating'
                    : 'Escolha o estilo visual antes de gerar'}
                </div>
                <div className="text-[10.5px] text-slate-600">
                  {en
                    ? 'You can also edit the analogy/description of any card below before or after generating.'
                    : 'Você também pode editar a analogia ou descrição de qualquer item abaixo antes ou depois de gerar.'}
                </div>
              </div>
              <button
                type="button"
                onClick={onGenerateMissing}
                className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#085952]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {en
                    ? `Start generating (${stats.missing} SVGs · ~${etaForMissing}s)`
                    : `Iniciar geração (${stats.missing} SVGs · ~${etaForMissing}s)`}
                </span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label={en ? 'SVG visual style' : 'Estilo visual dos SVGs'}>
              {STYLE_LABELS.map((s) => {
                const active = globalStyle === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeGlobalStyle(s.id)}
                    className={`sf-focus flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                      active
                        ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-teal-400 hover:bg-teal-50/50'
                    }`}
                  >
                    <span className="text-[11px] font-bold">{en ? s.en : s.pt}</span>
                    <span className={`text-[9.5px] ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                      {en ? s.descEn : s.descPt}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Progress bar or quota banner */}
        {running ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs text-teal-950">
            <div className="flex min-w-0 items-center gap-2">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-teal-700" aria-hidden="true" />
              <span className="truncate font-semibold">
                {en
                  ? `Generating ${Math.min(progressDone + 1, progressTotal)}/${progressTotal}${progressLabel ? `: "${progressLabel}"` : '…'}`
                  : `Gerando ${Math.min(progressDone + 1, progressTotal)}/${progressTotal}${progressLabel ? `: "${progressLabel}"` : '…'}`}
              </span>
            </div>
            <button
              type="button"
              onClick={onCancelQueue}
              className="sf-focus inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
            >
              <StopCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {en ? 'Pause / Cancel' : 'Pausar / Cancelar'}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-800 ring-1 ring-teal-200">
                {en ? `${stats.approved} approved` : `${stats.approved} aprovados`}
              </span>
              {stats.readyToApprove > 0 && (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800 ring-1 ring-amber-200">
                  {en ? `${stats.readyToApprove} to review` : `${stats.readyToApprove} p/ revisar`}
                </span>
              )}
              {stats.box > 0 && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700 ring-1 ring-slate-200">
                  {en ? `${stats.box} as Box` : `${stats.box} em Caixa`}
                </span>
              )}
              {stats.missing > 0 && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600">
                  {en ? `${stats.missing} pending (~${etaForMissing}s)` : `${stats.missing} faltando (~${etaForMissing}s)`}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {stats.readyToApprove > 0 && (
                <button
                  type="button"
                  onClick={onApproveAllReady}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-900 hover:bg-teal-100"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {en ? 'Approve all ready' : 'Aprovar todos prontos'}
                </button>
              )}
              {stats.missing > 0 && (
                <button
                  type="button"
                  onClick={onGenerateMissing}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg bg-[#0b6e66] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#085952]"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {en ? `Generate ${stats.missing} missing` : `Gerar ${stats.missing} faltantes`}
                </button>
              )}
            </div>
          </div>
        )}

        {showFreeQuotaInfo && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              {en
                ? 'Free site API allows 10 req/min per IP with a 4s spacing between SVGs. Larger batches run sequentially and may pause if rate-limited — connect your own key (BYOK) for instant generation.'
                : 'A API gratuita do site permite 10 req/min por IP com intervalo de 4s entre cada SVG. Lotes maiores rodam um por um e você pode pausar ou tentar novamente item a item — use sua própria chave (BYOK) para gerar sem espera.'}
            </span>
          </div>
        )}

        {/* Cards grid */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => {
            const activeVar = getSelectedVariant(item);
            const isBusy = item.status === 'generating' || item.status === 'waiting' || item.status === 'queued';
            const catCands = catalogCandidatesByEnt[item.entityId] ?? [];
            const cardBorder =
              item.decision === 'approved' && activeVar
                ? 'border-teal-500 ring-1 ring-teal-500/25 bg-teal-50/20'
                : item.status === 'error'
                ? 'border-red-300 bg-red-50/20'
                : item.decision === 'box'
                ? 'border-slate-300 bg-slate-50/60'
                : 'border-slate-200 bg-white';

            return (
              <div
                key={item.entityId}
                className={`flex flex-col gap-2 rounded-xl border p-2.5 transition-colors ${cardBorder}`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-xs font-bold text-slate-900">
                    {`${idx + 1}. ${item.label}`}
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                      item.decision === 'approved' && activeVar
                        ? 'bg-teal-600 text-white'
                        : item.decision === 'box'
                        ? 'bg-slate-200 text-slate-700'
                        : item.decision === 'catalog'
                        ? 'bg-sky-100 text-sky-800'
                        : item.status === 'error'
                        ? 'bg-red-100 text-red-800'
                        : item.status === 'generating'
                        ? 'bg-teal-100 text-teal-800'
                        : item.status === 'waiting'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {item.decision === 'approved' && activeVar
                      ? en ? 'Approved' : 'Aprovado'
                      : item.decision === 'box'
                      ? en ? 'Box' : 'Caixa'
                      : item.decision === 'catalog'
                      ? en ? 'Catalog' : 'Catálogo'
                      : item.status === 'generating'
                      ? en ? 'Generating…' : 'Gerando…'
                      : item.status === 'waiting'
                      ? en ? `Wait ${item.cooldownSec ?? 1}s` : `Aguardando ${item.cooldownSec ?? 1}s`
                      : item.status === 'queued'
                      ? en ? 'Queued' : 'Na fila'
                      : item.status === 'error'
                      ? en ? 'Error' : 'Erro'
                      : activeVar
                      ? en ? 'Review' : 'Revisar'
                      : en ? 'Pending' : 'Pendente'}
                  </span>
                </div>

                {/* Safe preview rendered strictly via <img> */}
                <div
                  style={previewBg === 'checker' ? CHECKER_BG : { backgroundColor: '#ffffff' }}
                  className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 p-3"
                >
                  {activeVar ? (
                    <img
                      src={svgToSafeDataUrl(activeVar.svg)}
                      alt={activeVar.title || item.label}
                      className="h-full w-full object-contain"
                    />
                  ) : isBusy ? (
                    <div className="flex flex-col items-center gap-1.5 text-center text-[10px] text-slate-600">
                      <Loader2 className="h-5 w-5 animate-spin text-teal-600" aria-hidden="true" />
                      <span>
                        {item.status === 'waiting'
                          ? en
                            ? `Free API cooldown (${item.cooldownSec ?? 1}s)…`
                            : `Intervalo API gratuita (${item.cooldownSec ?? 1}s)…`
                          : item.status === 'queued'
                          ? en ? 'Waiting in queue…' : 'Na fila…'
                          : en ? 'Drawing vector…' : 'Desenhando vetor…'}
                      </span>
                    </div>
                  ) : (
                    <span className="px-2 text-center text-[10px] text-slate-400">
                      {en ? 'No SVG generated yet.' : 'Nenhum SVG gerado ainda.'}
                    </span>
                  )}

                  {activeVar && isBusy && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/75 backdrop-blur-[1px]">
                      <Loader2 className="h-5 w-5 animate-spin text-teal-700" aria-hidden="true" />
                    </div>
                  )}
                </div>

                {/* Variant history pills (v1 / v2 / v3...) */}
                {item.variants.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {item.variants.map((v, vIdx) => {
                      const active = activeVar?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() =>
                            onUpdateItem(item.entityId, (prev) => ({
                              ...prev,
                              selectedVariantId: v.id
                            }))
                          }
                          className={`sf-focus rounded px-1.5 py-0.5 text-[9px] font-bold ${
                            active
                              ? 'bg-teal-600 text-white'
                              : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {`v${vIdx + 1}`}
                        </button>
                      );
                    })}
                    {activeVar?.providerLabel && (
                      <span className="ml-auto truncate text-[9px] text-slate-400">
                        {activeVar.providerLabel}
                      </span>
                    )}
                  </div>
                )}

                {item.error && (
                  <div className="flex items-start gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[10px] text-red-800">
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="line-clamp-3">{item.error}</span>
                  </div>
                )}

                {/* Editable analogy/prompt + style */}
                <div className="space-y-1">
                  <label className="block text-[9.5px] font-semibold text-slate-600">
                    {en ? 'What to draw (edit analogy / idea):' : 'O que desenhar (mude a analogia/ideia):'}
                  </label>
                  <textarea
                    rows={2}
                    value={item.prompt}
                    disabled={isBusy}
                    onChange={(e) =>
                      onUpdateItem(item.entityId, (prev) => ({ ...prev, prompt: e.target.value }))
                    }
                    placeholder={
                      en
                        ? 'e.g., drop of saliva, test tube, swab, molecule…'
                        : 'Ex.: gota de saliva, tubo de ensaio, cotonete, molécula…'
                    }
                    aria-label={en ? `Visual prompt for ${item.label}` : `Descrição visual para ${item.label}`}
                    className="sf-focus w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] leading-snug text-slate-800 focus:border-teal-600 focus:bg-white disabled:opacity-60"
                  />
                  <div className="flex items-center gap-1">
                    <select
                      aria-label={en ? `Style for ${item.label}` : `Estilo de ${item.label}`}
                      value={item.style}
                      disabled={isBusy}
                      onChange={(e) =>
                        onUpdateItem(item.entityId, (prev) => ({
                          ...prev,
                          style: e.target.value as SvgStyleId
                        }))
                      }
                      className="sf-focus h-7 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-1.5 text-[10px] font-medium text-slate-700"
                    >
                      {STYLE_LABELS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {en ? s.en : s.pt}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={running || isBusy || item.prompt.trim().length < 3}
                      onClick={() => onRegenerateOne(item.entityId)}
                      className="sf-focus inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-45"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      {activeVar ? (en ? 'Another' : 'Gerar outra') : (en ? 'Generate' : 'Gerar')}
                    </button>
                  </div>
                </div>

                {/* Decision actions */}
                <div className="mt-auto flex flex-wrap items-center gap-1 pt-0.5">
                  <button
                    type="button"
                    disabled={!activeVar}
                    onClick={() =>
                      onUpdateItem(item.entityId, (prev) => ({ ...prev, decision: 'approved' }))
                    }
                    className={`sf-focus inline-flex flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold disabled:opacity-40 ${
                      item.decision === 'approved' && activeVar
                        ? 'bg-teal-600 text-white'
                        : 'border border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100'
                    }`}
                  >
                    <Check className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Approve' : 'Aprovar'}
                  </button>
                  {catCands.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateItem(item.entityId, (prev) => ({ ...prev, decision: 'catalog' }))
                      }
                      className={`sf-focus rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                        item.decision === 'catalog'
                          ? 'border-sky-500 bg-sky-50 text-sky-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {en ? 'Catalog' : 'Catálogo'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateItem(item.entityId, (prev) => ({ ...prev, decision: 'box' }))
                    }
                    className={`sf-focus inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                      item.decision === 'box'
                        ? 'border-slate-500 bg-slate-200 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Square className="h-2.5 w-2.5" aria-hidden="true" />
                    {en ? 'Box' : 'Caixa'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer */}
      <div className="sf-modal-footer justify-between bg-slate-50">
        <span className="truncate text-[11px] text-slate-600">
          {en
            ? `Only approved SVGs are saved to My Uploads (${stats.approved} approved).`
            : `Apenas SVGs aprovados serão salvos em Meus Uploads (${stats.approved} aprovado(s)).`}
        </span>
        <button
          type="button"
          disabled={inserting || running}
          onClick={onInsertDiagram}
          className="sf-focus inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
        >
          {inserting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          <span>{inserting ? (en ? 'Inserting…' : 'Inserindo…') : (en ? 'Insert connected diagram' : 'Inserir diagrama conectado')}</span>
        </button>
      </div>
    </div>
  );
}
