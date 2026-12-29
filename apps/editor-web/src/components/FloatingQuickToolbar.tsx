import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Camera,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Grid3X3,
  GripHorizontal,
  GripVertical,
  Hexagon,
  MoveRight,
  RotateCcw,
  Search,
  Settings2,
  Shapes,
  Sparkles,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useEditorStore } from '../store/editor-store';

export type QuickToolId =
  | 'ai'
  | 'search'
  | 'upload'
  | 'text'
  | 'arrows'
  | 'shapes'
  | 'charts'
  | 'flow'
  | 'plate'
  | 'chem'
  | 'visual';

export type QuickBarOrientation = 'horizontal' | 'vertical';

export interface FloatingQuickToolbarState {
  /** Relative offset from bounds left/top in px, or null for smart default position. */
  x: number | null;
  y: number | null;
  orientation: QuickBarOrientation;
  enabledIds: QuickToolId[];
  order: QuickToolId[];
  showLabels: boolean;
  visibleDesktop: boolean;
}

export const QUICK_TOOLBAR_STORAGE_KEY = 'scirender-quick-toolbar-v1';

export function getQuickToolbarStorageKey(variant: 'mobile' | 'desktop'): string {
  return variant === 'desktop'
    ? 'scirender-quick-toolbar-desktop-v1'
    : 'scirender-quick-toolbar-mobile-v1';
}

const DEFAULT_ENABLED_IDS: QuickToolId[] = [
  'ai',
  'search',
  'upload',
  'text',
  'arrows',
  'shapes',
  'charts',
];

const ALL_TOOL_IDS: QuickToolId[] = [
  'ai',
  'search',
  'upload',
  'text',
  'arrows',
  'shapes',
  'charts',
  'visual',
  'flow',
  'plate',
  'chem',
];

export function defaultQuickToolbarState(variant: 'mobile' | 'desktop'): FloatingQuickToolbarState {
  return {
    x: null,
    y: null,
    orientation: variant === 'desktop' ? 'vertical' : 'vertical',
    enabledIds: [...DEFAULT_ENABLED_IDS],
    order: [...ALL_TOOL_IDS],
    showLabels: false,
    visibleDesktop: false,
  };
}

export function loadQuickToolbarState(
  storageKey: string,
  variant: 'mobile' | 'desktop'
): FloatingQuickToolbarState {
  const fallback = defaultQuickToolbarState(variant);
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<FloatingQuickToolbarState>;
    const validSet = new Set<string>(ALL_TOOL_IDS);
    const savedOrder = Array.isArray(parsed.order)
      ? Array.from(new Set(parsed.order.filter((id): id is QuickToolId => typeof id === 'string' && validSet.has(id))))
      : [];
    const mergedOrder = [...savedOrder];
    for (const id of ALL_TOOL_IDS) {
      if (!mergedOrder.includes(id)) mergedOrder.push(id);
    }
    const savedEnabled = Array.isArray(parsed.enabledIds)
      ? Array.from(new Set(parsed.enabledIds.filter((id): id is QuickToolId => typeof id === 'string' && validSet.has(id))))
      : fallback.enabledIds;
    return {
      x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : null,
      y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : null,
      orientation:
        parsed.orientation === 'horizontal' || parsed.orientation === 'vertical'
          ? parsed.orientation
          : fallback.orientation,
      enabledIds: savedEnabled.length > 0 ? savedEnabled : [...DEFAULT_ENABLED_IDS],
      order: mergedOrder,
      showLabels: Boolean(parsed.showLabels),
      visibleDesktop: Boolean(parsed.visibleDesktop),
    };
  } catch {
    return fallback;
  }
}

export function saveQuickToolbarState(storageKey: string, state: FloatingQuickToolbarState) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export interface FloatingQuickToolbarActions {
  onOpenAi: () => void;
  onOpenSearch: () => void;
  onUpload: () => void;
  onAddText: () => void;
  onToggleArrow: () => void;
  onAddShape: () => void;
  onOpenCharts: () => void;
  onOpenVisual?: () => void;
  onOpenFlow?: () => void;
  onOpenPlate?: () => void;
  onOpenChem?: () => void;
}

