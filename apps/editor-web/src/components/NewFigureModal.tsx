import { useState } from 'react';
import { ArrowRight, FilePlus2, LayoutGrid, Sparkles, X } from 'lucide-react';
import {
  applyJournalPreset,
  applyPanelTemplate,
  createEmptyDocument,
  JOURNAL_PRESETS,
  PANEL_LAYOUT_TEMPLATES,
  SCIENTIFIC_TEMPLATES,
  TEMPLATE_CATEGORIES,
  type PanelTemplateId,
  type ScientificTemplateCategory
} from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';
import { TemplatePreview } from './TemplatePreview.js';

export const SKIP_WELCOME_KEY = 'scirender-skip-welcome-v1';

const JOURNAL_EN: Readonly<Record<string, { name: string; desc: string }>> = {
  'single-col-85': { name: 'Single column (85 mm)', desc: 'Classic journal standard (Nature/Science/Cell)' },
  'double-col-180': { name: 'Double column (180 mm)', desc: 'Wide multi-part figure (A, B, C)' },
  'a4-landscape': { name: 'A4 Landscape', desc: 'Horizontal sheet for posters & reports' },
  'a4-portrait': { name: 'A4 Portrait', desc: 'Vertical page for theses & dissertations' },
  'slide-16-9': { name: 'Slide 16:9', desc: 'PowerPoint, Keynote & Google Slides' }
};

const PANEL_EN: Readonly<Record<string, { name: string; desc: string }>> = {
  single: { name: '1 Panel (A)', desc: 'Single centered frame' },
  'two-col': { name: '2 Panels (A | B)', desc: 'Side-by-side comparison' },
  'three-col': { name: '3 Panels (A | B | C)', desc: '3-step sequence' },
  'four-grid': { name: '4 Panels (2×2)', desc: 'Editorial grid A–D' }
};

interface NewFigureModalProps {
  open: boolean;
  onClose: () => void;
  isWelcome?: boolean;
}

