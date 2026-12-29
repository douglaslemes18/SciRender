import { Keyboard, MousePointer2, X } from 'lucide-react';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutItem {
  keys: string[];
  pt: string;
  en: string;
}

const GROUPS: ReadonlyArray<{ titlePt: string; titleEn: string; items: readonly ShortcutItem[] }> = [
  {
    titlePt: 'Ferramentas & Navegação',
    titleEn: 'Tools & Navigation',
    items: [
      { keys: ['V'], pt: 'Selecionar e mover', en: 'Select and move' },
      { keys: ['H'], pt: 'Mover canvas (Pan)', en: 'Pan canvas' },
      { keys: ['T'], pt: 'Ferramenta de texto científico', en: 'Scientific text tool' },
      { keys: ['Espaço'], pt: 'Segurar para mover o canvas', en: 'Hold to pan canvas' },
      { keys: ['Esc'], pt: 'Sair da ferramenta / fechar janela', en: 'Exit active tool / close dialog' },
      { keys: ['Ctrl', '0'], pt: 'Ajustar prancheta à tela', en: 'Fit artboard to screen' },
      { keys: ['Ctrl', '1'], pt: 'Zoom real 100%', en: 'Actual size 100%' },
      { keys: ['?'], pt: 'Abrir este guia de atalhos', en: 'Open this shortcuts guide' }
    ]
  },
  {
    titlePt: 'Edição & Precisão',
    titleEn: 'Editing & Precision',
    items: [
      { keys: ['Ctrl', 'Z'], pt: 'Desfazer', en: 'Undo' },
      { keys: ['Ctrl', 'Y'], pt: 'Refazer (ou Ctrl+Shift+Z)', en: 'Redo (or Ctrl+Shift+Z)' },
      { keys: ['Ctrl', 'S'], pt: 'Salvar localmente agora', en: 'Save locally now' },
      { keys: ['Ctrl', 'A'], pt: 'Selecionar todos os elementos', en: 'Select all elements' },
      { keys: ['Ctrl', 'C'], pt: 'Copiar elementos ou setas', en: 'Copy elements or arrows' },
      { keys: ['Ctrl', 'V'], pt: 'Colar elementos, imagem ou SVG', en: 'Paste elements, image, or SVG' },
      { keys: ['Ctrl', 'D'], pt: 'Duplicar seleção', en: 'Duplicate selection' },
      { keys: ['Ctrl', 'G'], pt: 'Agrupar selecionados', en: 'Group selected' },
      { keys: ['Ctrl', 'Shift', 'G'], pt: 'Desagrupar', en: 'Ungroup' },
      { keys: ['Setas'], pt: 'Mover 2 px (Shift = 10 px)', en: 'Nudge 2 px (Shift = 10 px)' },
      { keys: ['['], pt: 'Enviar camada para trás', en: 'Send layer backward' },
      { keys: [']'], pt: 'Trazer camada para frente', en: 'Bring layer forward' },
      { keys: ['Delete'], pt: 'Excluir seleção', en: 'Delete selection' }
    ]
  }
];

const GESTURES: ReadonlyArray<{ pt: string; en: string; tipPt: string; tipEn: string }> = [
  { pt: 'Alt + Arrastar', en: 'Alt + Drag', tipPt: 'Ignora temporariamente guias e snapping', tipEn: 'Temporarily bypass smart snapping guides' },
  { pt: 'Shift + Redimensionar', en: 'Shift + Resize', tipPt: 'Trava proporção (aspect ratio)', tipEn: 'Lock aspect ratio' },
  { pt: 'Duplo clique em texto', en: 'Double-click text', tipPt: 'Edição rápida direto no canvas (suporta H_{2}O e Ca^{2+})', tipEn: 'Edit inline on canvas (supports H_{2}O and Ca^{2+})' },
  { pt: 'Duplo clique na ponta da seta', en: 'Double-click arrow endpoint', tipPt: 'Despluga seta magnética do elemento', tipEn: 'Unplug magnetic arrow from element' },
  { pt: 'Arrastar ícone da Biblioteca', en: 'Drag icon from Library', tipPt: 'Solte na posição exata do canvas', tipEn: 'Drop at exact canvas position' }
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  if (!open) return null;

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
        aria-labelledby="shortcuts-modal-title"
        tabIndex={-1}
        className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.24)]"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <div>
              <h2 id="shortcuts-modal-title" className="text-base font-semibold text-slate-950">
                {en ? 'Keyboard Shortcuts & Quick Guide' : 'Atalhos de Teclado e Guia Rápido'}
              </h2>
              <p className="text-[11px] text-slate-500">
                {en ? 'Tip: press Esc anytime to exit tools or close dialogs.' : 'Dica: pressione Esc para sair de ferramentas ou fechar janelas.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="sf-scroll flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          <div className="grid gap-5 md:grid-cols-2">
            {GROUPS.map((grp) => (
              <section key={grp.titleEn} className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {en ? grp.titleEn : grp.titlePt}
                </h3>
                <ul className="space-y-1.5">
                  {grp.items.map((item) => (
                    <li
                      key={item.en}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-slate-700">{en ? item.en : item.pt}</span>
                      <span className="flex shrink-0 items-center gap-0.5">
                        {item.keys.map((k) => (
                          <kbd
                            key={k}
                            className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800 shadow-[0_1px_0_rgba(15,23,42,0.08)]"
                          >
                            {k}
                          </kbd>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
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

        <div className="flex shrink-0 items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] text-slate-500">
          <span>
            {en ? 'On macOS, use Cmd (⌘) instead of Ctrl.' : 'No macOS, use Cmd (⌘) no lugar de Ctrl.'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="sf-focus rounded-lg bg-[#0b6e66] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#085952]"
          >
            {en ? 'Got it' : 'Entendi'}
          </button>
        </div>
      </div>
    </div>
  );
}
