import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  GitBranch,
  Plus,
  X
} from 'lucide-react';
import {
  FLOW_PRESET_SAMPLES,
  FLOW_THEMES,
  parseFlowStepsText,
  renderFlowPreviewSvg,
  type FlowLayoutMode,
  type FlowThemeId,
  type ProtocolFlowSpec
} from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface FlowWizardModalProps {
  open: boolean;
  onClose: () => void;
}

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: FlowLayoutMode;
  labelPt: string;
  labelEn: string;
  Icon: typeof ArrowRight;
}> = [
  { id: 'horizontal', labelPt: 'Horizontal', labelEn: 'Horizontal', Icon: ArrowRight },
  { id: 'snake', labelPt: '2 linhas (Serpente)', labelEn: '2-row Snake', Icon: GitBranch },
  { id: 'vertical', labelPt: 'Vertical', labelEn: 'Vertical', Icon: ArrowDown }
];

export function FlowWizardModal({ open, onClose }: FlowWizardModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const insertProtocolFlowchart = useEditorStore((s) => s.insertProtocolFlowchart);

  const initialPreset = FLOW_PRESET_SAMPLES[0]!;
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [text, setText] = useState<string>(initialPreset.text);
  const [layout, setLayout] = useState<FlowLayoutMode>(initialPreset.layout);
  const [theme, setTheme] = useState<FlowThemeId>(initialPreset.theme);
  const [numbered, setNumbered] = useState(true);
  const [showSubtitles, setShowSubtitles] = useState(true);

  const steps = useMemo(() => parseFlowStepsText(text), [text]);

  const previewSpec = useMemo<ProtocolFlowSpec>(
    () => ({
      steps,
      layout,
      theme,
      numbered,
      showSubtitles,
      boxWidth: layout === 'vertical' ? 200 : steps.length >= 5 && layout === 'horizontal' ? 110 : 126,
      boxHeight: showSubtitles ? 54 : 38,
      gapX: 28,
      gapY: 28,
      originX: 16,
      originY: 18
    }),
    [steps, layout, theme, numbered, showSubtitles]
  );

  const previewSvg = useMemo(() => renderFlowPreviewSvg(previewSpec), [previewSpec]);
  const previewUri = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg)}`,
    [previewSvg]
  );

  if (!open) return null;

  const applyPreset = (id: string) => {
    const found = FLOW_PRESET_SAMPLES.find((p) => p.id === id);
    if (!found) return;
    setActivePresetId(found.id);
    setText(found.text);
    setLayout(found.layout);
    setTheme(found.theme);
  };

  const handleInsert = () => {
    if (steps.length === 0) return;
    insertProtocolFlowchart({
      steps,
      layout,
      theme,
      numbered,
      showSubtitles
    });
    onClose();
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
        aria-labelledby="flow-wizard-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <GitBranch className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="flow-wizard-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Text-to-Protocol Flowchart Wizard' : 'Assistente de Fluxograma de Protocolo'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Write steps → creates editable cards, numbered badges, and magnetic arrows that stay linked when moved.'
                  : 'Digite as etapas → cria cartões editáveis, selos numerados e setas magnéticas que acompanham ao arrastar.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Presets (single scrollable row on mobile) */}
        <div className="sf-modal-chips">
          <span className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {en ? 'Presets:' : 'Modelos:'}
          </span>
          {FLOW_PRESET_SAMPLES.map((p) => {
            const active = activePresetId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={`sf-focus rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'border-teal-600 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:text-teal-800'
                }`}
              >
                {en ? p.nameEn : p.namePt}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="sf-modal-body grid grid-cols-1 md:grid-cols-[minmax(320px,380px)_1fr] md:overflow-hidden">
          {/* Controls */}
          <div className="sf-scroll space-y-4 border-b border-slate-200 p-4 md:overflow-y-auto md:border-r md:border-b-0">
            <div>
              <label htmlFor="flow-steps-textarea" className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Protocol steps (one per line or “→”)' : 'Etapas do protocolo (uma por linha ou “→”)'}
              </label>
              <textarea
                id="flow-steps-textarea"
                rows={7}
                value={text}
                onChange={(e) => {
                  setActivePresetId('');
                  setText(e.target.value);
                }}
                placeholder={
                  en
                    ? 'Sample | Blood in EDTA\nExtraction | Organic solvent\nAnalysis | HPLC-UV 254 nm'
                    : 'Amostra | Sangue em EDTA\nExtração | Solvente orgânico\nAnálise | HPLC-UV 254 nm'
                }
                className="sf-focus w-full resize-y rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:bg-white"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                {en
                  ? 'Use “Title | Subtitle” for detail text and H_{2}O / Ca^{2+} notation.'
                  : 'Use “Título | Subtítulo” para detalhes e notação científica H_{2}O / Ca^{2+}.'}
              </p>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Layout' : 'Disposição'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {LAYOUT_OPTIONS.map(({ id, labelPt, labelEn, Icon }) => {
                  const active = layout === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLayout(id)}
                      className={`sf-focus flex flex-col items-center gap-1 rounded-xl border px-2 py-2 text-[10px] font-medium transition-colors ${
                        active
                          ? 'border-teal-600 bg-teal-50/80 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="truncate">{en ? labelEn : labelPt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Color theme' : 'Tema visual'}
              </div>
              <div className="space-y-1.5">
                {(Object.keys(FLOW_THEMES) as FlowThemeId[]).map((tid) => {
                  const pal = FLOW_THEMES[tid];
                  const active = theme === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTheme(tid)}
                      className={`sf-focus flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-medium ${
                        active
                          ? 'border-teal-600 bg-teal-50/70 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-teal-400'
                      }`}
                    >
                      <span>{en ? pal.nameEn : pal.namePt}</span>
                      <span className="flex -space-x-1">
                        {pal.badgeFills.slice(0, 4).map((hex) => (
                          <span key={hex} className="h-3 w-3 rounded-full ring-1 ring-white" style={{ backgroundColor: hex }} />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-[11px] text-slate-700">
              <label className="flex cursor-pointer items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={numbered}
                  onChange={(e) => setNumbered(e.target.checked)}
                  className="h-3.5 w-3.5 accent-teal-700"
                />
                <span>{en ? 'Numbered badges (1, 2, 3…)' : 'Selos numerados (1, 2, 3…)'}</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 select-none">
                <input
                  type="checkbox"
                  checked={showSubtitles}
                  onChange={(e) => setShowSubtitles(e.target.checked)}
                  className="h-3.5 w-3.5 accent-teal-700"
                />
                <span>{en ? 'Show subtitles' : 'Mostrar subtítulos'}</span>
              </label>
            </div>
          </div>

          {/* Live Preview */}
          <div className="flex flex-col items-center justify-center gap-4 bg-[#eef2f5] p-5">
            <div className="sf-paper-preview flex w-full max-w-[540px] items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_12px_32px_rgba(15,23,42,0.10)]">
              <img
                src={previewUri}
                alt={en ? 'Protocol flowchart preview' : 'Prévia do fluxograma'}
                className="max-h-[340px] w-full object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 tabular-nums">
                {steps.length} {en ? 'steps' : 'etapas'} · {Math.max(0, steps.length - 1)}{' '}
                {en ? 'magnetic arrows' : 'setas magnéticas'}
              </span>
            </div>

            <p className="max-w-md text-center text-[11px] text-slate-500">
              {en
                ? 'Every box, label, and arrow is inserted as an editable native canvas object — drag any step and its arrows follow automatically.'
                : 'Cada caixa, texto e seta entra como objeto nativo editável — arraste qualquer etapa e as setas acompanham automaticamente.'}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="sf-modal-footer bg-white">
          <button
            type="button"
            onClick={onClose}
            className="sf-focus inline-flex min-h-9 items-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-50"
          >
            {en ? 'Cancel' : 'Cancelar'}
          </button>
          <button
            type="button"
            onClick={handleInsert}
            disabled={steps.length === 0}
            className="sf-focus inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-xs hover:bg-[#085952] disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">{en ? 'Generate' : 'Gerar fluxograma'}</span>
            <span className="hidden sm:inline">{en ? 'Generate flowchart on canvas' : 'Gerar fluxograma na figura'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