interface FloatingQuickToolbarProps {
  variant: 'mobile' | 'desktop';
  visible: boolean;
  onHide?: () => void;
  storageKey?: string;
  boundsRef?: React.RefObject<HTMLElement | null>;
  bottomSafeOffsetPx?: number;
  topSafeOffsetPx?: number;
  activeTool?: string;
  actions: FloatingQuickToolbarActions;
}

const TOOL_META: Record<
  QuickToolId,
  {
    icon: React.ComponentType<{ className?: string }>;
    pt: string;
    en: string;
    shortPt: string;
    shortEn: string;
    accent?: boolean;
  }
> = {
  ai: { icon: Sparkles, pt: 'Recursos de IA', en: 'AI Tools', shortPt: 'IA', shortEn: 'AI', accent: true },
  search: { icon: Search, pt: 'Pesquisa rápida', en: 'Quick search', shortPt: 'Busca', shortEn: 'Find' },
  upload: { icon: Upload, pt: 'Enviar imagem / SVG', en: 'Upload image / SVG', shortPt: 'Upload', shortEn: 'Upload' },
  text: { icon: Type, pt: 'Adicionar texto', en: 'Add text', shortPt: 'Texto', shortEn: 'Text' },
  arrows: { icon: MoveRight, pt: 'Setas / Linhas', en: 'Arrows / Lines', shortPt: 'Seta', shortEn: 'Arrow' },
  shapes: { icon: Shapes, pt: 'Adicionar forma', en: 'Add shape', shortPt: 'Forma', shortEn: 'Shape' },
  charts: { icon: BarChart3, pt: 'Gráficos & R²', en: 'Charts & R²', shortPt: 'Gráfico', shortEn: 'Chart' },
  visual: { icon: Camera, pt: 'Busca por foto', en: 'Photo search', shortPt: 'Foto', shortEn: 'Photo' },
  flow: { icon: GitBranch, pt: 'Fluxograma', en: 'Flowchart', shortPt: 'Fluxo', shortEn: 'Flow' },
  plate: { icon: Grid3X3, pt: 'Microplaca', en: 'Microplate', shortPt: 'Placa', shortEn: 'Plate' },
  chem: { icon: Hexagon, pt: 'Moléculas 2D', en: '2D Molecules', shortPt: 'Moléc.', shortEn: 'Mol.' },
};