export function NewFigureModal({ open, onClose, isWelcome = false }: NewFigureModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';

  const loadScifigDocument = useEditorStore((s) => s.loadScifigDocument);
  const currentNodeCount = useEditorStore((s) => s.doc.nodeOrder.length);
  const currentDocTitle = useEditorStore((s) => s.doc.document.title);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [tab, setTab] = useState<'blank' | 'templates'>('blank');
  const [presetId, setPresetId] = useState<string>('double-col-180');
  const [panelMode, setPanelMode] = useState<'none' | PanelTemplateId>('single');
  const [tplCat, setTplCat] = useState<'all' | ScientificTemplateCategory>('all');
  const [tplSearch, setTplSearch] = useState('');
  const [skipNextTime, setSkipNextTime] = useState(() => {
    try {
      return localStorage.getItem(SKIP_WELCOME_KEY) === '1';
    } catch {
      return false;
    }
  });
  const dialogRef = useModalA11y(open, onClose);

  if (!open) return null;

  const persistSkip = (checked: boolean) => {
    setSkipNextTime(checked);
    try {
      if (checked) localStorage.setItem(SKIP_WELCOME_KEY, '1');
      else localStorage.removeItem(SKIP_WELCOME_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleCreateBlank = () => {
    const preset = JOURNAL_PRESETS.find((p) => p.id === presetId) ?? JOURNAL_PRESETS[1]!;
    const doc = createEmptyDocument({
      title: en ? 'Figure 1' : 'Figura 1',
      unit: preset.unit,
      width: preset.width,
      height: preset.height,
      dpi: preset.dpi,
      backgroundColor: '#ffffff'
    });
    applyJournalPreset(doc, preset.id);
    if (panelMode !== 'none') {
      applyPanelTemplate(doc, panelMode);
    } else {
      doc.panels = [];
    }
    loadScifigDocument(doc);
    setStatus(
      en
        ? `New figure created (${Math.round(preset.width)}×${Math.round(preset.height)} ${preset.unit}).`
        : `Nova figura criada (${Math.round(preset.width)}×${Math.round(preset.height)} ${preset.unit}).`
    );
    onClose();
  };

  const filteredTemplates = SCIENTIFIC_TEMPLATES.filter((t) => {
    if (tplCat !== 'all' && t.category !== tplCat) return false;
    const q = tplSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      t.namePt.toLowerCase().includes(q) ||
      t.nameEn.toLowerCase().includes(q) ||
      t.descPt.toLowerCase().includes(q) ||
      t.descEn.toLowerCase().includes(q)
    );
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-figure-title"
        tabIndex={-1}
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.24)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="min-w-0">
            <h2 id="new-figure-title" className="flex items-center gap-2 truncate text-[14px] font-semibold text-slate-950 sm:text-base">
              <FilePlus2 className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <span className="truncate">
                {isWelcome
                  ? en ? 'What would you like to create?' : 'O que você quer criar?'
                  : en ? 'New figure' : 'Nova figura'}
              </span>
            </h2>
            <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
              {en
                ? 'Choose a size and panel layout, or start from a ready scientific template.'
                : 'Escolha o tamanho e os painéis, ou comece direto de um template científico pronto.'}
            </p>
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

        {/* Mode Tabs */}
        <div className="flex shrink-0 gap-1 border-b border-slate-100 bg-slate-50/70 px-5 pt-2.5">
          <button
            type="button"
            onClick={() => setTab('blank')}
            className={`sf-focus flex items-center gap-1.5 rounded-t-lg border border-b-0 px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === 'blank'
                ? 'border-slate-200 bg-white text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            {en ? 'Size & panels' : 'Tamanho e painéis'}
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`sf-focus flex items-center gap-1.5 rounded-t-lg border border-b-0 px-3.5 py-2 text-xs font-medium transition-colors ${
              tab === 'templates'
                ? 'border-slate-200 bg-white text-teal-800'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {en ? `Scientific templates (${SCIENTIFIC_TEMPLATES.length})` : `Templates prontos (${SCIENTIFIC_TEMPLATES.length})`}
          </button>
        </div>

        {/* Body */}
        <div className="sf-scroll flex-1 overflow-y-auto overscroll-contain p-5">
          {tab === 'blank' ? (
            <div className="space-y-5">
              {/* Step 1: Size preset */}
              <section>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {en ? '1. Page / journal format' : '1. Formato da prancheta'}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {JOURNAL_PRESETS.map((p, idx) => {
                    const active = presetId === p.id;
                    const isLastOdd = JOURNAL_PRESETS.length % 2 === 1 && idx === JOURNAL_PRESETS.length - 1;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPresetId(p.id)}
                        className={`sf-focus flex items-start justify-between gap-2 rounded-xl border p-3 text-left transition-colors ${
                          isLastOdd ? 'sm:col-span-2' : ''
                        } ${
                          active
                            ? 'border-teal-500 bg-teal-50/70 ring-1 ring-teal-500/30'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900">
                            {en ? JOURNAL_EN[p.id]?.name ?? p.name : p.name}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {en ? JOURNAL_EN[p.id]?.desc ?? p.description : p.description}
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 tabular-nums">
                          {Math.round(p.width)}×{Math.round(p.height)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Step 2: Panel layout */}
              <section>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {en ? '2. Panel layout' : '2. Divisão em painéis'}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <button
                    type="button"
                    onClick={() => setPanelMode('none')}
                    className={`sf-focus flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-center transition-colors ${
                      panelMode === 'none'
                        ? 'border-teal-500 bg-teal-50/70 ring-1 ring-teal-500/30'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="h-7 w-10 rounded border border-dashed border-slate-400 bg-white" />
                    <span className="text-[10px] font-semibold text-slate-800">
                      {en ? 'Blank' : 'Em branco'}
                    </span>
                  </button>
                  {PANEL_LAYOUT_TEMPLATES.map((tpl) => {
                    const active = panelMode === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setPanelMode(tpl.id)}
                        className={`sf-focus flex flex-col items-center justify-center gap-1.5 rounded-xl border p-2.5 text-center transition-colors ${
                          active
                            ? 'border-teal-500 bg-teal-50/70 ring-1 ring-teal-500/30'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className={`grid h-7 w-10 gap-0.5 ${tpl.id === 'four-grid' ? 'grid-cols-2 grid-rows-2' : tpl.id === 'three-col' ? 'grid-cols-3' : tpl.id === 'two-col' ? 'grid-cols-2' : 'grid-cols-1'}`}>
                          {Array.from({ length: tpl.count }).map((_, i) => (
                            <div key={i} className="rounded-[2px] border border-teal-500/70 bg-teal-100/70" />
                          ))}
                        </div>
                        <span className="text-[10px] font-semibold text-slate-800">
                          {en ? PANEL_EN[tpl.id]?.name ?? tpl.name : tpl.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder={en ? 'Search templates (e.g. HPLC, CRISPR, PRISMA, slide)…' : 'Buscar templates (ex.: HPLC, CRISPR, PRISMA, slide, Krebs)…'}
                className="sf-focus w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white"
              />
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {[
                  { id: 'all' as const, label: en ? `All (${SCIENTIFIC_TEMPLATES.length})` : `Todos (${SCIENTIFIC_TEMPLATES.length})` },
                  ...TEMPLATE_CATEGORIES.map((c) => ({
                    id: c.id,
                    label: en ? c.labelEn : c.labelPt
                  }))
                ].map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setTplCat(c.id)}
                    className={`sf-focus rounded-full border px-2.5 py-0.5 font-medium transition-colors ${
                      tplCat === c.id
                        ? 'border-teal-500 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      loadScifigDocument(tpl.build());
                      setStatus(
                        en
                          ? `Template “${tpl.nameEn}” loaded.`
                          : `Template “${tpl.namePt}” carregado.`
                      );
                      onClose();
                    }}
                    className="sf-focus group flex flex-col rounded-xl border border-slate-200 bg-white p-2.5 text-left transition-[border-color,box-shadow] hover:border-teal-500 hover:bg-teal-50/30 hover:shadow-sm"
                  >
                    <TemplatePreview
                      templateId={tpl.id}
                      buildDoc={tpl.build}
                      alt={en ? tpl.nameEn : tpl.namePt}
                      className="h-24 w-full group-hover:border-teal-200"
                    />
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: tpl.accent }}
                        aria-hidden="true"
                      />
                      <span className="truncate text-xs font-semibold text-slate-900">
                        {en ? tpl.nameEn : tpl.namePt}
                      </span>
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-500">
                      {en ? tpl.descEn : tpl.descPt}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          {isWelcome ? (
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 select-none">
              <input
                type="checkbox"
                checked={skipNextTime}
                onChange={(e) => persistSkip(e.target.checked)}
                className="h-3.5 w-3.5 accent-teal-700"
              />
              <span>{en ? "Don't show automatically again" : 'Não mostrar automaticamente ao abrir'}</span>
            </label>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="sf-focus rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
            >
              {en ? 'Cancel' : 'Cancelar'}
            </button>
          )}

          {tab === 'blank' && (
            <div className="flex items-center gap-2">
              {isWelcome && currentNodeCount > 0 && (
                <button
                  type="button"
                  onClick={onClose}
                  title={currentDocTitle}
                  className="sf-focus rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
                >
                  {en ? `Continue (${currentNodeCount})` : `Continuar atual (${currentNodeCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={handleCreateBlank}
                className="sf-focus flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#085952]"
              >
                <span>{en ? 'Create figure' : 'Criar figura'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
