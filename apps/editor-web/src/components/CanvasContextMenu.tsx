import { useEffect } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Clipboard,
  Copy,
  CopyPlus,
  FlipHorizontal2,
  FlipVertical2,
  Group,
  Lock,
  Maximize2,
  PlusCircle,
  RefreshCw,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Unlink2,
  Wand2
} from 'lucide-react';
import type { ConnectorNode } from '@scifig/editor-core';
import { useI18n } from '../lib/i18n.js';
import { formatShortcutLabel, useShortcuts } from '../lib/shortcuts.js';
import { useEditorStore } from '../store/editor-store.js';

export interface ContextMenuState {
  screenX: number;
  screenY: number;
  worldX: number;
  worldY: number;
  targetNodeId: string | null;
}

interface CanvasContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

export function CanvasContextMenu({ menu, onClose }: CanvasContextMenuProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const { shortcuts } = useShortcuts();

  const doc = useEditorStore((s) => s.doc);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const clipboardCount = useEditorStore((s) => s.clipboardNodes.length);
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected);
  const copySelected = useEditorStore((s) => s.copySelected);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const moveNodeOrder = useEditorStore((s) => s.moveNodeOrder);
  const groupSelected = useEditorStore((s) => s.groupSelected);
  const ungroupSelected = useEditorStore((s) => s.ungroupSelected);
  const toggleNodeLock = useEditorStore((s) => s.toggleNodeLock);
  const toggleNodeSizeLock = useEditorStore((s) => s.toggleNodeSizeLock);
  const setEditingAnchorsNodeId = useEditorStore((s) => s.setEditingAnchorsNodeId);
  const replicateCustomAnchors = useEditorStore((s) => s.replicateCustomAnchors);
  const updateNode = useEditorStore((s) => s.updateNode);
  const flipConnectorDirection = useEditorStore((s) => s.flipConnectorDirection);
  const selectAll = useEditorStore((s) => s.selectAll);
  const addText = useEditorStore((s) => s.addText);

  useEffect(() => {
    if (!menu) return;
    const onDown = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const node = menu.targetNodeId ? doc.nodes[menu.targetNodeId] : null;
  const left = Math.min(window.innerWidth - 224, Math.max(8, menu.screenX));
  const top = Math.min(Math.max(8, window.innerHeight - 360), Math.max(8, menu.screenY));

  const item = (
    label: string,
    Icon: typeof Copy,
    onClick: () => void,
    opts?: { shortcut?: string; danger?: boolean; disabled?: boolean }
  ) => (
    <button
      key={label}
      type="button"
      role="menuitem"
      disabled={opts?.disabled}
      onClick={() => {
        onClose();
        onClick();
      }}
      className={`sf-focus flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors disabled:opacity-35 ${
        opts?.danger
          ? 'text-red-600 hover:bg-red-50'
          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {opts?.shortcut && (
        <span className="shrink-0 font-mono text-[9px] text-slate-400">{opts.shortcut}</span>
      )}
    </button>
  );

  return (
    <div
      role="menu"
      style={{ left, top }}
      onMouseDown={(e) => e.stopPropagation()}
      className="sf-scroll fixed z-50 max-h-[calc(100dvh-16px)] w-52 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_14px_40px_rgba(15,23,42,0.22)]"
    >
      {node ? (
        <>
          {item(en ? 'Duplicate' : 'Duplicar', CopyPlus, duplicateSelected, { shortcut: formatShortcutLabel(shortcuts.duplicate) })}
          {item(en ? 'Copy' : 'Copiar', Copy, copySelected, { shortcut: formatShortcutLabel(shortcuts.copy) })}
          {item(en ? 'Paste' : 'Colar', Clipboard, pasteClipboard, {
            shortcut: formatShortcutLabel(shortcuts.paste),
            disabled: clipboardCount === 0
          })}
          <div className="my-1 h-px bg-slate-100" />
          {item(en ? 'Bring to front' : 'Trazer para frente', ArrowUp, () => moveNodeOrder(node.id, 'front'))}
          {item(en ? 'Bring forward' : 'Avançar um nível', ArrowUp, () => moveNodeOrder(node.id, 'up'), { shortcut: formatShortcutLabel(shortcuts.bringForward) })}
          {item(en ? 'Send backward' : 'Recuar um nível', ArrowDown, () => moveNodeOrder(node.id, 'down'), { shortcut: formatShortcutLabel(shortcuts.sendBackward) })}
          {item(en ? 'Send to back' : 'Enviar para trás', ArrowDown, () => moveNodeOrder(node.id, 'back'))}
          <div className="my-1 h-px bg-slate-100" />
          {selectedNodeIds.length > 1 &&
            item(en ? 'Group selection' : 'Agrupar seleção', Group, groupSelected, { shortcut: formatShortcutLabel(shortcuts.group) })}
          {(node.type === 'icon' || node.type === 'shape') && (
            <>
              {item(
                en ? 'Replace item (keep arrows)' : 'Substituir item (manter setas)',
                RefreshCw,
                () => {
                  window.dispatchEvent(
                    new CustomEvent('scirender:open-replace-item', { detail: { nodeId: node.id } })
                  );
                }
              )}
              {item(en ? 'Generate new SVG here (AI)' : 'Gerar SVG novo no lugar (IA)', Wand2, () => {
                window.dispatchEvent(
                  new CustomEvent('scirender:open-svg-studio', {
                    detail: { replaceNodeId: node.id, initialTab: 'generate' }
                  })
                );
              })}
              {item(en ? 'Edit arrow points' : 'Editar pontos de seta', PlusCircle, () => {
                setEditingAnchorsNodeId(node.id);
              })}
              {(node.customAnchors?.length ?? 0) > 0 &&
                item(
                  en ? 'Apply points to all items' : 'Aplicar pontos p/ todos',
                  CopyPlus,
                  () => replicateCustomAnchors(node.id, 'all')
                )}
              <div className="my-1 h-px bg-slate-100" />
            </>
          )}
          {node.type === 'group' &&
            item(en ? 'Ungroup' : 'Desagrupar', Ungroup, ungroupSelected, { shortcut: formatShortcutLabel(shortcuts.ungroup) })}
          {node.type === 'connector' && (
            <>
              {item(en ? 'Reverse arrow direction' : 'Inverter direção da seta', ArrowLeftRight, () =>
                flipConnectorDirection(node.id)
              )}
              {((node as ConnectorNode).sourceAnchor.nodeId || (node as ConnectorNode).targetAnchor.nodeId) &&
                item(en ? 'Detach both ends' : 'Desancorar pontas', Unlink2, () =>
                  updateNode(
                    node.id,
                    (n) => {
                      if (n.type === 'connector') {
                        n.sourceAnchor.nodeId = null;
                        n.sourceAnchor.side = 'custom';
                        n.targetAnchor.nodeId = null;
                        n.targetAnchor.side = 'custom';
                      }
                    },
                    'Desancorar seta'
                  )
                )}
            </>
          )}
          {node.type !== 'connector' && (
            <>
              {item(en ? 'Flip horizontal' : 'Espelhar horizontal', FlipHorizontal2, () =>
                updateNode(node.id, (n) => { n.flipX = !n.flipX; }, 'Espelhar H'),
                { disabled: Boolean(node.locked) }
              )}
              {item(en ? 'Flip vertical' : 'Espelhar vertical', FlipVertical2, () =>
                updateNode(node.id, (n) => { n.flipY = !n.flipY; }, 'Espelhar V'),
                { disabled: Boolean(node.locked) }
              )}
            </>
          )}
          {node.type !== 'connector' &&
            item(
              node.sizeLocked
                ? en ? 'Unlock size' : 'Destravar tamanho'
                : en ? 'Lock size' : 'Travar tamanho',
              node.sizeLocked ? Unlock : Lock,
              () => toggleNodeSizeLock(selectedNodeIds.length > 1 ? undefined : node.id),
              { shortcut: formatShortcutLabel(shortcuts.toggleSizeLock, en) }
            )}
          {item(
            node.locked ? (en ? 'Unlock position' : 'Desbloquear posição') : en ? 'Lock position' : 'Bloquear posição',
            node.locked ? Unlock : Lock,
            () => toggleNodeLock(node.id)
          )}
          <div className="my-1 h-px bg-slate-100" />
          {item(en ? 'Delete' : 'Excluir', Trash2, deleteSelected, { shortcut: formatShortcutLabel(shortcuts.deleteSelected), danger: true })}
        </>
      ) : (
        <>
          {item(en ? 'Add scientific text' : 'Adicionar texto H₂O', Type, () =>
            addText('H_{2}O → Ca^{2+}', menu.worldX, menu.worldY)
          )}
          {item(en ? 'Paste' : 'Colar', Clipboard, pasteClipboard, {
            shortcut: formatShortcutLabel(shortcuts.paste),
            disabled: clipboardCount === 0
          })}
          {item(en ? 'Select all' : 'Selecionar tudo', Group, selectAll, { shortcut: formatShortcutLabel(shortcuts.selectAll) })}
          <div className="my-1 h-px bg-slate-100" />
          {item(en ? 'Fit artboard to screen' : 'Ajustar prancheta à tela', Maximize2, () =>
            window.dispatchEvent(new CustomEvent('scirender:fit'))
          )}
        </>
      )}
    </div>
  );
}
