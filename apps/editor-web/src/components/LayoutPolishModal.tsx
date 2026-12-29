import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Sparkles,
  Wand2,
  X
} from 'lucide-react';
import { analyzeLayout, autoPolishLayout } from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface LayoutPolishModalProps {
  open: boolean;
  onClose: () => void;
}

export function LayoutPolishModal({ open, onClose }: LayoutPolishModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const doc = useEditorStore((s) => s.doc);
  const applySceneSnapshot = useEditorStore((s) => s.applySceneSnapshot);
  const setSelection = useEditorStore((s) => s.setSelection);
  const [lastChanges, setLastChanges] = useState<string[] | null>(null);

  const report = useMemo(() => analyzeLayout(doc), [doc]);

  if (!open) return null;

  const handleAutoPolish = () => {
    const res = autoPolishLayout(doc);
    if (res.fixCount === 0) return;
    applySceneSnapshot(
      res.doc,
      en ? 'Auto-polish layout' : 'Polir layout automático',
      en
        ? `Layout polished (${res.changesEn.join(', ')}). Undo with Ctrl+Z.`
        : `Layout polido (${res.changesPt.join(', ')}). Desfaça com Ctrl+Z.`
    );
    setLastChanges(en ? res.changesEn : res.changesPt);
  };

  const scoreTone =
    report.score >= 90
      ? 'bg-teal-50 text-teal-800 ring-teal-200'
      : report.score >= 70
      ? 'bg-amber-50 text-amber-800 ring-amber-200'
      : 'bg-red-50 text-red-800 ring-red-200';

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
        aria-labelledby="polish-modal-title"
        tabIndex={-1}
        className="flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="polish-modal-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Polish Layout — Visual Reviewer' : 'Polir Layout — Revisor Visual'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Instant local review (0 MB download) · Undoable with Ctrl+Z'
                  : 'Análise local instantânea (0 MB de download) · Desfazível com Ctrl+Z'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ring-1 ${scoreTone}`}>
              {report.score}/100
            </span>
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

        {/* Body */}
        <div className="sf-scroll flex-1 space-y-3 overflow-y-auto p-5">
          {lastChanges && lastChanges.length > 0 && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900">
              <div className="font-semibold">
                {en ? 'Applied automatic fixes:' : 'Correções aplicadas:'}
              </div>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                {lastChanges.map((ch) => (
                  <li key={ch}>{ch}</li>
                ))}
              </ul>
            </div>
          )}

          {report.issues.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-8 text-center">
              <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden="true" />
              <div className="mt-2 text-sm font-semibold text-emerald-950">
                {en ? 'Clean, publication-ready layout!' : 'Layout limpo e equilibrado!'}
              </div>
              <p className="mt-1 text-xs text-emerald-800/80">
                {en
                  ? 'No overlaps, misalignments, crossing arrows, or stroke inconsistencies found.'
                  : 'Nenhuma sobreposição, desalinhamento, seta cruzando ou traço inconsistente encontrado.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {report.issues.map((issue) => {
                const isWarn = issue.severity === 'warn';
                const Icon = isWarn ? AlertTriangle : Info;
                return (
                  <div
                    key={issue.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                      isWarn ? 'border-amber-200 bg-amber-50/50' : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${isWarn ? 'text-amber-600' : 'text-teal-700'}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900">
                          {en ? issue.titleEn : issue.titlePt}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {en ? issue.detailEn : issue.detailPt}
                        </p>
                      </div>
                    </div>
                    {issue.nodeIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelection(issue.nodeIds);
                          onClose();
                        }}
                        className="sf-focus shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
                      >
                        {en ? 'Select' : 'Ver'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="sf-focus rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Close' : 'Fechar'}
          </button>
          <button
            type="button"
            disabled={report.issues.length === 0}
            onClick={handleAutoPolish}
            className="sf-focus inline-flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#085952] disabled:opacity-45"
          >
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
            {en ? 'Auto-fix all' : 'Corrigir automaticamente'}
          </button>
        </div>
      </div>
    </div>
  );
}
