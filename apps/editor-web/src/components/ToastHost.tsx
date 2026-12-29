import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';
import { useI18n } from '../lib/i18n.js';
import { useEditorStore } from '../store/editor-store.js';

/**
 * Lightweight, non-blocking toast notifications driven by `statusMessage`.
 * Surfaces errors, saves, copies, and imports near the user's focal area
 * instead of burying feedback inside the tiny bottom bar, with an optional
 * quick Undo shortcut when the history stack allows.
 */
export function ToastHost() {
  const { locale } = useI18n();
  const en = locale === 'en';
  const statusMessage = useEditorStore((s) => s.statusMessage);
  const undoCount = useEditorStore((s) => s.history.undoCount);
  const hasSelection = useEditorStore((s) => s.selectedNodeIds.length > 0);
  const undo = useEditorStore((s) => s.undo);

  const [visible, setVisible] = useState(false);
  const [renderedMsg, setRenderedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!statusMessage) return;
    // Skip silent initial default welcome message to avoid popping a toast on load
    if (/^(Pronto|Ready|Figura inicial)/i.test(statusMessage)) return;

    setRenderedMsg(statusMessage);
    setVisible(true);
    const isErr = /erro|error|inválid|invalid|bloqueou|blocked|não suportado|unsupported|falha|fail/i.test(statusMessage);
    const timer = setTimeout(() => setVisible(false), isErr ? 6000 : 3200);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  if (!visible || !renderedMsg) return null;

  const isError = /erro|error|inválid|invalid|bloqueou|blocked|não suportado|unsupported|falha|fail/i.test(renderedMsg);
  const isSuccess = /salvo|saved|exportad|exported|copiad|copied|importad|imported|restaurad|restored|concluíd|created|criada|duplicad/i.test(renderedMsg);
  const offerUndo = undoCount > 0 && /excluíd|deleted|remov|aplicad|layout|preset/i.test(renderedMsg);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`pointer-events-none fixed right-3 bottom-[84px] z-50 flex max-w-[min(24rem,calc(100vw-24px))] justify-end max-md:z-[35] max-md:right-3 max-md:bottom-auto max-md:left-3 max-md:max-w-none max-md:justify-center ${
        hasSelection ? 'max-md:top-[114px]' : 'max-md:top-[56px]'
      }`}
    >
      <div
        className={`sf-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-[0_12px_32px_rgba(15,23,42,0.18)] backdrop-blur-xs ${
          isError
            ? 'border-red-300 bg-red-50 text-red-950'
            : isSuccess
            ? 'border-teal-300 bg-white/95 text-slate-900'
            : 'border-slate-200 bg-white/95 text-slate-800'
        }`}
      >
        {isError ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
        ) : isSuccess ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
        )}
        <span className="min-w-0 flex-1 leading-snug">{renderedMsg}</span>
        {offerUndo && (
          <button
            type="button"
            onClick={() => {
              undo();
              setVisible(false);
            }}
            className="sf-focus flex shrink-0 items-center gap-1 rounded-md border border-teal-300 bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
          >
            <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
            {en ? 'Undo' : 'Desfazer'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setVisible(false)}
          aria-label={en ? 'Dismiss notification' : 'Fechar notificação'}
          className="sf-focus shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
