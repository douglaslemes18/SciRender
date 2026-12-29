import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileCheck2,
  Wrench,
  X,
  XCircle
} from 'lucide-react';
import { runPublicationPreflight } from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface CaptionPreflightModalProps {
  open: boolean;
  onClose: () => void;
}

type CaptionFormat = 'pt' | 'en' | 'latex-pt' | 'latex-en';

export function CaptionPreflightModal({ open, onClose }: CaptionPreflightModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const doc = useEditorStore((s) => s.doc);
  const updateDocumentMeta = useEditorStore((s) => s.updateDocumentMeta);
  const updateNode = useEditorStore((s) => s.updateNode);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [format, setFormat] = useState<CaptionFormat>(en ? 'en' : 'pt');
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => runPublicationPreflight(doc), [doc]);

  if (!open) return null;

  const activeCaption =
    format === 'pt'
      ? report.captionPt
      : format === 'en'
      ? report.captionEn
      : format === 'latex-pt'
      ? report.captionLatexPt
      : report.captionLatexEn;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCaption);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus(en ? 'Clipboard copy blocked.' : 'Cópia bloqueada pelo navegador.');
    }
  };

  const applyQuickFix = (fix: 'bump-small-fonts' | 'bump-dpi') => {
    if (fix === 'bump-dpi') {
      updateDocumentMeta({ dpi: 300 });
      setStatus(en ? 'Resolution bumped to 300 DPI.' : 'Resolução ajustada para 300 DPI.');
      return;
    }
    for (const id of report.smallTextNodeIds) {
      updateNode(
        id,
        (n) => {
          if (n.type === 'text' && n.fontSizePt < 6) n.fontSizePt = 6;
        },
        'Ajustar fonte mínima (6 pt)'
      );
    }
    setStatus(
      en
        ? `Raised ${report.smallTextNodeIds.length} label(s) to 6 pt minimum.`
        : `${report.smallTextNodeIds.length} rótulo(s) ajustado(s) para o mínimo de 6 pt.`
    );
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
        aria-labelledby="preflight-modal-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="preflight-modal-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'Journal Preflight & Auto-Caption' : 'Preflight Editorial & Legenda Automática'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Automated checks for Nature, Cell, Elsevier & ACS plus ready-to-paste manuscript caption.'
                  : 'Verificação automática (Nature, Cell, Elsevier e ACS) e legenda pronta para o artigo.'}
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
        <div className="sf-scroll flex-1 space-y-5 overflow-y-auto p-5">
          {/* Checklist */}
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <ClipboardCheck className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              <span>{en ? 'Submission Checklist' : 'Checklist de Submissão'}</span>
            </div>
            <div className="space-y-2">
              {report.checks.map((c) => {
                const Icon =
                  c.severity === 'pass'
                    ? CheckCircle2
                    : c.severity === 'warn'
                    ? AlertTriangle
                    : XCircle;
                const tone =
                  c.severity === 'pass'
                    ? 'border-emerald-200/70 bg-emerald-50/40'
                    : c.severity === 'warn'
                    ? 'border-amber-200/80 bg-amber-50/50'
                    : 'border-red-200 bg-red-50/50';
                const iconCls =
                  c.severity === 'pass'
                    ? 'text-emerald-600'
                    : c.severity === 'warn'
                    ? 'text-amber-600'
                    : 'text-red-600';
                return (
                  <div key={c.id} className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${tone}`}>
                    <div className="flex min-w-0 items-start gap-2.5">
                      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconCls}`} aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900">
                          {en ? c.titleEn : c.titlePt}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          {en ? c.detailEn : c.detailPt}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {c.fixAction && (
                        <button
                          type="button"
                          onClick={() => applyQuickFix(c.fixAction!)}
                          className="sf-focus inline-flex items-center gap-1 rounded-lg bg-[#0b6e66] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#085952]"
                        >
                          <Wrench className="h-3 w-3" aria-hidden="true" />
                          {en ? 'Fix' : 'Corrigir'}
                        </button>
                      )}
                      {c.affectedNodeIds && c.affectedNodeIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelection(c.affectedNodeIds!);
                            onClose();
                          }}
                          className="sf-focus rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
                        >
                          {en ? 'Select' : 'Selecionar'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Auto-Caption */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Auto-Generated Figure Caption' : 'Legenda Gerada Automaticamente'}
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    { id: 'pt', label: 'PT' },
                    { id: 'en', label: 'EN' },
                    { id: 'latex-pt', label: 'LaTeX PT' },
                    { id: 'latex-en', label: 'LaTeX EN' }
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={format === tab.id}
                    onClick={() => setFormat(tab.id)}
                    className={`sf-focus rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      format === tab.id
                        ? 'bg-white text-teal-800 shadow-xs ring-1 ring-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 select-all">
              {activeCaption}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="sf-focus inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 text-xs font-semibold text-white hover:bg-[#085952]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? (en ? 'Copied!' : 'Copiado!') : en ? 'Copy caption' : 'Copiar legenda'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
