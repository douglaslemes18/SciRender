import { useEffect, useState } from 'react';
import { AlertTriangle, Keyboard, MousePointer2, RotateCcw, X } from 'lucide-react';
import { useI18n } from '../lib/i18n.js';
import {
  eventToShortcutCombo,
  formatShortcutLabel,
  formatShortcutParts,
  SHORTCUT_REGISTRY,
  shortcutsEqual,
  useShortcuts,
  type ShortcutActionId
} from '../lib/shortcuts.js';
import { useModalA11y } from '../lib/useModalA11y.js';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const GESTURES: ReadonlyArray<{ pt: string; en: string; tipPt: string; tipEn: string }> = [
  { pt: 'Ctrl + Arrastar (nó conectado)', en: 'Ctrl + Drag (linked node)', tipPt: 'Desvincula do fluxo (A → B → C vira A → C)', tipEn: 'Unlinks from flow (A → B → C becomes A → C)' },
  { pt: 'Alt + Arrastar', en: 'Alt + Drag', tipPt: 'Ignora temporariamente guias e inserção em setas', tipEn: 'Temporarily bypass snapping & arrow insertion' },
  { pt: 'Shift + Redimensionar', en: 'Shift + Resize', tipPt: 'Trava proporção (aspect ratio)', tipEn: 'Lock aspect ratio' },
  { pt: 'Duplo clique em texto', en: 'Double-click text', tipPt: 'Edição rápida direto no canvas (suporta H_{2}O e Ca^{2+})', tipEn: 'Edit inline on canvas (supports H_{2}O and Ca^{2+})' },
  { pt: 'Duplo clique na ponta da seta', en: 'Double-click arrow endpoint', tipPt: 'Despluga seta magnética do elemento', tipEn: 'Unplug magnetic arrow from element' }
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const { shortcuts, updateShortcut, resetShortcut, resetAllShortcuts } = useShortcuts();

  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [conflictMsg, setConflictMsg] = useState<string | null>(null);
  const dialogRef = useModalA11y(open, onClose, Boolean(recordingId));

  useEffect(() => {
    if (!open) {
      setRecordingId(null);
      setConflictMsg(null);
    }
  }, [open]);

  useEffect(() => {
    if (!recordingId) return;
    const onCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecordingId(null);
        setConflictMsg(null);
        return;
      }
      const combo = eventToShortcutCombo(e);
      if (!combo) return;

      const conflict = SHORTCUT_REGISTRY.find(
        (item) => item.id !== recordingId && shortcutsEqual(shortcuts[item.id], combo)
      );
      if (conflict) {
        setConflictMsg(
          en
            ? `“${formatShortcutLabel(combo, en)}” is already used by “${conflict.en}”.`
            : `“${formatShortcutLabel(combo, en)}” já está em uso por “${conflict.pt}”.`
        );
        return;
      }
      updateShortcut(recordingId, combo);
      setRecordingId(null);
      setConflictMsg(null);
    };
    window.addEventListener('keydown', onCaptureKey, true);
    return () => window.removeEventListener('keydown', onCaptureKey, true);
  }, [recordingId, shortcuts, updateShortcut, en]);

  if (!open) return null;

  const toolItems = SHORTCUT_REGISTRY.filter((i) => i.group === 'tools');
  const editItems = SHORTCUT_REGISTRY.filter((i) => i.group === 'editing');

  const renderRow = (item: (typeof SHORTCUT_REGISTRY)[number]) => {
    const combo = shortcuts[item.id];
    const isRecording = recordingId === item.id;
    const isCustom = combo !== item.defaultCombo;
    const parts = formatShortcutParts(combo, en);

    return (
      <li
        key={item.id}
        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
          isRecording
            ? 'border-teal-500 bg-teal-50'
            : 'border-slate-100 bg-slate-50/70'
        }`}
      >
        <span className="min-w-0 flex-1 text-slate-700">{en ? item.en : item.pt}</span>
        <div className="flex shrink-0 items-center gap-1">
          {isCustom && !isRecording && (
            <button
              type="button"
              onClick={() => {
                resetShortcut(item.id);
                setConflictMsg(null);
              }}
              title={en ? `Restore default (${formatShortcutLabel(item.defaultCombo)})` : `Restaurar padrão (${formatShortcutLabel(item.defaultCombo)})`}
              aria-label={en ? 'Restore default shortcut' : 'Restaurar atalho padrão'}
              className="sf-focus flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-teal-700"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setConflictMsg(null);
              setRecordingId(isRecording ? null : item.id);
            }}
            aria-pressed={isRecording}
            title={en ? 'Click to change shortcut' : 'Clique para alterar o atalho'}
            className={`sf-focus flex min-h-[26px] items-center gap-0.5 rounded-md border px-1.5 py-0.5 transition-colors ${
              isRecording
                ? 'border-teal-600 bg-teal-700 text-white'
                : 'border-slate-200 bg-white hover:border-teal-400'
            }`}
          >
            {isRecording ? (
              <span className="px-1 text-[10px] font-semibold">
                {en ? 'Press key…' : 'Pressione…'}
              </span>
            ) : (
              parts.map((k, idx) => (
                <kbd
                  key={`${k}-${idx}`}
                  className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_0_rgba(15,23,42,0.08)]"
                >
                  {k}
                </kbd>
              ))
            )}
          </button>
        </div>
      </li>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 backdrop-blur-[2px] sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        tabIndex={-1}
        className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.24)]"
      >
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2">
            <Keyboard className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
            <div className="min-w-0">
              <h2 id="shortcuts-modal-title" className="truncate text-[14px] font-semibold text-slate-950 sm:text-base">
                {en ? 'Keyboard Shortcuts (Customizable)' : 'Atalhos de Teclado (Personalizáveis)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Click any shortcut badge to record a new key combination. Changes save locally.'
                  : 'Clique em qualquer atalho para definir uma nova tecla. Tudo fica salvo neste navegador.'}
              </p>
            </div>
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

        <div className="sf-modal-body sf-scroll space-y-5 p-4 sm:p-5">
          {conflictMsg && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>{conflictMsg}</span>
            </div>
          )}

          {recordingId && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/80 px-3 py-2 text-[11px] text-teal-900">
              {en
                ? 'Press the desired key combination now (Esc cancels).'
                : 'Pressione agora a combinação de teclas desejada (Esc cancela).'}
            </div>
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Tools & Navigation' : 'Ferramentas & Navegação'}
              </h3>
              <ul className="space-y-1.5">{toolItems.map(renderRow)}</ul>
            </section>
            <section className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {en ? 'Editing & Precision' : 'Edição & Precisão'}
              </h3>
              <ul className="space-y-1.5">{editItems.map(renderRow)}</ul>
            </section>
          </div>

          <section className="space-y-2 border-t border-slate-100 pt-4">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <MousePointer2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              {en ? 'Precision Mouse Gestures' : 'Gestos de Precisão no Canvas'}
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {GESTURES.map((g) => (
                <div key={g.en} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]">
                  <div className="font-semibold text-slate-900">{en ? g.en : g.pt}</div>
                  <div className="mt-0.5 text-[10px] text-slate-500">{en ? g.tipEn : g.tipPt}</div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="sf-modal-footer justify-between bg-slate-50/70 text-[11px] text-slate-500">
          <button
            type="button"
            onClick={() => {
              resetAllShortcuts();
              setRecordingId(null);
              setConflictMsg(null);
            }}
            className="sf-focus inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium whitespace-nowrap text-slate-700 hover:bg-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {en ? 'Reset all defaults' : 'Resetar todos os atalhos'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="sf-focus min-h-9 rounded-lg bg-[#0b6e66] px-4 py-1.5 text-xs font-medium whitespace-nowrap text-white hover:bg-[#085952]"
          >
            {en ? 'Done' : 'Entendi'}
          </button>
        </div>
      </div>
    </div>
  );
}