export function FloatingQuickToolbar({
  variant,
  visible,
  onHide,
  storageKey,
  boundsRef,
  bottomSafeOffsetPx = 76,
  topSafeOffsetPx = 12,
  activeTool,
  actions,
}: FloatingQuickToolbarProps) {
  const effectiveStorageKey = storageKey ?? getQuickToolbarStorageKey(variant);
  const { locale } = useI18n();
  const en = locale === 'en';
  const barRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [state, setState] = useState<FloatingQuickToolbarState>(() =>
    loadQuickToolbarState(effectiveStorageKey, variant)
  );
  const [configOpen, setConfigOpen] = useState(false);
  const [arrowMenuOpen, setArrowMenuOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const arrowPressTimerRef = useRef<number | null>(null);
  const arrowLongPressedRef = useRef(false);
  const arrowOpenedAtRef = useRef(0);
  const [barSize, setBarSize] = useState<{ w: number; h: number }>({ w: 46, h: 310 });
  const [boundsSize, setBoundsSize] = useState<{ w: number; h: number }>({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 768,
  });

  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const persist = useCallback(
    (updater: (prev: FloatingQuickToolbarState) => FloatingQuickToolbarState) => {
      setState((prev) => {
        const next = updater(prev);
        saveQuickToolbarState(effectiveStorageKey, next);
        return next;
      });
    },
    [effectiveStorageKey]
  );

  // Measure bar size reactively whenever orientation, labels, or enabled items change
  useEffect(() => {
    const el = barRef.current;
    if (!el || !visible) return;
    const syncBarSize = () => {
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 0 && h > 0) {
        setBarSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    syncBarSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncBarSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visible, state.orientation, state.showLabels, state.enabledIds.length]);

  // Measure bounds container (or viewport) so position stays clamped on resize/sidebar toggle.
  useEffect(() => {
    const readBounds = () => {
      const el = boundsRef?.current;
      if (el) {
        const r = el.getBoundingClientRect();
        setBoundsSize({ w: Math.max(200, r.width), h: Math.max(200, r.height) });
      } else {
        setBoundsSize({ w: window.innerWidth, h: window.innerHeight });
      }
    };
    readBounds();
    let ro: ResizeObserver | undefined;
    if (boundsRef?.current && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(readBounds);
      ro.observe(boundsRef.current);
    }
    window.addEventListener('resize', readBounds);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', readBounds);
    };
  }, [boundsRef, visible]);

  // Close popover on outside click
  useEffect(() => {
    if (!configOpen && !arrowMenuOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (barRef.current?.contains(target)) return;
      setConfigOpen(false);
      setArrowMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [configOpen, arrowMenuOpen]);

  const orderedEnabledIds = useMemo(() => {
    const enabled = new Set(state.enabledIds);
    return state.order.filter((id) => {
      if (!enabled.has(id)) return false;
      if (id === 'visual' && !actions.onOpenVisual) return false;
      if (id === 'flow' && !actions.onOpenFlow) return false;
      if (id === 'plate' && !actions.onOpenPlate) return false;
      if (id === 'chem' && !actions.onOpenChem) return false;
      return true;
    });
  }, [state.enabledIds, state.order, actions]);

  const isHorizontal = state.orientation === 'horizontal';

  // Compute safe clamped pixel coordinates within the bounds container.
  const computedPos = useMemo(() => {
    const barW = barSize.w || (isHorizontal ? 310 : 48);
    const barH = barSize.h || (isHorizontal ? 46 : 310);
    const margin = 10;
    const minX = margin;
    const maxX = Math.max(minX, boundsSize.w - barW - margin);
    const minY = Math.max(margin, topSafeOffsetPx);
    const maxY = Math.max(minY, boundsSize.h - barH - bottomSafeOffsetPx);

    if (state.x === null || state.y === null) {
      if (variant === 'mobile') {
        // Mobile default: sleek vertical pill on right edge so zoom, empty artboard hint, tip & bottom nav stay unobstructed
        return {
          left: Math.round(Math.max(minX, maxX)),
          top: Math.round(Math.max(minY, Math.min(maxY, (boundsSize.h - barH) * 0.44))),
        };
      }
      // Desktop: subtle vertical strip along left canvas edge
      return {
        left: 14,
        top: Math.round(Math.max(minY, Math.min(maxY, (boundsSize.h - barH) / 2 - 20))),
      };
    }

    return {
      left: Math.round(Math.max(minX, Math.min(maxX, state.x))),
      top: Math.round(Math.max(minY, Math.min(maxY, state.y))),
    };
  }, [state.x, state.y, barSize.w, barSize.h, boundsSize.w, boundsSize.h, bottomSafeOffsetPx, topSafeOffsetPx, isHorizontal, variant]);

  const triggerTool = (id: QuickToolId) => {
    switch (id) {
      case 'ai':
        actions.onOpenAi();
        break;
      case 'search':
        actions.onOpenSearch();
        break;
      case 'upload':
        actions.onUpload();
        break;
      case 'text':
        actions.onAddText();
        break;
      case 'arrows':
        actions.onToggleArrow();
        break;
      case 'shapes':
        actions.onAddShape();
        break;
      case 'charts':
        actions.onOpenCharts();
        break;
      case 'visual':
        actions.onOpenVisual?.();
        break;
      case 'flow':
        actions.onOpenFlow?.();
        break;
      case 'plate':
        actions.onOpenPlate?.();
        break;
      case 'chem':
        actions.onOpenChem?.();
        break;
    }
  };

  const handlePointerDownDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: computedPos.left,
      originY: computedPos.top,
      moved: false,
    };
    setDragging(true);
    setConfigOpen(false);
  };

  const handlePointerMoveDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;

    const barW = barRef.current?.offsetWidth || (isHorizontal ? 310 : 48);
    const barH = barRef.current?.offsetHeight || (isHorizontal ? 46 : 310);
    const nextX = Math.max(8, Math.min(boundsSize.w - barW - 8, drag.originX + dx));
    const nextY = Math.max(topSafeOffsetPx, Math.min(boundsSize.h - barH - Math.max(8, bottomSafeOffsetPx), drag.originY + dy));

    // Auto-orient: near left/right edge -> vertical; near top/bottom edge -> horizontal
    const edgeSnap = 56;
    const nearSide = nextX <= edgeSnap || nextX + barW >= boundsSize.w - edgeSnap;
    const nearTopOrBottom = nextY <= topSafeOffsetPx + 42 || nextY + barH >= boundsSize.h - bottomSafeOffsetPx - 42;

    setState((prev) => {
      let nextOrientation: QuickBarOrientation = prev.orientation;
      if (nearSide && !nearTopOrBottom) {
        nextOrientation = 'vertical';
      } else if (nearTopOrBottom && !nearSide) {
        nextOrientation = 'horizontal';
      }
      return {
        ...prev,
        x: Math.round(nextX),
        y: Math.round(nextY),
        orientation: nextOrientation,
      };
    });
  };

  const handlePointerCancelDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setState(loadQuickToolbarState(effectiveStorageKey, variant));
  };

  const handlePointerUpDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.moved) {
      setState((curr) => {
        // Snap gently to edge if very close
        const barW = barRef.current?.offsetWidth || (curr.orientation === 'horizontal' ? 310 : 48);
        const barH = barRef.current?.offsetHeight || (curr.orientation === 'horizontal' ? 46 : 310);
        let x = curr.x ?? computedPos.left;
        let y = curr.y ?? computedPos.top;
        if (x < 28) x = 10;
        if (boundsSize.w - (x + barW) < 28) x = Math.max(10, boundsSize.w - barW - 10);
        if (y - topSafeOffsetPx < 24) y = topSafeOffsetPx;
        const maxBottom = Math.max(topSafeOffsetPx, boundsSize.h - barH - bottomSafeOffsetPx);
        if (maxBottom - y < 24) y = maxBottom;
        const snapped: FloatingQuickToolbarState = { ...curr, x: Math.round(x), y: Math.round(y) };
        saveQuickToolbarState(effectiveStorageKey, snapped);
        return snapped;
      });
    }
  };

  const toggleTool = (id: QuickToolId) => {
    persist((prev) => {
      const exists = prev.enabledIds.includes(id);
      if (exists && prev.enabledIds.length <= 1) return prev;
      return {
        ...prev,
        enabledIds: exists ? prev.enabledIds.filter((x) => x !== id) : [...prev.enabledIds, id],
      };
    });
  };

  const moveTool = (id: QuickToolId, dir: -1 | 1) => {
    persist((prev) => {
      const idx = prev.order.indexOf(id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.order.length) return prev;
      const nextOrder = [...prev.order];
      const [item] = nextOrder.splice(idx, 1);
      nextOrder.splice(target, 0, item!);
      return { ...prev, order: nextOrder };
    });
  };

  const resetAll = () => {
    const fresh = defaultQuickToolbarState(variant);
    if (variant === 'desktop') fresh.visibleDesktop = true;
    saveQuickToolbarState(effectiveStorageKey, fresh);
    setState(fresh);
    setConfigOpen(false);
  };

  if (!visible) return null;

  // Clamp customize popover inside the viewport cleanly (never clips off left/right/bottom)
  const popW = Math.min(264, Math.max(220, boundsSize.w - 20));
  const popH = Math.min(360, Math.max(200, boundsSize.h - 24));
  const popLeftAbs = isHorizontal
    ? Math.max(10, Math.min(boundsSize.w - popW - 10, computedPos.left))
    : computedPos.left < boundsSize.w / 2
      ? Math.min(boundsSize.w - popW - 10, computedPos.left + barSize.w + 8)
      : Math.max(10, computedPos.left - popW - 8);
  const popTopAbs = isHorizontal
    ? computedPos.top > boundsSize.h / 2
      ? Math.max(10, computedPos.top - popH - 8)
      : Math.min(boundsSize.h - popH - 10, computedPos.top + barSize.h + 8)
    : Math.max(10, Math.min(boundsSize.h - popH - 10, computedPos.top));
  const popRelLeft = popLeftAbs - computedPos.left;
  const popRelTop = popTopAbs - computedPos.top;

  return (
    <div
      style={{
        left: `${computedPos.left}px`,
        top: `${computedPos.top}px`,
        position: boundsRef ? 'absolute' : 'fixed',
      }}
      className={variant === 'desktop' ? 'z-[32]' : 'z-20'}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        ref={barRef}
        role="toolbar"
        aria-label={en ? 'Quick floating toolbar' : 'Barra flutuante rápida'}
        className={`sf-floating-bar flex max-w-[calc(100vw-20px)] items-center gap-0.5 rounded-2xl p-1 select-none ${
          isHorizontal ? 'flex-row overflow-x-auto sf-scroll-touch' : 'flex-col'
        } ${dragging ? 'ring-2 ring-teal-500/40 shadow-lg' : ''}`}
        style={{ scrollbarWidth: 'none' }}
      >
        {/* Drag handle */}
        <button
          type="button"
          onPointerDown={handlePointerDownDrag}
          onPointerMove={handlePointerMoveDrag}
          onPointerUp={handlePointerUpDrag}
          onPointerCancel={handlePointerCancelDrag}
          style={{ touchAction: 'none' }}
          title={en ? 'Drag toolbar (auto-snaps to sides or top)' : 'Arrastar barra (encaixa nas laterais ou topo)'}
          aria-label={en ? 'Drag toolbar' : 'Arrastar barra'}
          className={`sf-focus flex shrink-0 cursor-grab items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 active:cursor-grabbing ${
            isHorizontal ? 'h-8 w-5' : 'h-5 w-8'
          }`}
        >
          {isHorizontal ? (
            <GripVertical className="h-3.5 w-3.5" />
          ) : (
            <GripHorizontal className="h-3.5 w-3.5" />
          )}
        </button>

        {/* Active tool buttons */}
        {orderedEnabledIds.map((id) => {
          const meta = TOOL_META[id];
          const Icon = meta.icon;
          const isArrows = id === 'arrows';
          const isActive = isArrows && (activeTool === 'connector' || arrowMenuOpen);
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (isArrows && (arrowLongPressedRef.current || Date.now() - arrowOpenedAtRef.current < 650)) {
                  arrowLongPressedRef.current = false;
                  return;
                }
                triggerTool(id);
              }}
              onContextMenu={
                isArrows
                  ? (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setConfigOpen(false);
                      arrowOpenedAtRef.current = Date.now();
                      setArrowMenuOpen(true);
                    }
                  : undefined
              }
              onPointerDown={
                isArrows
                  ? (e) => {
                      if (e.button !== 0 && e.pointerType === 'mouse') return;
                      arrowLongPressedRef.current = false;
                      if (arrowPressTimerRef.current) window.clearTimeout(arrowPressTimerRef.current);
                      arrowPressTimerRef.current = window.setTimeout(() => {
                        arrowLongPressedRef.current = true;
                        arrowOpenedAtRef.current = Date.now();
                        setConfigOpen(false);
                        setArrowMenuOpen(true);
                      }, 380);
                    }
                  : undefined
              }
              style={isArrows ? { WebkitTouchCallout: 'none', userSelect: 'none' } : undefined}
              onPointerUp={
                isArrows
                  ? () => {
                      if (arrowPressTimerRef.current) {
                        window.clearTimeout(arrowPressTimerRef.current);
                        arrowPressTimerRef.current = null;
                      }
                    }
                  : undefined
              }
              onPointerCancel={
                isArrows
                  ? () => {
                      if (arrowPressTimerRef.current) {
                        window.clearTimeout(arrowPressTimerRef.current);
                        arrowPressTimerRef.current = null;
                      }
                    }
                  : undefined
              }
              title={
                isArrows
                  ? en
                    ? 'Arrows · Hold or right-click to auto-connect SVGs'
                    : 'Setas · Segure ou botão direito p/ auto-conectar SVGs'
                  : en
                    ? meta.en
                    : meta.pt
              }
              aria-label={en ? meta.en : meta.pt}
              aria-pressed={isArrows ? activeTool === 'connector' : undefined}
              aria-haspopup={isArrows ? 'menu' : undefined}
              aria-expanded={isArrows ? arrowMenuOpen : undefined}
              className={`sf-focus relative flex shrink-0 flex-col items-center justify-center rounded-xl transition-colors ${
                state.showLabels
                  ? isHorizontal
                    ? 'min-w-[44px] px-1.5 py-1 gap-0.5'
                    : 'w-11 px-1 py-1.5 gap-0.5'
                  : 'h-8 w-8'
              } ${
                isActive
                  ? 'bg-teal-700 text-white shadow-xs'
                  : meta.accent
                    ? 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {isArrows && (
                <ChevronDown
                  aria-hidden="true"
                  className={`pointer-events-none absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full ring-1 ring-white ${
                    isActive
                      ? 'bg-teal-900 text-white'
                      : 'bg-teal-600 text-white'
                  }`}
                />
              )}
              {state.showLabels && (
                <span className="max-w-[44px] truncate text-[9px] font-semibold leading-none">
                  {en ? meta.shortEn : meta.shortPt}
                </span>
              )}
            </button>
          );
        })}

        {/* Divider */}
        <div
          aria-hidden="true"
          className={`shrink-0 bg-slate-200 ${isHorizontal ? 'mx-0.5 h-5 w-px' : 'my-0.5 h-px w-5'}`}
        />

        {/* Customize button */}
        <button
          type="button"
          onClick={() => setConfigOpen((o) => !o)}
          aria-expanded={configOpen}
          title={en ? 'Customize floating toolbar' : 'Personalizar barra flutuante'}
          aria-label={en ? 'Customize floating toolbar' : 'Personalizar barra flutuante'}
          className={`sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition-colors ${
            configOpen
              ? 'bg-slate-900 text-white'
              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" />
        </button>

        {/* Hide button (desktop optional bar) */}
        {onHide && (
          <button
            type="button"
            onClick={onHide}
            title={en ? 'Hide floating toolbar' : 'Ocultar barra flutuante'}
            aria-label={en ? 'Hide floating toolbar' : 'Ocultar barra flutuante'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Auto-connect Arrows popover (triggered by long-press or right-click on Arrow button) */}
      {arrowMenuOpen && (
        <div
          ref={popoverRef}
          role="menu"
          aria-label={en ? 'Auto-connect arrows' : 'Conectar setas automaticamente'}
          style={{
            left: `${Math.round(popRelLeft)}px`,
            top: `${Math.round(popRelTop)}px`,
            width: `${Math.min(232, Math.round(popW))}px`,
          }}
          className="absolute z-50 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              actions.onToggleArrow();
              setArrowMenuOpen(false);
            }}
            className="sf-focus flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
          >
            <MoveRight className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
            <span>{en ? 'Draw manual arrow' : 'Desenhar seta manual'}</span>
          </button>
          <div className="my-1 h-px bg-slate-100" />
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            {en ? 'Auto-connect SVGs / items' : 'Auto-conectar SVGs / itens'}
          </div>
          {(
            [
              { id: 'horizontal' as const, icon: '→', pt: 'Horizontal (esq. → dir.)', en: 'Horizontal (left → right)' },
              { id: 'vertical' as const, icon: '↓', pt: 'Vertical (cima → baixo)', en: 'Vertical (top → bottom)' },
              { id: 'snake' as const, icon: '↳', pt: '2 linhas (Serpente)', en: '2 rows (Snake)' },
              { id: 'circular' as const, icon: '↻', pt: 'Circular (Ciclo)', en: 'Circular (Loop)' },
              { id: 'order' as const, icon: '⛓', pt: 'Ordem de inserção / sel.', en: 'Insertion / sel. order' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="menuitem"
              onClick={() => {
                useEditorStore.getState().autoConnectNodes(opt.id);
                setArrowMenuOpen(false);
              }}
              className="sf-focus flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11px] font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-900"
            >
              <span className="w-4 text-center font-mono text-xs text-teal-700">{opt.icon}</span>
              <span>{en ? opt.en : opt.pt}</span>
            </button>
          ))}
        </div>
      )}

      {/* Customize popover (viewport-clamped & scrollable in landscape) */}
      {configOpen && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-label={en ? 'Customize toolbar' : 'Personalizar barra'}
          style={{
            left: `${Math.round(popRelLeft)}px`,
            top: `${Math.round(popRelTop)}px`,
            width: `${Math.round(popW)}px`,
            maxHeight: `${Math.round(popH)}px`,
          }}
          className="sf-scroll sf-scroll-touch absolute z-50 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold text-slate-900">
                {en ? 'Customize bar' : 'Personalizar barra'}
              </p>
              <p className="text-[10px] text-slate-500">
                {en ? 'Drag handle to snap side/top' : 'Arraste pela alça p/ encaixar'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              aria-label={en ? 'Close' : 'Fechar'}
              className="sf-focus flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Orientation & labels */}
          <div className="mb-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                persist((prev) => ({
                  ...prev,
                  orientation: prev.orientation === 'horizontal' ? 'vertical' : 'horizontal',
                }))
              }
              className="sf-focus flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {state.orientation === 'horizontal'
                ? en
                  ? '↔ Horizontal'
                  : '↔ Horizontal'
                : en
                  ? '↕ Vertical'
                  : '↕ Vertical'}
            </button>
            <button
              type="button"
              onClick={() => persist((prev) => ({ ...prev, showLabels: !prev.showLabels }))}
              aria-pressed={state.showLabels}
              className={`sf-focus flex-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold transition-colors ${
                state.showLabels
                  ? 'border-teal-300 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {en ? 'Labels' : 'Rótulos'}
            </button>
          </div>

          {/* Tool list with toggle & reorder */}
          <div className="sf-scroll max-h-[220px] space-y-1 overflow-y-auto pr-0.5">
            {state.order.map((id, idx) => {
              const meta = TOOL_META[id];
              const Icon = meta.icon;
              const checked = state.enabledIds.includes(id);
              const available =
                id === 'visual'
                  ? Boolean(actions.onOpenVisual)
                  : id === 'flow'
                    ? Boolean(actions.onOpenFlow)
                    : id === 'plate'
                      ? Boolean(actions.onOpenPlate)
                      : id === 'chem'
                        ? Boolean(actions.onOpenChem)
                        : true;
              if (!available) return null;
              return (
                <div
                  key={id}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] ${
                    checked
                      ? 'border-teal-200 bg-teal-50/50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleTool(id)}
                    aria-label={en ? meta.en : meta.pt}
                    className="h-3.5 w-3.5 rounded accent-teal-700"
                  />
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {en ? meta.en : meta.pt}
                  </span>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveTool(id, -1)}
                      aria-label={en ? 'Move up' : 'Subir'}
                      className="sf-focus flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-800 disabled:opacity-25"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === state.order.length - 1}
                      onClick={() => moveTool(id, 1)}
                      aria-label={en ? 'Move down' : 'Descer'}
                      className="sf-focus flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-white hover:text-slate-800 disabled:opacity-25"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Reset */}
          <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <button
              type="button"
              onClick={resetAll}
              className="sf-focus flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3 w-3" />
              {en ? 'Reset to default' : 'Resetar para padrão'}
            </button>
          </div>
          {variant === 'mobile' && onHide && (
            <button
              type="button"
              onClick={() => {
                setConfigOpen(false);
                onHide();
              }}
              className="sf-focus mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            >
              <ChevronRight className="h-3 w-3" />
              {en ? 'Hide toolbar' : 'Ocultar barra'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
