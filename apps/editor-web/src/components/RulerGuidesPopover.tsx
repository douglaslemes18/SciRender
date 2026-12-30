import { useEffect, useRef, useState } from 'react';
import { Crosshair, Plus, Save, Trash2, Undo2, X } from 'lucide-react';
import {
  GUIDE_PRESETS,
  deleteCustomGuideLayout,
  generatePresetGuides,
  loadSavedGuideLayouts,
  materializeRatioGuides,
  saveCustomGuideLayout,
  type GuidePresetId,
  type SavedGuideLayout,
  type WorldGuide
} from '../lib/guide-presets.js';

interface RulerGuidesPopoverProps {
  open: boolean;
  en: boolean;
  boardW: number;
  boardH: number;
  currentGuides: ReadonlyArray<{ id: string; axis: 'x' | 'y'; position: number }>;
  onApplyGuides: (guides: WorldGuide[], mode: 'replace' | 'add') => void;
  onAddPaperCenterGuide: (axis: 'x' | 'y' | 'both') => void;
  onUndoGuides: () => void;
  canUndoGuides: boolean;
  onClearGuides: () => void;
  onClose: () => void;
  ignoreRef?: React.RefObject<HTMLElement | null>;
}

export function RulerGuidesPopover({
  open,
  en,
  boardW,
  boardH,
  currentGuides,
  onApplyGuides,
  onAddPaperCenterGuide,
  onUndoGuides,
  canUndoGuides,
  onClearGuides,
  onClose,
  ignoreRef
}: RulerGuidesPopoverProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [marginPct, setMarginPct] = useState(5);
  const [gutterPct, setGutterPct] = useState(3);
  const [applyMode, setApplyMode] = useState<'replace' | 'add'>('replace');
  const [saveName, setSaveName] = useState('');
  const [savedLayouts, setSavedLayouts] = useState<SavedGuideLayout[]>([]);

  useEffect(() => {
    if (!open) return;
    setSavedLayouts(loadSavedGuideLayouts());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (ref.current && ref.current.contains(target)) return;
      if (ignoreRef?.current && ignoreRef.current.contains(target)) return;
      onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleApplyPreset = (presetId: GuidePresetId) => {
    const guides = generatePresetGuides(presetId, boardW, boardH, { marginPct, gutterPct });
    onApplyGuides(guides, applyMode);
  };

  const handleSaveCurrent = () => {
    if (!saveName.trim() || currentGuides.length === 0) return;
    const next = saveCustomGuideLayout(saveName, currentGuides, boardW, boardH);
    setSavedLayouts(next);
    setSaveName('');
  };

  const handleDeleteSaved = (id: string) => {
    setSavedLayouts(deleteCustomGuideLayout(id));
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={en ? 'Ruler & guide layouts' : 'Layouts de régua e guias'}
      onPointerDown={(e) => e.stopPropagation()}
      className="sf-scroll absolute top-7 left-7 z-40 max-h-[min(520px,calc(100%-48px))] w-[280px] overflow-y-auto rounded-xl border border-slate-200 bg-white/98 p-3 text-[11px] text-slate-800 shadow-[0_14px_38px_rgba(15,23,42,0.18)] backdrop-blur-xs"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900">
          {en ? 'Ruler & Guides' : 'Régua & Guias'}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={en ? 'Close' : 'Fechar'}
          className="sf-focus flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Always-visible Undo / Clear actions (no scrolling required!) */}
      {(canUndoGuides || currentGuides.length > 0) && (
        <div className="mb-2.5 flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndoGuides}
            onClick={onUndoGuides}
            className="sf-focus inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900 disabled:opacity-40"
          >
            <Undo2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>{en ? 'Undo' : 'Desfazer'}</span>
          </button>
          <button
            type="button"
            disabled={currentGuides.length === 0}
            onClick={onClearGuides}
            className="sf-focus inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50/70 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {en
                ? `Clear (${currentGuides.length})`
                : `Apagar (${currentGuides.length})`}
            </span>
          </button>
        </div>
      )}

      {/* Quick center on chosen paper */}
      <div className="mb-2.5 space-y-1">
        <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
          {en ? 'Center on paper (50%)' : 'Centralizar no papel (50%)'}
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => onAddPaperCenterGuide('x')}
            className="sf-focus rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900"
          >
            {en ? 'Center X' : 'Centro X'}
          </button>
          <button
            type="button"
            onClick={() => onAddPaperCenterGuide('y')}
            className="sf-focus rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-900"
          >
            {en ? 'Center Y' : 'Centro Y'}
          </button>
          <button
            type="button"
            onClick={() => onAddPaperCenterGuide('both')}
            className="sf-focus inline-flex items-center justify-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2 py-1 text-[10px] font-semibold text-teal-900 hover:bg-teal-100"
          >
            <Crosshair className="h-3 w-3 shrink-0" aria-hidden="true" />
            {en ? 'Both' : 'Ambos'}
          </button>
        </div>
      </div>

      {/* Spacing controls + replace/add mode */}
      <div className="mb-2.5 grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2">
        <label className="flex flex-col gap-0.5 text-[9.5px] font-semibold text-slate-600">
          <span>{en ? 'Margin (%)' : 'Margem (%)'}</span>
          <input
            type="number"
            min={0}
            max={25}
            step={1}
            value={marginPct}
            onChange={(e) => setMarginPct(Math.max(0, Math.min(25, Number(e.target.value) || 0)))}
            className="sf-focus h-6 rounded border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-900 tabular-nums"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-[9.5px] font-semibold text-slate-600">
          <span>{en ? 'Gutter (%)' : 'Espaçamento (%)'}</span>
          <input
            type="number"
            min={0}
            max={15}
            step={0.5}
            value={gutterPct}
            onChange={(e) => setGutterPct(Math.max(0, Math.min(15, Number(e.target.value) || 0)))}
            className="sf-focus h-6 rounded border border-slate-200 bg-white px-1.5 text-[10px] font-semibold text-slate-900 tabular-nums"
          />
        </label>
        <div className="col-span-2 flex items-center gap-1 pt-0.5">
          <button
            type="button"
            aria-pressed={applyMode === 'replace'}
            onClick={() => setApplyMode('replace')}
            className={`sf-focus flex-1 rounded py-0.5 text-[9.5px] font-semibold ${
              applyMode === 'replace' ? 'bg-teal-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
            }`}
          >
            {en ? 'Replace guides' : 'Substituir guias'}
          </button>
          <button
            type="button"
            aria-pressed={applyMode === 'add'}
            onClick={() => setApplyMode('add')}
            className={`sf-focus flex-1 rounded py-0.5 text-[9.5px] font-semibold ${
              applyMode === 'add' ? 'bg-teal-600 text-white' : 'bg-white text-slate-600 border border-slate-200'
            }`}
          >
            {en ? 'Add to current' : 'Adicionar'}
          </button>
        </div>
      </div>

      {/* Built-in layouts */}
      <div className="mb-2.5 space-y-1">
        <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
          {en ? 'Preset layouts' : 'Layouts prontos'}
        </div>
        <div className="space-y-1">
          {GUIDE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleApplyPreset(p.id)}
              className="sf-focus flex w-full flex-col items-start rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left transition-colors hover:border-teal-400 hover:bg-teal-50/50"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="truncate text-[10.5px] font-semibold text-slate-900">
                  {en ? p.nameEn : p.namePt}
                </span>
                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-semibold text-slate-600">
                  {en ? p.levelEn : p.levelPt}
                </span>
              </div>
              <span className="text-[9.5px] text-slate-500">{en ? p.descEn : p.descPt}</span>
            </button>
          ))}
        </div>
      </div>

      {/* User custom saved layouts */}
      <div className="space-y-1.5 border-t border-slate-100 pt-2">
        <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
          {en ? 'My saved layouts' : 'Meus layouts'}
        </div>
        <div className="flex items-center gap-1">
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            maxLength={40}
            disabled={currentGuides.length === 0}
            placeholder={
              currentGuides.length === 0
                ? en ? 'Add a guide first…' : 'Crie uma guia antes…'
                : en ? 'Layout name…' : 'Nome do layout…'
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSaveCurrent();
            }}
            className="sf-focus h-7 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-[10px] text-slate-900 placeholder:text-slate-400 disabled:bg-slate-50"
          />
          <button
            type="button"
            disabled={!saveName.trim() || currentGuides.length === 0}
            onClick={handleSaveCurrent}
            title={en ? 'Save current guides as a reusable preset' : 'Salvar guias atuais como layout reutilizável'}
            className="sf-focus inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[#0b6e66] px-2 text-[10px] font-semibold text-white hover:bg-[#085952] disabled:opacity-40"
          >
            <Save className="h-3 w-3" aria-hidden="true" />
            <span>{en ? 'Save' : 'Salvar'}</span>
          </button>
        </div>

        {savedLayouts.length > 0 && (
          <div className="space-y-1 pt-0.5">
            {savedLayouts.map((sl) => (
              <div
                key={sl.id}
                className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/70 px-2 py-1"
              >
                <button
                  type="button"
                  onClick={() =>
                    onApplyGuides(materializeRatioGuides(sl.guides, boardW, boardH), applyMode)
                  }
                  className="sf-focus flex min-w-0 flex-1 items-center gap-1.5 text-left text-[10px] font-semibold text-slate-800 hover:text-teal-800"
                >
                  <Plus className="h-3 w-3 shrink-0 text-teal-600" aria-hidden="true" />
                  <span className="truncate">{sl.name}</span>
                  <span className="ml-auto shrink-0 text-[9px] font-normal text-slate-500">
                    {sl.guides.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSaved(sl.id)}
                  aria-label={en ? `Delete ${sl.name}` : `Excluir ${sl.name}`}
                  className="sf-focus flex h-5 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
