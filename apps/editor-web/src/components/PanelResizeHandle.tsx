import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';
import { useI18n } from '../lib/i18n.js';

interface PanelResizeHandleProps {
  /** Which side of the viewport this panel is currently docked on */
  side: 'left' | 'right';
  label: string;
  collapsed: boolean;
  onResizeDelta: (deltaWidthPx: number) => void;
  onToggleCollapse: () => void;
  onResetWidth: () => void;
}

/**
 * Draggable splitter + one-click collapse/expand button for both sidebars.
 * - Dragging grows/shrinks the docked sidebar naturally on either side.
 * - Double-clicking resets the sidebar to its default width.
 * - Clicking the chevron collapses or restores the sidebar.
 */
export function PanelResizeHandle({
  side,
  label,
  collapsed,
  onResizeDelta,
  onToggleCollapse,
  onResetWidth
}: PanelResizeHandleProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dragRef = useRef<{ lastX: number; pointerId: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (collapsed) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragRef.current = { lastX: e.clientX, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    onResizeDelta(side === 'left' ? dx : -dx);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };

  const CollapseIcon =
    side === 'left'
      ? collapsed
        ? ChevronRight
        : ChevronLeft
      : collapsed
      ? ChevronLeft
      : ChevronRight;

  if (collapsed) {
    return (
      <div
        className={`relative z-20 flex h-full w-3 shrink-0 items-center justify-center bg-slate-100 ${
          side === 'left' ? 'border-r border-slate-200' : 'border-l border-slate-200'
        }`}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={en ? `Expand ${label}` : `Expandir ${label}`}
          title={en ? `Expand ${label}` : `Expandir ${label}`}
          className={`sf-focus flex h-14 w-5 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 shadow-sm transition-colors hover:border-teal-500 hover:bg-teal-50 hover:text-teal-800 ${
            side === 'left' ? 'translate-x-1.5' : '-translate-x-1.5'
          }`}
        >
          <CollapseIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={en ? `Resize ${label}` : `Redimensionar ${label}`}
      title={en ? `Drag to resize ${label} · Double-click to reset width` : `Arraste para redimensionar ${label} · Duplo clique para restaurar largura`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDoubleClick={onResetWidth}
      className="group relative z-20 flex h-full w-[5px] shrink-0 cursor-col-resize items-center justify-center bg-slate-200/80 transition-colors hover:bg-teal-500 active:bg-teal-600"
    >
      {/* Wider invisible hit zone for easy grabbing */}
      <div className="pointer-events-none absolute inset-y-0 -left-1 -right-1" />
      <button
        type="button"
        onClick={onToggleCollapse}
        aria-label={en ? `Collapse ${label}` : `Encolher ${label}`}
        title={en ? `Collapse ${label}` : `Encolher ${label}`}
        className="sf-focus relative z-10 flex h-11 w-4 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-500 opacity-75 shadow-sm transition-[color,background-color,border-color,opacity] group-hover:border-teal-500 group-hover:text-teal-700 group-hover:opacity-100 hover:bg-teal-50"
      >
        <CollapseIcon className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}
