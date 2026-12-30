import { useCallback, useEffect, useRef, useState } from 'react';
import Konva from 'konva';
import {
  Activity,
  GitMerge,
  Maximize2,
  Minus,
  Plus,
  Ruler,
  Settings,
  SlidersHorizontal,
  Unlink2,
  X
} from 'lucide-react';
import {
  buildPathBrushPrimitives,
  computeAnchorSnapGuides,
  computeConnectorGeometry,
  computeSmartSnap,
  countNodeAnchoredConnectors,
  cullNodesToViewport,
  CVD_MODES,
  findConnectorInsertionAtPoint,
  findConnectorInsertionCandidate,
  findNearestAnchorPort,
  fromCssPx,
  getNodeAnchorPoint,
  getNodePorts,
  getVisibleWorldRect,
  hitTestConnector,
  parseScientificRuns,
  PATH_BRUSH_DEFAULTS,
  ptToCssPx,
  selectLodBucket,
  simplifyPoints,
  textBaselineOffsetPx,
  toCssPx,
  type AnchorPort,
  type AnchorSnapGuide,
  type ConnectorAnchor,
  type ConnectorInsertionCandidate,
  type ConnectorNode,
  type IconNode,
  type PathBrushNode,
  type Point2D,
  type ScaleBarNode,
  type SceneNode,
  type ShapeNode,
  type TextNode
} from '@scifig/editor-core';
import { CanvasContextMenu, type ContextMenuState } from '../components/CanvasContextMenu.js';
import { ContextualSelectionBar } from '../components/ContextualSelectionBar.js';
import { NextElementBar } from '../components/NextElementBar.js';
import { SvgBitmapCache } from '../lib/bitmap-cache.js';
import {
  listCustomFonts,
  type CustomFontRecord
} from '../lib/fonts.js';
import { useI18n } from '../lib/i18n.js';
import { RulerGuidesPopover } from '../components/RulerGuidesPopover.js';
import { useEditorStore } from '../store/editor-store.js';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx] ?? 0;
}

function addKonvaMarker(
  layer: Konva.Layer,
  marker: ConnectorNode['endMarker'],
  tipX: number,
  tipY: number,
  angleRad: number,
  stroke: string,
  strokeWidth: number
): void {
  if (marker === 'none') return;
  const size = Math.max(8, strokeWidth * 5.2);
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const rot = (lx: number, ly: number): [number, number] => [
    tipX + lx * cos - ly * sin,
    tipY + lx * sin + ly * cos
  ];

  if (marker === 'arrow' || marker === 'double') {
    const [x1, y1] = rot(0, 0);
    const [x2, y2] = rot(-size, -size * 0.46);
    const [x3, y3] = rot(-size, size * 0.46);
    layer.add(new Konva.Line({ points: [x1, y1, x2, y2, x3, y3], closed: true, fill: stroke }));
    if (marker === 'double') {
      const [a1, b1] = rot(-size * 0.9, 0);
      const [a2, b2] = rot(-size * 1.9, -size * 0.46);
      const [a3, b3] = rot(-size * 1.9, size * 0.46);
      layer.add(new Konva.Line({ points: [a1, b1, a2, b2, a3, b3], closed: true, fill: stroke }));
    }
    return;
  }

  layer.add(
    new Konva.Line({
      points: [
        tipX - size * 0.55 * sin,
        tipY + size * 0.55 * cos,
        tipX + size * 0.55 * sin,
        tipY - size * 0.55 * cos
      ],
      stroke,
      strokeWidth: strokeWidth * 1.3,
      lineCap: 'round'
    })
  );
}

export function HybridViewport({ compactMobile = false }: { compactMobile?: boolean } = {}) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const konvaMountRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const bgLayerRef = useRef<Konva.Layer | null>(null);
  const contentLayerRef = useRef<Konva.Layer | null>(null);
  const cacheRef = useRef<SvgBitmapCache>(new SvgBitmapCache(160 * 1024 * 1024));
  const frameSamplesRef = useRef<number[]>([]);
  const frameCountRef = useRef<number>(0);
  const lastVisibleRef = useRef<number>(-1);
  const lastFrameRef = useRef<number>(performance.now());
  const redrawRef = useRef<(() => void) | null>(null);
  const bgSigRef = useRef<string>('');
  const lastBoardSigRef = useRef<string>('');
  const hasInitialFitRef = useRef<boolean>(false);

  const doc = useEditorStore((s) => s.doc);
  const svgAssets = useEditorStore((s) => s.svgAssets);
  const camera = useEditorStore((s) => s.camera);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const enableCache = useEditorStore((s) => s.enableCache);
  const enableCulling = useEditorStore((s) => s.enableCulling);
  const showRulers = useEditorStore((s) => s.showRulers);
  const rulerUnit = useEditorStore((s) => s.rulerUnit);
  const userGuides = useEditorStore((s) => s.userGuides);
  const userGuidesHistory = useEditorStore((s) => s.userGuidesHistory);
  const setRulerUnit = useEditorStore((s) => s.setRulerUnit);
  const addUserGuide = useEditorStore((s) => s.addUserGuide);
  const setUserGuides = useEditorStore((s) => s.setUserGuides);
  const moveUserGuide = useEditorStore((s) => s.moveUserGuide);
  const removeUserGuide = useEditorStore((s) => s.removeUserGuide);
  const clearUserGuides = useEditorStore((s) => s.clearUserGuides);
  const undoUserGuides = useEditorStore((s) => s.undoUserGuides);
  const snapEnabled = useEditorStore((s) => s.snapEnabled);
  const connectorInsertMode = useEditorStore((s) => s.connectorInsertMode);
  const snapGuides = useEditorStore((s) => s.snapGuides);
  const tool = useEditorStore((s) => s.tool);
  const activeBrushKind = useEditorStore((s) => s.activeBrushKind);
  const cvdMode = useEditorStore((s) => s.cvdMode);
  const bitmapVersion = useEditorStore((s) => s.bitmapVersion);
  const metrics = useEditorStore((s) => s.metrics);

  const setCamera = useEditorStore((s) => s.setCamera);
  const setCvdMode = useEditorStore((s) => s.setCvdMode);
  const selectNode = useEditorStore((s) => s.selectNode);
  const setSelection = useEditorStore((s) => s.setSelection);
  const setSnapGuides = useEditorStore((s) => s.setSnapGuides);
  const setEnableCache = useEditorStore((s) => s.setEnableCache);
  const setEnableCulling = useEditorStore((s) => s.setEnableCulling);
  const setShowRulers = useEditorStore((s) => s.setShowRulers);
  const setConnectorInsertMode = useEditorStore((s) => s.setConnectorInsertMode);
  const beginDrag = useEditorStore((s) => s.beginDrag);
  const dragTo = useEditorStore((s) => s.dragTo);
  const dragSelectionBy = useEditorStore((s) => s.dragSelectionBy);
  const resizeTo = useEditorStore((s) => s.resizeTo);
  const scaleSelectionFromSnapshot = useEditorStore((s) => s.scaleSelectionFromSnapshot);
  const endDrag = useEditorStore((s) => s.endDrag);
  const insertNodeIntoConnector = useEditorStore((s) => s.insertNodeIntoConnector);
  const unlinkNodeConnectors = useEditorStore((s) => s.unlinkNodeConnectors);
  const activeEndpoint = useEditorStore((s) => s.activeEndpoint);
  const setActiveEndpoint = useEditorStore((s) => s.setActiveEndpoint);
  const updateNode = useEditorStore((s) => s.updateNode);
  const setConnectorControlPoint = useEditorStore((s) => s.setConnectorControlPoint);
  const resetConnectorCurve = useEditorStore((s) => s.resetConnectorCurve);
  const showAnnotations = useEditorStore((s) => s.showAnnotations);
  const activeAnnotationId = useEditorStore((s) => s.activeAnnotationId);
  const setActiveAnnotationId = useEditorStore((s) => s.setActiveAnnotationId);
  const addAnnotation = useEditorStore((s) => s.addAnnotation);
  const updateAnnotation = useEditorStore((s) => s.updateAnnotation);
  const moveAnnotation = useEditorStore((s) => s.moveAnnotation);
  const deleteAnnotation = useEditorStore((s) => s.deleteAnnotation);
  const updateMetrics = useEditorStore((s) => s.updateMetrics);
  const bumpBitmapVersion = useEditorStore((s) => s.bumpBitmapVersion);
  const addText = useEditorStore((s) => s.addText);
  const addShape = useEditorStore((s) => s.addShape);
  const addIconToCanvas = useEditorStore((s) => s.addIconToCanvas);
  const createConnectorBetween = useEditorStore((s) => s.createConnectorBetween);
  const attachConnectorEndpoint = useEditorStore((s) => s.attachConnectorEndpoint);
  const addPathBrush = useEditorStore((s) => s.addPathBrush);
  const editingAnchorsNodeId = useEditorStore((s) => s.editingAnchorsNodeId);
  const setEditingAnchorsNodeId = useEditorStore((s) => s.setEditingAnchorsNodeId);
  const addCustomAnchor = useEditorStore((s) => s.addCustomAnchor);
  const moveCustomAnchor = useEditorStore((s) => s.moveCustomAnchor);
  const removeCustomAnchor = useEditorStore((s) => s.removeCustomAnchor);
  const replicateCustomAnchors = useEditorStore((s) => s.replicateCustomAnchors);
  const commandManager = useEditorStore((s) => s.commandManager);

  const [size, setSize] = useState({ width: 800, height: 600 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [hoveredPort, setHoveredPort] = useState<AnchorPort | null>(null);
  const [draftConnector, setDraftConnector] = useState<{ source: ConnectorAnchor; curX: number; curY: number } | null>(null);
  const [draftBrushPts, setDraftBrushPts] = useState<Point2D[] | null>(null);
  const [draggingEndpoint, setDraggingEndpoint] = useState<{ connId: string; end: 'source' | 'target' } | null>(null);
  const [anchorSnapGuides, setAnchorSnapGuides] = useState<AnchorSnapGuide[]>([]);
  const [anchorHoverPt, setAnchorHoverPt] = useState<{ x: number; y: number; relX: number; relY: number } | null>(null);
  const [insertionPreview, setInsertionPreview] = useState<{
    candidate: ConnectorInsertionCandidate | null;
    ambiguous: boolean;
    ctrl: boolean;
    box: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const [unlinkDragBadge, setUnlinkDragBadge] = useState<{
    mode: 'reconnected' | 'detached';
    box: { x: number; y: number; w: number; h: number };
  } | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextVal, setEditingTextVal] = useState('');
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [guidesMenuOpen, setGuidesMenuOpen] = useState(false);
  const guidesBtnRef = useRef<HTMLButtonElement | null>(null);
  const [activeGuideDrag, setActiveGuideDrag] = useState<{ id: string; axis: 'x' | 'y'; position: number } | null>(null);
  const [customFonts, setCustomFonts] = useState<CustomFontRecord[]>([]);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [touchTipDismissed, setTouchTipDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('scirender-touch-tip-done-v1') === '1';
    } catch {
      return false;
    }
  });
  const dismissTouchTip = useCallback(() => {
    setTouchTipDismissed(true);
    try {
      localStorage.setItem('scirender-touch-tip-done-v1', '1');
    } catch {}
  }, []);

  useEffect(() => {
    void listCustomFonts().then(setCustomFonts);
  }, [selectedNodeIds]);
  const [resizeHud, setResizeHud] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
    matchedH: Array<{ x: number; y: number; h: number }>;
    matchedW: Array<{ x: number; y: number; w: number }>;
  } | null>(null);
  const [endpointHud, setEndpointHud] = useState<{
    x: number;
    y: number;
    lengthMm: number;
    angleDeg: number;
    guideX: number | null;
    guideY: number | null;
    matchedLen: boolean;
    matchedDir: boolean;
    matchedBoxes: Array<{ x: number; y: number; w: number; h: number }>;
    matchedArrows: Array<{ x1: number; y1: number; x2: number; y2: number }>;
  } | null>(null);

  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    worldMidX: number;
    worldMidY: number;
  } | null>(null);
  const lastEmptyTapRef = useRef<number>(0);

  const interactionRef = useRef<
    | { kind: 'pan'; startClientX: number; startClientY: number; startCamX: number; startCamY: number }
    | { kind: 'marquee'; startWorldX: number; startWorldY: number; curWorldX: number; curWorldY: number; additive: boolean }
    | {
        kind: 'drag-node';
        nodeId: string;
        startClientX: number;
        startClientY: number;
        startNodeX: number;
        startNodeY: number;
        multiStarts?: Record<string, { x: number; y: number; points?: Point2D[]; sx?: number; sy?: number; tx?: number; ty?: number; cps?: Point2D[] }>;
        hadAnchoredOnDown?: boolean;
        unlinkedDuringDrag?: boolean;
        unlinkedMode?: 'reconnected' | 'detached';
      }
    | { kind: 'drag-bezier'; connId: string }
    | {
        kind: 'resize-node';
        nodeId: string;
        corner: 'nw' | 'ne' | 'sw' | 'se';
        startClientX: number;
        startClientY: number;
        startX: number;
        startY: number;
        startW: number;
        startH: number;
      }
    | {
        kind: 'resize-selection';
        corner: 'nw' | 'ne' | 'sw' | 'se';
        anchorX: number;
        anchorY: number;
        startBoxW: number;
        startBoxH: number;
        starts: Record<
          string,
          {
            x: number;
            y: number;
            width: number;
            height: number;
            fontSizePt?: number;
            cornerRadius?: number;
            points?: Point2D[];
            spacing?: number;
            sx?: number;
            sy?: number;
            tx?: number;
            ty?: number;
            cps?: Point2D[];
            freeSrc?: boolean;
            freeTgt?: boolean;
            scaleCtrl?: boolean;
          }
        >;
      }
    | { kind: 'drag-annotation'; annId: string; startClientX: number; startClientY: number; startX: number; startY: number }
    | { kind: 'drag-endpoint'; connId: string; end: 'source' | 'target' }
    | { kind: 'drag-custom-anchor'; nodeId: string; anchorId: string }
    | { kind: 'drag-guide'; guideId: string; axis: 'x' | 'y'; spawnedFromRuler?: boolean; startClientX?: number; startClientY?: number }
    | { kind: 'draw-connector'; source: ConnectorAnchor }
    | { kind: 'draw-brush'; points: Point2D[] }
    | null
  >(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setSize({ width: Math.max(100, Math.floor(rect.width)), height: Math.max(100, Math.floor(rect.height)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)
      ) {
        setSpacePressed(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    if (!konvaMountRef.current) return;
    // Always cap DPR cleanly and keep Konva synced with the live screen DPR
    const syncDpr = () => {
      const liveDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      Konva.pixelRatio = liveDpr;
      return liveDpr;
    };
    const attachHardClear = (layer: Konva.Layer) => {
      // Force an identity-matrix clearRect before every draw to eliminate mobile compositor trails/ghosting
      layer.on('beforeDraw', () => {
        const canvas = layer.getCanvas();
        const native = canvas._canvas;
        const ctx = native.getContext('2d');
        if (!ctx) return;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, native.width, native.height);
        ctx.restore();
      });
    };

    syncDpr();
    bgSigRef.current = '';

    const stage = new Konva.Stage({ container: konvaMountRef.current, width: size.width, height: size.height });
    const bgLayer = new Konva.Layer({ listening: false });
    const contentLayer = new Konva.Layer({ listening: false });
    attachHardClear(bgLayer);
    attachHardClear(contentLayer);
    stage.add(bgLayer);
    stage.add(contentLayer);
    stageRef.current = stage;
    bgLayerRef.current = bgLayer;
    contentLayerRef.current = contentLayer;

    const forceFullRepaint = () => {
      const el = containerRef.current;
      const st = stageRef.current;
      if (!el || !st) return;
      const dpr = syncDpr();
      const rect = el.getBoundingClientRect();
      const w = Math.max(100, Math.floor(rect.width));
      const h = Math.max(100, Math.floor(rect.height));
      for (const layer of [bgLayerRef.current, contentLayerRef.current]) {
        if (!layer) continue;
        layer.getCanvas().setPixelRatio(dpr);
      }
      // Keep Konva's shared offscreen bufferCanvas synced with live DPR as well
      const buf = (st as unknown as { bufferCanvas?: { setPixelRatio?: (r: number) => void } }).bufferCanvas;
      buf?.setPixelRatio?.(dpr);
      st.size({ width: w, height: h });
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      bgSigRef.current = '';
      // Synchronous clean redraw after returning from background / bfcache / DPR change
      st.batchDraw();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestAnimationFrame(forceFullRepaint);
      }
    };
    const onPageShow = () => {
      requestAnimationFrame(forceFullRepaint);
    };
    const onWindowResize = () => {
      forceFullRepaint();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('resize', onWindowResize);
    window.visualViewport?.addEventListener('resize', onWindowResize);

    // Watch DPR changes (e.g. zoom / moving window across monitors / mobile orientation)
    let dprMq: MediaQueryList | null = null;
    const bindDprListener = () => {
      dprMq?.removeEventListener('change', onDprChange);
      if (typeof window.matchMedia === 'function') {
        dprMq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
        dprMq.addEventListener('change', onDprChange);
      }
    };
    const onDprChange = () => {
      forceFullRepaint();
      bindDprListener();
    };
    bindDprListener();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('resize', onWindowResize);
      window.visualViewport?.removeEventListener('resize', onWindowResize);
      dprMq?.removeEventListener('change', onDprChange);
      cacheRef.current.clear();
      stage.destroy();
      stageRef.current = null;
      bgLayerRef.current = null;
      contentLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    stageRef.current?.size(size);
  }, [size]);

  const drawScene = useCallback(() => {
    const stage = stageRef.current;
    const bgLayer = bgLayerRef.current;
    const contentLayer = contentLayerRef.current;
    if (!stage || !bgLayer || !contentLayer) return;

    const frameStart = performance.now();
    stage.position({ x: camera.x, y: camera.y });
    stage.scale({ x: camera.zoom, y: camera.zoom });

    const boardW = toCssPx(doc.document.width, doc.document.unit);
    const boardH = toCssPx(doc.document.height, doc.document.unit);

    // Performance: cache static bgLayer (artboard + panels + support grid) so dragging nodes
    // never destroys and regenerates dozens of grid lines on every pointer move.
    const showGrid = doc.document.grid.enabled && doc.nodeOrder.length < 200;
    const stepCss = toCssPx(doc.document.grid.spacing, doc.document.unit === 'px' ? 'px' : 'mm');
    const gridBucket = Math.round(camera.zoom * 20);
    const bgSig = `${boardW}x${boardH}|${doc.document.backgroundColor}|${showGrid ? 1 : 0}|${stepCss}|${gridBucket}|${JSON.stringify(doc.panels)}`;

    if (bgSig !== bgSigRef.current) {
      bgSigRef.current = bgSig;
      bgLayer.destroyChildren();
      bgLayer.add(
        new Konva.Rect({
          x: 0,
          y: 0,
          width: boardW,
          height: boardH,
          fill: doc.document.backgroundColor,
          stroke: '#cbd5e1',
          strokeWidth: 1 / camera.zoom,
          cornerRadius: 2,
          shadowColor: 'rgba(15, 23, 42, 0.12)',
          shadowBlur: 24,
          shadowOffsetY: 8,
          shadowForStrokeEnabled: false,
          perfectDrawEnabled: false
        })
      );

      for (const panel of doc.panels) {
        bgLayer.add(
          new Konva.Rect({
            x: panel.x,
            y: panel.y,
            width: panel.width,
            height: panel.height,
            fill: panel.backgroundColor ?? 'transparent',
            stroke: '#d5dde7',
            strokeWidth: 1,
            cornerRadius: 6
          })
        );
        bgLayer.add(
          new Konva.Text({
            x: panel.x + 12,
            y: panel.y + 10,
            text: panel.label,
            fontSize: 15,
            fontStyle: 'bold',
            fontFamily: 'Inter, Segoe UI, Liberation Sans, Arial, sans-serif',
            fill: '#0f172a'
          })
        );
      }

      // Draw support grid ON TOP of panel backgrounds so it stays visible across panels
      // (still behind all user elements on contentLayer, and never exported).
      if (showGrid && stepCss * camera.zoom >= 8) {
        for (let gx = stepCss; gx < boardW; gx += stepCss) {
          bgLayer.add(
            new Konva.Line({
              points: [gx, 0, gx, boardH],
              stroke: '#cbd5e1',
              opacity: 0.5,
              strokeWidth: 1 / camera.zoom
            })
          );
        }
        for (let gy = stepCss; gy < boardH; gy += stepCss) {
          bgLayer.add(
            new Konva.Line({
              points: [0, gy, boardW, gy],
              stroke: '#cbd5e1',
              opacity: 0.5,
              strokeWidth: 1 / camera.zoom
            })
          );
        }
      }
      bgLayer.batchDraw();
    }

    const worldRect = getVisibleWorldRect(camera, size.width, size.height, 96);
    const nodeIds = enableCulling ? cullNodesToViewport(doc, worldRect) : doc.nodeOrder;

    contentLayer.destroyChildren();
    const cache = cacheRef.current;

    for (const id of nodeIds) {
      const node = doc.nodes[id];
      if (!node || !node.visible) continue;

      if (node.type === 'shape') {
        const s = node as ShapeNode;
        const dash = s.strokeStyle === 'dashed' ? [s.strokeWidth * 4, s.strokeWidth * 2.5] : undefined;
        if (s.shapeKind === 'ellipse') {
          contentLayer.add(
            new Konva.Ellipse({
              x: s.x + s.width / 2,
              y: s.y + s.height / 2,
              radiusX: s.width / 2,
              radiusY: s.height / 2,
              fill: s.fill,
              stroke: s.stroke,
              strokeWidth: s.strokeWidth,
              dash,
              opacity: s.opacity
            })
          );
        } else if (s.shapeKind === 'polygon') {
          contentLayer.add(
            new Konva.Line({
              points: [s.x + s.width / 2, s.y, s.x + s.width, s.y + s.height, s.x, s.y + s.height],
              closed: true,
              fill: s.fill,
              stroke: s.stroke,
              strokeWidth: s.strokeWidth,
              dash,
              opacity: s.opacity
            })
          );
        } else {
          contentLayer.add(
            new Konva.Rect({
              x: s.x,
              y: s.y,
              width: s.width,
              height: s.height,
              cornerRadius: s.shapeKind === 'roundedRect' ? s.cornerRadius : 0,
              fill: s.fill,
              stroke: s.stroke,
              strokeWidth: s.strokeWidth,
              dash,
              rotation: s.rotation,
              opacity: s.opacity
            })
          );
        }
      } else if (node.type === 'text') {
        const t = node as TextNode;
        const fontSizePx = ptToCssPx(t.fontSizePt);
        const lineStepPx = fontSizePx * t.lineHeight;
        const baselineOff = textBaselineOffsetPx(fontSizePx, t.lineHeight);
        // True WYSIWYG scientific text rendering: real subscript/superscript runs
        // with word wrapping & alignment matching SVG/PNG/PDF exports pixel-for-pixel.
        contentLayer.add(
          new Konva.Shape({
            x: t.x,
            y: t.y,
            width: t.width,
            height: t.height,
            rotation: t.rotation,
            opacity: t.opacity,
            sceneFunc: (ctx) => {
              const rawCtx = ctx._context;
              rawCtx.fillStyle = t.fill;
              rawCtx.textBaseline = 'alphabetic';
              rawCtx.textAlign = 'left';

              const measureRun = (text: string, script: 'normal' | 'sub' | 'super', bold?: boolean, italic?: boolean) => {
                const sz = script === 'normal' ? fontSizePx : fontSizePx * 0.72;
                const w = bold ? 'bold' : t.fontWeight;
                const st = italic ? 'italic' : t.fontStyle;
                rawCtx.font = `${st} ${w} ${sz}px ${t.fontFamily}`;
                return rawCtx.measureText(text).width;
              };

              type StyledTok = { text: string; script: 'normal' | 'sub' | 'super'; bold?: boolean; italic?: boolean; w: number };
              const wrappedLines: StyledTok[][] = [];
              const maxLineW = Math.max(24, t.width);

              for (const rawLine of t.text.split(/\r?\n/)) {
                const runs = parseScientificRuns(rawLine);
                if (runs.length === 0 || (runs.length === 1 && runs[0]!.text === '')) {
                  wrappedLines.push([]);
                  continue;
                }
                let curLine: StyledTok[] = [];
                let curW = 0;

                for (const run of runs) {
                  // Split preserving whitespace so wrapping matches CSS word wrap
                  const pieces = run.text.split(/(\s+)/).filter((p) => p.length > 0);
                  for (const piece of pieces) {
                    const isSpace = /^\s+$/.test(piece);
                    const pw = measureRun(piece, run.script, run.bold, run.italic);
                    if (!isSpace && curW > 0 && curW + pw > maxLineW) {
                      wrappedLines.push(curLine);
                      curLine = [];
                      curW = 0;
                    }
                    if (isSpace && curW === 0) continue;
                    curLine.push({ text: piece, script: run.script, bold: run.bold, italic: run.italic, w: pw });
                    curW += pw;
                  }
                }
                wrappedLines.push(curLine);
              }

              wrappedLines.forEach((lineTokens, li) => {
                const totalW = lineTokens.reduce((acc, tok) => acc + tok.w, 0);
                let cursorX =
                  t.textAlign === 'center'
                    ? (t.width - totalW) / 2
                    : t.textAlign === 'right'
                    ? t.width - totalW
                    : 0;
                const yBase = baselineOff + li * lineStepPx;

                for (const tok of lineTokens) {
                  const sz = tok.script === 'normal' ? fontSizePx : fontSizePx * 0.72;
                  const w = tok.bold ? 'bold' : t.fontWeight;
                  const st = tok.italic ? 'italic' : t.fontStyle;
                  const yShift = tok.script === 'sub' ? fontSizePx * 0.22 : tok.script === 'super' ? -fontSizePx * 0.32 : 0;
                  rawCtx.font = `${st} ${w} ${sz}px ${t.fontFamily}`;
                  rawCtx.fillText(tok.text, cursorX, yBase + yShift);
                  cursorX += tok.w;
                }
              });
            }
          })
        );
      } else if (node.type === 'connector') {
        const c = node as ConnectorNode;
        const g = computeConnectorGeometry(c);
        contentLayer.add(
          new Konva.Path({
            data: g.d,
            stroke: c.stroke,
            strokeWidth: c.strokeWidth,
            lineCap: 'round',
            lineJoin: 'round',
            dash: c.strokeStyle === 'dashed' ? [c.strokeWidth * 4.5, c.strokeWidth * 3] : undefined,
            opacity: c.opacity
          })
        );
        addKonvaMarker(contentLayer, c.startMarker, g.startX, g.startY, g.startAngle, c.stroke, c.strokeWidth);
        addKonvaMarker(contentLayer, c.endMarker, g.endX, g.endY, g.endAngle, c.stroke, c.strokeWidth);
      } else if (node.type === 'pathBrush') {
        const pb = node as PathBrushNode;
        const prims = buildPathBrushPrimitives(pb);
        for (const p of prims) {
          if (p.kind === 'line') {
            contentLayer.add(
              new Konva.Line({
                points: [p.x1, p.y1, p.x2, p.y2],
                stroke: p.stroke,
                strokeWidth: p.strokeWidth,
                lineCap: 'round',
                opacity: (p.opacity ?? 1) * pb.opacity
              })
            );
          } else if (p.kind === 'circle') {
            contentLayer.add(
              new Konva.Circle({
                x: p.cx,
                y: p.cy,
                radius: p.r,
                fill: p.fill,
                stroke: p.stroke,
                strokeWidth: p.strokeWidth ?? 0,
                opacity: (p.opacity ?? 1) * pb.opacity
              })
            );
          } else if (p.kind === 'ellipse') {
            contentLayer.add(
              new Konva.Ellipse({
                x: p.cx,
                y: p.cy,
                radiusX: p.rx,
                radiusY: p.ry,
                rotation: p.rotationDeg,
                fill: p.fill,
                stroke: p.stroke,
                strokeWidth: p.strokeWidth ?? 0,
                opacity: (p.opacity ?? 1) * pb.opacity
              })
            );
          } else {
            const flat: number[] = [];
            for (const pt of p.points) {
              flat.push(pt.x, pt.y);
            }
            contentLayer.add(
              new Konva.Line({
                points: flat,
                closed: Boolean(p.closed),
                fill: p.fill,
                stroke: p.stroke,
                strokeWidth: p.strokeWidth,
                lineCap: p.lineCap ?? 'round',
                lineJoin: 'round',
                opacity: (p.opacity ?? 1) * pb.opacity
              })
            );
          }
        }
      } else if (node.type === 'scaleBar') {
        const b = node as ScaleBarNode;
        const barY = b.y + b.height - b.thickness;
        contentLayer.add(new Konva.Rect({ x: b.x, y: barY, width: b.width, height: b.thickness, fill: b.color }));
        contentLayer.add(
          new Konva.Text({
            x: b.x,
            y: Math.max(b.y, barY - 14),
            width: b.width,
            text: b.label,
            fontSize: 11,
            fontStyle: 'bold',
            fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
            fill: b.color,
            align: 'center'
          })
        );
      } else if (node.type === 'group') {
        contentLayer.add(
          new Konva.Rect({
            x: node.x,
            y: node.y,
            width: node.width,
            height: node.height,
            stroke: '#94a3b8',
            strokeWidth: 1 / camera.zoom,
            dash: [4 / camera.zoom, 3 / camera.zoom]
          })
        );
      } else if (node.type === 'icon') {
        const ic = node as IconNode;
        const rawSvg = svgAssets[ic.assetId];
        if (!rawSvg) {
          contentLayer.add(
            new Konva.Rect({
              x: ic.x,
              y: ic.y,
              width: ic.width,
              height: ic.height,
              fill: '#f1f5f9',
              stroke: '#cbd5e1',
              strokeWidth: 1,
              cornerRadius: 4
            })
          );
          continue;
        }

        const displayPx = Math.max(ic.width, ic.height) * camera.zoom * (window.devicePixelRatio || 1);
        const lod = selectLodBucket(displayPx);
        const bmp = cache.ensure(ic.assetId, rawSvg, ic.sourceViewBox, ic.colorOverrides, lod, () => {
          if (redrawRef.current) requestAnimationFrame(() => redrawRef.current?.());
          else bumpBitmapVersion();
        });

        if (bmp) {
          contentLayer.add(
            new Konva.Image({
              x: ic.x + (ic.flipX ? ic.width * ic.scaleX : 0),
              y: ic.y + (ic.flipY ? ic.height * ic.scaleY : 0),
              width: ic.width,
              height: ic.height,
              image: bmp as CanvasImageSource,
              rotation: ic.rotation,
              scaleX: ic.scaleX * (ic.flipX ? -1 : 1),
              scaleY: ic.scaleY * (ic.flipY ? -1 : 1),
              opacity: ic.opacity,
              listening: false
            })
          );
        } else {
          contentLayer.add(
            new Konva.Rect({
              x: ic.x,
              y: ic.y,
              width: ic.width,
              height: ic.height,
              fill: '#e2e8f0',
              cornerRadius: 4,
              opacity: 0.45
            })
          );
        }
      }
    }

    contentLayer.batchDraw();

    const frameEnd = performance.now();
    const dt = frameEnd - frameStart;
    const wallDt = Math.max(0.1, frameEnd - lastFrameRef.current);
    lastFrameRef.current = frameEnd;

    const samples = frameSamplesRef.current;
    samples.push(dt);
    if (samples.length > 90) samples.shift();
    const sorted = [...samples].sort((a, b) => a - b);
    const p50 = percentile(sorted, 50);
    const cacheStats = cache.getStats();

    // Report real animation FPS during active pan/zoom sweep; when idle/discrete
    // edits happen, report sustainable FPS capacity from actual render time `p50`.
    const measuredFps = sweeping
      ? Math.round(Math.min(120, 1000 / wallDt))
      : Math.round(Math.min(60, 1000 / Math.max(16.6, p50 || dt)));

    frameCountRef.current += 1;
    const visChanged = nodeIds.length !== lastVisibleRef.current;
    lastVisibleRef.current = nodeIds.length;
    if (visChanged || frameCountRef.current < 8 || frameCountRef.current % 4 === 0) {
      updateMetrics({
        fps: measuredFps,
        frameMsP50: Math.round(p50 * 100) / 100,
        frameMsP95: Math.round(percentile(sorted, 95) * 100) / 100,
        totalNodes: doc.nodeOrder.length,
        visibleNodes: nodeIds.length,
        cacheEntries: cacheStats.entries,
        cacheMb: Math.round((cacheStats.estimatedBytes / (1024 * 1024)) * 10) / 10,
        cacheHits: cacheStats.hits,
        cacheMisses: cacheStats.misses
      });
    }
  }, [doc, svgAssets, camera, size, enableCache, enableCulling, bitmapVersion, sweeping, updateMetrics, bumpBitmapVersion]);

  redrawRef.current = drawScene;
  useEffect(() => {
    const id = requestAnimationFrame(drawScene);
    return () => cancelAnimationFrame(id);
  }, [drawScene]);

  const fitToView = useCallback(() => {
    const boardW = toCssPx(doc.document.width, doc.document.unit);
    const boardH = toCssPx(doc.document.height, doc.document.unit);
    const rulerPad = showRulers ? 24 : 0;
    const padX = size.width < 520 ? 20 : 48;
    const padY = size.width < 520 ? 48 : 52;
    const availW = Math.max(80, size.width - rulerPad - padX * 2);
    const availH = Math.max(80, size.height - rulerPad - padY * 2);
    const nextZoom = Math.max(0.15, Math.min(1.35, Math.min(availW / boardW, availH / boardH)));
    setCamera({
      x: Math.round(rulerPad + (size.width - rulerPad - boardW * nextZoom) / 2),
      y: Math.round(rulerPad + (size.height - rulerPad - boardH * nextZoom) / 2),
      zoom: nextZoom
    });
  }, [doc.document.width, doc.document.height, doc.document.unit, showRulers, size.width, size.height, setCamera]);

  // Auto-center and fit the artboard once viewport measures accurately, and whenever page size changes
  useEffect(() => {
    if (size.width <= 120 || size.height <= 120) return;
    const boardSig = `${doc.document.width}x${doc.document.height}${doc.document.unit}`;
    if (!hasInitialFitRef.current || boardSig !== lastBoardSigRef.current) {
      hasInitialFitRef.current = true;
      lastBoardSigRef.current = boardSig;
      fitToView();
    }
  }, [size.width, size.height, doc.document.width, doc.document.height, doc.document.unit, fitToView]);

  // Allow keyboard shortcuts (Ctrl+0 / Ctrl+1) in App.tsx to trigger Fit / 100%
  useEffect(() => {
    const onFit = () => fitToView();
    const onActual = () => {
      const bw = toCssPx(doc.document.width, doc.document.unit);
      const bh = toCssPx(doc.document.height, doc.document.unit);
      setCamera({
        x: Math.round((size.width - bw) / 2),
        y: Math.round((size.height - bh) / 2),
        zoom: 1
      });
    };
    window.addEventListener('scirender:fit', onFit);
    window.addEventListener('scirender:zoom-100', onActual);
    return () => {
      window.removeEventListener('scirender:fit', onFit);
      window.removeEventListener('scirender:zoom-100', onActual);
    };
  }, [fitToView, doc.document.width, doc.document.height, doc.document.unit, size.width, size.height, setCamera]);

  const zoomBy = useCallback(
    (factor: number) => {
      const cx = size.width / 2;
      const cy = size.height / 2;
      const worldX = (cx - camera.x) / camera.zoom;
      const worldY = (cy - camera.y) / camera.zoom;
      const nextZoom = Math.max(0.12, Math.min(6, camera.zoom * factor));
      setCamera({ x: cx - worldX * nextZoom, y: cy - worldY * nextZoom, zoom: nextZoom });
    },
    [size.width, size.height, camera, setCamera]
  );

  const runPanZoomSweep = useCallback(() => {
    if (sweeping) return;
    setSweeping(true);
    frameSamplesRef.current = [];
    const startCam = useEditorStore.getState().camera;
    const startTime = performance.now();
    const duration = 2200;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const wave = Math.sin(t * Math.PI * 2);
      const zoom = 0.35 + (1 - Math.cos(t * Math.PI * 2)) * 0.48;
      setCamera({ x: startCam.x + wave * 280, y: startCam.y - Math.abs(wave) * 200, zoom });
      if (t < 1) requestAnimationFrame(step);
      else {
        setCamera(startCam);
        setSweeping(false);
      }
    };
    requestAnimationFrame(step);
  }, [sweeping, setCamera]);

  const hitTestWorld = useCallback(
    (worldX: number, worldY: number): SceneNode | null => {
      for (let i = doc.nodeOrder.length - 1; i >= 0; i--) {
        const id = doc.nodeOrder[i];
        if (!id) continue;
        const n = doc.nodes[id];
        if (!n || !n.visible) continue;
        if (n.type === 'connector') {
          if (hitTestConnector(n, worldX, worldY, Math.max(8, 10 / camera.zoom))) return n;
          continue;
        }
        if (worldX >= n.x && worldX <= n.x + n.width && worldY >= n.y && worldY <= n.y + n.height) {
          return n;
        }
      }
      return null;
    },
    [doc, camera.zoom]
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const isTouch = e.pointerType === 'touch';

    // Track multi-touch pointers for native pinch-to-zoom & 2-finger pan
    if (isTouch) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size === 2) {
        // Cancel any single-finger drag/marquee cleanly when entering pinch gesture
        if (interactionRef.current) {
          const k = interactionRef.current.kind;
          if (k === 'drag-node' || k === 'resize-node' || k === 'drag-endpoint' || k === 'drag-bezier' || k === 'drag-annotation') {
            endDrag();
          }
          interactionRef.current = null;
          setMarquee(null);
          setDraftConnector(null);
          setDraftBrushPts(null);
          setSnapGuides([]);
          setResizeHud(null);
          setEndpointHud(null);
          setInsertionPreview(null);
          setUnlinkDragBadge(null);
          setDraggingEndpoint(null);
          setHoveredPort(null);
        }
        const pts = Array.from(activeTouchesRef.current.values());
        const p1 = pts[0]!;
        const p2 = pts[1]!;
        const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const midX = (p1.x + p2.x) / 2 - rect.left;
        const midY = (p1.y + p2.y) / 2 - rect.top;
        pinchRef.current = {
          startDist: dist,
          startZoom: camera.zoom,
          worldMidX: (midX - camera.x) / camera.zoom,
          worldMidY: (midY - camera.y) / camera.zoom
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        return;
      }
      if (activeTouchesRef.current.size > 2) return;
    }

    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const worldX = (sx - camera.x) / camera.zoom;
    const worldY = (sy - camera.y) / camera.zoom;

    const currentTool = useEditorStore.getState().tool;
    if (currentTool === 'comment') {
      e.preventDefault();
      e.stopPropagation();
      addAnnotation(worldX, worldY, '');
      return;
    }
    if (currentTool === 'text') {
      addText('Novo texto', worldX, worldY);
      return;
    }
    if (currentTool === 'shape') {
      addShape('roundedRect', worldX - 48, worldY - 32);
      return;
    }
    if (currentTool === 'connector') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const port = findNearestAnchorPort(worldX, worldY, doc, new Set(), (isTouch ? 30 : 22) / camera.zoom);
      const source: ConnectorAnchor = port
        ? { nodeId: port.nodeId, side: port.side, relX: port.relX, relY: port.relY, x: port.x, y: port.y }
        : { nodeId: null, side: 'custom', relX: 0.5, relY: 0.5, x: Math.round(worldX * 10) / 10, y: Math.round(worldY * 10) / 10 };
      setHoveredPort(port);
      setDraftConnector({ source, curX: source.x, curY: source.y });
      interactionRef.current = { kind: 'draw-connector', source };
      return;
    }
    if (tool === 'pathBrush') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const startPt = { x: Math.round(worldX * 10) / 10, y: Math.round(worldY * 10) / 10 };
      setDraftBrushPts([startPt]);
      interactionRef.current = { kind: 'draw-brush', points: [startPt] };
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (spacePressed || tool === 'pan' || e.button === 1) {
      interactionRef.current = { kind: 'pan', startClientX: e.clientX, startClientY: e.clientY, startCamX: camera.x, startCamY: camera.y };
      return;
    }

    // Check if user grabbed a corner resize handle on a single selected non-connector node
    if (selectedNodeIds.length === 1) {
      const sel = doc.nodes[selectedNodeIds[0]!];
      if (sel && sel.type !== 'connector' && !sel.locked && !sel.sizeLocked) {
        const hitR = (isTouch ? 20 : 9) / camera.zoom;
        const corners: ReadonlyArray<{ corner: 'nw' | 'ne' | 'sw' | 'se'; cx: number; cy: number }> = [
          { corner: 'nw', cx: sel.x, cy: sel.y },
          { corner: 'ne', cx: sel.x + sel.width, cy: sel.y },
          { corner: 'sw', cx: sel.x, cy: sel.y + sel.height },
          { corner: 'se', cx: sel.x + sel.width, cy: sel.y + sel.height }
        ];
        const hitCorner = corners.find((c) => Math.hypot(c.cx - worldX, c.cy - worldY) <= hitR);
        if (hitCorner) {
          commandManager.beginTransaction(`Redimensionar ${sel.name ?? sel.id}`);
          interactionRef.current = {
            kind: 'resize-node',
            nodeId: sel.id,
            corner: hitCorner.corner,
            startClientX: e.clientX,
            startClientY: e.clientY,
            startX: sel.x,
            startY: sel.y,
            startW: sel.width,
            startH: sel.height
          };
          return;
        }
      }
    }

    // Check if user grabbed an endpoint handle of the currently selected connector
    if (selectedNodeIds.length === 1) {
      const sel = doc.nodes[selectedNodeIds[0]!];
      if (sel && sel.type === 'connector' && !sel.locked) {
        const hitR = (isTouch ? 24 : 14) / camera.zoom;
        if (Math.hypot(sel.sourceAnchor.x - worldX, sel.sourceAnchor.y - worldY) <= hitR) {
          setActiveEndpoint({ connId: sel.id, end: 'source' });
          commandManager.beginTransaction('Mover origem da seta');
          setDraggingEndpoint({ connId: sel.id, end: 'source' });
          interactionRef.current = { kind: 'drag-endpoint', connId: sel.id, end: 'source' };
          return;
        }
        if (Math.hypot(sel.targetAnchor.x - worldX, sel.targetAnchor.y - worldY) <= hitR) {
          setActiveEndpoint({ connId: sel.id, end: 'target' });
          commandManager.beginTransaction('Mover destino da seta');
          setDraggingEndpoint({ connId: sel.id, end: 'target' });
          interactionRef.current = { kind: 'drag-endpoint', connId: sel.id, end: 'target' };
          return;
        }
      }
    }

    if (e.button === 2) return; // Right-click opens context menu

    const hit = hitTestWorld(worldX, worldY);
    if (hit) {
      const alreadyMulti = selectedNodeIds.length > 1 && selectedNodeIds.includes(hit.id);
      if (!alreadyMulti) {
        selectNode(hit.id, e.shiftKey);
      }
      if (!hit.locked) {
        beginDrag(hit.id);
        const dragIds = alreadyMulti ? selectedNodeIds : null;
        let multiStarts: Record<string, { x: number; y: number; points?: Point2D[]; sx?: number; sy?: number; tx?: number; ty?: number; cps?: Point2D[] }> | undefined;
        if (dragIds && dragIds.length > 1) {
          multiStarts = {};
          for (const did of dragIds) {
            const dn = doc.nodes[did];
            if (!dn || dn.locked) continue;
            multiStarts[did] = {
              x: dn.x,
              y: dn.y,
              ...(dn.type === 'pathBrush' ? { points: dn.points.map((p) => ({ ...p })) } : {}),
              ...(dn.type === 'connector'
                ? {
                    sx: dn.sourceAnchor.x,
                    sy: dn.sourceAnchor.y,
                    tx: dn.targetAnchor.x,
                    ty: dn.targetAnchor.y,
                    cps: dn.controlPoints.map((p) => ({ ...p }))
                  }
                : {})
            };
          }
        }
        interactionRef.current = {
          kind: 'drag-node',
          nodeId: hit.id,
          startClientX: e.clientX,
          startClientY: e.clientY,
          startNodeX: hit.x,
          startNodeY: hit.y,
          multiStarts,
          hadAnchoredOnDown:
            !multiStarts &&
            hit.type !== 'connector' &&
            hit.type !== 'group' &&
            countNodeAnchoredConnectors(doc, hit.id) > 0,
          unlinkedDuringDrag: false
        };
      }
    } else {
      if (isTouch) {
        const now = Date.now();
        if (now - lastEmptyTapRef.current < 320) {
          lastEmptyTapRef.current = 0;
          if (Math.abs(camera.zoom - 1) < 0.08) fitToView();
          else {
            const bw = toCssPx(doc.document.width, doc.document.unit);
            const bh = toCssPx(doc.document.height, doc.document.unit);
            setCamera({
              x: Math.round((size.width - bw) / 2),
              y: Math.round((size.height - bh) / 2),
              zoom: 1
            });
          }
          return;
        }
        lastEmptyTapRef.current = now;
      }
      if (!e.shiftKey) selectNode(null);
      if (isTouch) {
        // On phones, single-finger drag on empty space pans smoothly instead of drawing a rubber-band box
        interactionRef.current = {
          kind: 'pan',
          startClientX: e.clientX,
          startClientY: e.clientY,
          startCamX: camera.x,
          startCamY: camera.y
        };
      } else {
        setMarquee({ x1: worldX, y1: worldY, x2: worldX, y2: worldY });
        interactionRef.current = {
          kind: 'marquee',
          startWorldX: worldX,
          startWorldY: worldY,
          curWorldX: worldX,
          curWorldY: worldY,
          additive: e.shiftKey
        };
      }
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (e.pointerType === 'touch' && activeTouchesRef.current.has(e.pointerId)) {
      activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activeTouchesRef.current.size >= 2 && pinchRef.current && rect) {
        const pts = Array.from(activeTouchesRef.current.values());
        const p1 = pts[0]!;
        const p2 = pts[1]!;
        const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const midX = (p1.x + p2.x) / 2 - rect.left;
        const midY = (p1.y + p2.y) / 2 - rect.top;
        const nextZoom = Math.max(0.15, Math.min(6, pinchRef.current.startZoom * (dist / pinchRef.current.startDist)));
        setCamera({
          x: midX - pinchRef.current.worldMidX * nextZoom,
          y: midY - pinchRef.current.worldMidY * nextZoom,
          zoom: nextZoom
        });
        if (!touchTipDismissed) dismissTouchTip();
        return;
      }
    }
    const act = interactionRef.current;

    if (rect && showRulers) {
      const cwx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const cwy = (e.clientY - rect.top - camera.y) / camera.zoom;
      setCursorWorld({ x: cwx, y: cwy });
    }

    if (act?.kind === 'drag-guide' && rect) {
      const pos =
        act.axis === 'x'
          ? (e.clientX - rect.left - camera.x) / camera.zoom
          : (e.clientY - rect.top - camera.y) / camera.zoom;
      moveUserGuide(act.guideId, pos);
      setActiveGuideDrag({ id: act.guideId, axis: act.axis, position: pos });
      return;
    }

    if (act?.kind === 'drag-custom-anchor' && rect) {
      const targetNode = doc.nodes[act.nodeId];
      if (!targetNode) return;
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      const snapped = computeAnchorSnapGuides(targetNode, wx, wy, doc, {
        thresholdPx: 7 / camera.zoom,
        disableSnap: e.altKey,
        ignoreAnchorId: act.anchorId
      });
      let finalX = snapped.x;
      let finalY = snapped.y;
      const guides = [...snapped.guides];
      if (!e.altKey && userGuides.length > 0) {
        const tol = 7 / camera.zoom;
        for (const ug of userGuides) {
          if (ug.axis === 'x' && Math.abs(wx - ug.position) <= tol && !guides.some((g) => g.axis === 'x')) {
            finalX = ug.position;
            guides.push({ axis: 'x', kind: 'other-anchor', position: ug.position, start: Math.min(finalY, 0), end: Math.max(finalY, boardH) });
          } else if (ug.axis === 'y' && Math.abs(wy - ug.position) <= tol && !guides.some((g) => g.axis === 'y')) {
            finalY = ug.position;
            guides.push({ axis: 'y', kind: 'other-anchor', position: ug.position, start: Math.min(finalX, 0), end: Math.max(finalX, boardW) });
          }
        }
      }
      const finalRel = finalX !== snapped.x || finalY !== snapped.y
        ? computeAnchorSnapGuides(targetNode, finalX, finalY, doc, { disableSnap: true })
        : snapped;
      setAnchorSnapGuides(guides);
      setAnchorHoverPt({ x: finalRel.x, y: finalRel.y, relX: finalRel.relX, relY: finalRel.relY });
      moveCustomAnchor(act.nodeId, act.anchorId, finalRel.relX, finalRel.relY, false);
      return;
    }

    // Live alignment guides while hovering to add a new custom anchor point
    if (!act && editingAnchorsNodeId && rect) {
      const editNode = doc.nodes[editingAnchorsNodeId];
      if (editNode && editNode.type !== 'connector') {
        const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
        const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
        const snapped = computeAnchorSnapGuides(editNode, wx, wy, doc, {
          thresholdPx: 7 / camera.zoom,
          disableSnap: e.altKey
        });
        setAnchorSnapGuides(snapped.guides);
        setAnchorHoverPt({ x: snapped.x, y: snapped.y, relX: snapped.relX, relY: snapped.relY });
        return;
      }
    }

    // Show magnetic anchor ports while hovering with the connector tool
    if (!act && tool === 'connector' && rect) {
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      setHoveredPort(findNearestAnchorPort(wx, wy, doc, new Set(), 22 / camera.zoom));
      return;
    }

    if (!act) return;
    if (act.kind === 'draw-connector' && rect) {
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      const port = findNearestAnchorPort(wx, wy, doc, new Set(), 22 / camera.zoom);
      setHoveredPort(port);
      setDraftConnector({ source: act.source, curX: port ? port.x : wx, curY: port ? port.y : wy });
      return;
    }
    if (act.kind === 'drag-endpoint' && rect) {
      let wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      let wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      const conn = doc.nodes[act.connId] as ConnectorNode | undefined;
      const otherAnchor = conn ? (act.end === 'source' ? conn.targetAnchor : conn.sourceAnchor) : null;

      // Priority 1: Magnetic port snap (unless Alt is held)
      const port = !e.altKey
        ? findNearestAnchorPort(wx, wy, doc, new Set([act.connId]), 15 / camera.zoom)
        : null;
      setHoveredPort(port);

      let guideX: number | null = null;
      let guideY: number | null = null;
      let matchedLen = false;
      let matchedDir = false;
      const matchedBoxes: Array<{ x: number; y: number; w: number; h: number }> = [];
      const matchedArrows: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

      if (port) {
        wx = port.x;
        wy = port.y;
        const pNode = doc.nodes[port.nodeId];
        if (pNode) {
          matchedBoxes.push({ x: pNode.x, y: pNode.y, w: pNode.width, h: pNode.height });
        }
      } else if (snapEnabled && !e.altKey && otherAnchor) {
        const tol = 6 / camera.zoom;
        // Snap perfectly horizontal/vertical with the arrow's own opposite endpoint
        if (Math.abs(wx - otherAnchor.x) <= tol) {
          wx = otherAnchor.x;
          guideX = otherAnchor.x;
        }
        if (Math.abs(wy - otherAnchor.y) <= tol) {
          wy = otherAnchor.y;
          guideY = otherAnchor.y;
        }
        const curLen = Math.hypot(wx - otherAnchor.x, wy - otherAnchor.y);
        const curAng = ((Math.atan2(wy - otherAnchor.y, wx - otherAnchor.x) * 180) / Math.PI + 360) % 360;

        // Also snap to edges/centers of other elements and other connector endpoints
        for (const oid of doc.nodeOrder) {
          if (oid === act.connId) continue;
          const o = doc.nodes[oid];
          if (!o || !o.visible) continue;
          if (o.type === 'connector') {
            let refHit = false;
            if (guideX === null && Math.abs(wx - o.sourceAnchor.x) <= tol) {
              wx = o.sourceAnchor.x;
              guideX = o.sourceAnchor.x;
              refHit = true;
            }
            if (guideX === null && Math.abs(wx - o.targetAnchor.x) <= tol) {
              wx = o.targetAnchor.x;
              guideX = o.targetAnchor.x;
              refHit = true;
            }
            if (guideY === null && Math.abs(wy - o.sourceAnchor.y) <= tol) {
              wy = o.sourceAnchor.y;
              guideY = o.sourceAnchor.y;
              refHit = true;
            }
            if (guideY === null && Math.abs(wy - o.targetAnchor.y) <= tol) {
              wy = o.targetAnchor.y;
              guideY = o.targetAnchor.y;
              refHit = true;
            }
            const oDx = o.targetAnchor.x - o.sourceAnchor.x;
            const oDy = o.targetAnchor.y - o.sourceAnchor.y;
            const oLen = Math.hypot(oDx, oDy);
            const oAng = ((Math.atan2(oDy, oDx) * 180) / Math.PI + 360) % 360;
            if (Math.abs(curLen - oLen) <= tol && oLen > 6) {
              matchedLen = true;
              refHit = true;
            }
            const angDiff = Math.min(Math.abs(curAng - oAng), 360 - Math.abs(curAng - oAng));
            const revDiff = Math.min(Math.abs(curAng - ((oAng + 180) % 360)), 360 - Math.abs(curAng - ((oAng + 180) % 360)));
            if ((angDiff <= 3 || revDiff <= 3) && oLen > 6 && curLen > 6) {
              matchedDir = true;
              refHit = true;
            }
            if (refHit) {
              matchedArrows.push({
                x1: o.sourceAnchor.x,
                y1: o.sourceAnchor.y,
                x2: o.targetAnchor.x,
                y2: o.targetAnchor.y
              });
            }
          } else {
            const xs = [o.x, o.x + o.width / 2, o.x + o.width];
            const ys = [o.y, o.y + o.height / 2, o.y + o.height];
            let boxHit = false;
            const hitX = xs.find((v) => Math.abs(wx - v) <= tol);
            if (hitX !== undefined) {
              if (guideX === null) {
                wx = hitX;
                guideX = hitX;
              }
              boxHit = true;
            }
            const hitY = ys.find((v) => Math.abs(wy - v) <= tol);
            if (hitY !== undefined) {
              if (guideY === null) {
                wy = hitY;
                guideY = hitY;
              }
              boxHit = true;
            }
            if (boxHit) {
              matchedBoxes.push({ x: o.x, y: o.y, w: o.width, h: o.height });
            }
          }
        }
      }

      if (otherAnchor) {
        const dxL = wx - otherAnchor.x;
        const dyL = wy - otherAnchor.y;
        const lengthMm = fromCssPx(Math.hypot(dxL, dyL), 'mm');
        const angleDeg = Math.round(((Math.atan2(dyL, dxL) * 180) / Math.PI + 360) % 360);
        setEndpointHud({
          x: wx,
          y: wy,
          lengthMm,
          angleDeg,
          guideX,
          guideY,
          matchedLen,
          matchedDir,
          matchedBoxes,
          matchedArrows
        });
      }

      const anchor: ConnectorAnchor = port
        ? {
            nodeId: port.nodeId,
            side: port.side,
            ...(port.isCustomPoint ? { anchorId: port.id } : {}),
            relX: port.relX,
            relY: port.relY,
            x: port.x,
            y: port.y
          }
        : { nodeId: null, side: 'custom', relX: 0.5, relY: 0.5, x: Math.round(wx * 10) / 10, y: Math.round(wy * 10) / 10 };
      attachConnectorEndpoint(act.connId, act.end, anchor, false);
      return;
    }
    if (act.kind === 'draw-brush' && rect) {
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      const last = act.points[act.points.length - 1];
      if (!last || Math.hypot(wx - last.x, wy - last.y) >= 4 / camera.zoom) {
        act.points.push({ x: wx, y: wy });
        setDraftBrushPts([...act.points]);
      }
      return;
    }

    if (act.kind === 'marquee' && rect) {
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      act.curWorldX = wx;
      act.curWorldY = wy;
      setMarquee({ x1: act.startWorldX, y1: act.startWorldY, x2: wx, y2: wy });
      return;
    }
    if (act.kind === 'resize-selection' && rect) {
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      const curW = Math.max(12, Math.abs(wx - act.anchorX));
      const curH = Math.max(12, Math.abs(wy - act.anchorY));
      const fx = act.startBoxW > 1 ? curW / act.startBoxW : 1;
      const fy = act.startBoxH > 1 ? curH / act.startBoxH : 1;
      const factor = Math.max(0.15, Math.min(6, Math.max(fx, fy)));
      scaleSelectionFromSnapshot(act.starts, factor, act.anchorX, act.anchorY);
      return;
    }
    if (act.kind === 'drag-bezier' && rect) {
      const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
      const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
      setConnectorControlPoint(act.connId, { x: wx, y: wy }, false);
      return;
    }
    if (
      act.kind === 'marquee' ||
      act.kind === 'drag-bezier' ||
      act.kind === 'drag-endpoint' ||
      act.kind === 'drag-custom-anchor' ||
      act.kind === 'drag-guide' ||
      act.kind === 'resize-selection' ||
      act.kind === 'draw-connector' ||
      act.kind === 'draw-brush'
    ) {
      return;
    }

    const dx = e.clientX - act.startClientX;
    const dy = e.clientY - act.startClientY;
    if (act.kind === 'drag-annotation') {
      moveAnnotation(act.annId, act.startX + dx / camera.zoom, act.startY + dy / camera.zoom);
      return;
    }
    if (act.kind === 'resize-node') {
      const dWx = dx / camera.zoom;
      const dWy = dy / camera.zoom;
      let nx = act.startX;
      let ny = act.startY;
      let nw = act.startW;
      let nh = act.startH;

      if (act.corner.includes('e')) nw = Math.max(16, act.startW + dWx);
      if (act.corner.includes('s')) nh = Math.max(12, act.startH + dWy);
      if (act.corner.includes('w')) {
        const clamped = Math.min(act.startW - 16, dWx);
        nx = act.startX + clamped;
        nw = act.startW - clamped;
      }
      if (act.corner.includes('n')) {
        const clamped = Math.min(act.startH - 12, dWy);
        ny = act.startY + clamped;
        nh = act.startH - clamped;
      }
      // Shift locks aspect ratio
      if (e.shiftKey && act.startW > 0 && act.startH > 0) {
        const ratio = act.startW / act.startH;
        const nextH = Math.max(12, nw / ratio);
        if (act.corner.includes('n')) ny = act.startY + (act.startH - nextH);
        nh = nextH;
      }

      // Canva-style matching height & width smart snapping guides
      const matchedH: Array<{ x: number; y: number; h: number }> = [];
      const matchedW: Array<{ x: number; y: number; w: number }> = [];
      if (snapEnabled && !e.altKey) {
        const tol = 6 / camera.zoom;
        const others = doc.nodeOrder
          .filter((id) => id !== act.nodeId)
          .map((id) => doc.nodes[id])
          .filter((n): n is SceneNode => Boolean(n && n.visible));

        if (!e.shiftKey) {
          let bestHDiff = tol;
          let targetH: number | null = null;
          for (const o of others) {
            const diff = Math.abs(nh - o.height);
            if (diff <= bestHDiff) {
              bestHDiff = diff;
              targetH = o.height;
            }
          }
          if (targetH !== null) {
            if (act.corner.includes('n')) ny = act.startY + (act.startH - targetH);
            nh = targetH;
          }

          let bestWDiff = tol;
          let targetW: number | null = null;
          for (const o of others) {
            const diff = Math.abs(nw - o.width);
            if (diff <= bestWDiff) {
              bestWDiff = diff;
              targetW = o.width;
            }
          }
          if (targetW !== null) {
            if (act.corner.includes('w')) nx = act.startX + (act.startW - targetW);
            nw = targetW;
          }
        }

        for (const o of others) {
          if (Math.abs(nh - o.height) <= 0.8) {
            matchedH.push({ x: o.x + o.width + 6 / camera.zoom, y: o.y, h: o.height });
          }
          if (Math.abs(nw - o.width) <= 0.8) {
            matchedW.push({ x: o.x, y: o.y + o.height + 6 / camera.zoom, w: o.width });
          }
        }
      }

      setResizeHud({ x: nx, y: ny, w: nw, h: nh, matchedH, matchedW });
      resizeTo(act.nodeId, nx, ny, nw, nh);
      return;
    }
    if (act.kind === 'pan') {
      if (e.pointerType === 'touch' && !touchTipDismissed && Math.hypot(dx, dy) > 10) {
        dismissTouchTip();
      }
      setCamera({ x: act.startCamX + dx, y: act.startCamY + dy, zoom: camera.zoom });
      return;
    }
    if (act.kind === 'drag-node') {
      if (act.multiStarts && Object.keys(act.multiStarts).length > 1) {
        setSnapGuides([]);
        setInsertionPreview(null);
        setUnlinkDragBadge(null);
        dragSelectionBy(act.multiStarts, dx / camera.zoom, dy / camera.zoom);
        return;
      }
      const ctrl = e.ctrlKey || e.metaKey;
      const moving = doc.nodes[act.nodeId];

      // Ctrl + drag on a connected single node past 5px threshold unlinks/bypasses it out of flow
      if (
        !act.unlinkedDuringDrag &&
        act.hadAnchoredOnDown &&
        ctrl &&
        !e.altKey &&
        Math.hypot(dx, dy) >= 5 &&
        moving &&
        moving.type !== 'connector' &&
        moving.type !== 'group' &&
        !moving.locked
      ) {
        const liveDoc = useEditorStore.getState().doc;
        if (countNodeAnchoredConnectors(liveDoc, act.nodeId) > 0) {
          const res = unlinkNodeConnectors(act.nodeId);
          if (res !== 'none') {
            act.unlinkedDuringDrag = true;
            act.unlinkedMode = res;
            setInsertionPreview(null);
          }
        }
      }

      let nextX = act.startNodeX + dx / camera.zoom;
      let nextY = act.startNodeY + dy / camera.zoom;
      if (snapEnabled && moving && moving.type !== 'connector' && moving.type !== 'pathBrush' && !e.altKey) {
        const boardW = toCssPx(doc.document.width, doc.document.unit);
        const boardH = toCssPx(doc.document.height, doc.document.unit);
        const targets = doc.nodeOrder
          .filter((id) => id !== act.nodeId)
          .map((id) => doc.nodes[id])
          .filter((n): n is SceneNode => Boolean(n && n.visible))
          .map((n) => ({ x: n.x, y: n.y, width: n.width, height: n.height }));
        const tol = 6 / camera.zoom;
        const snap = computeSmartSnap({ x: nextX, y: nextY, width: moving.width, height: moving.height }, targets, boardW, boardH, tol);
        nextX += snap.dx;
        nextY += snap.dy;
        const guides = [...snap.guides];

        // Snap edges and center against manual ruler guides
        if (userGuides.length > 0) {
          for (const ug of userGuides) {
            if (ug.axis === 'x') {
              const candXs = [nextX, nextX + moving.width / 2, nextX + moving.width];
              let bestDx: number | null = null;
              for (const cx of candXs) {
                const d = ug.position - cx;
                if (Math.abs(d) <= tol && (bestDx === null || Math.abs(d) < Math.abs(bestDx))) bestDx = d;
              }
              if (bestDx !== null) {
                nextX += bestDx;
                guides.push({ axis: 'x', position: ug.position, start: Math.min(nextY, 0), end: Math.max(nextY + moving.height, boardH) });
              }
            } else {
              const candYs = [nextY, nextY + moving.height / 2, nextY + moving.height];
              let bestDy: number | null = null;
              for (const cy of candYs) {
                const d = ug.position - cy;
                if (Math.abs(d) <= tol && (bestDy === null || Math.abs(d) < Math.abs(bestDy))) bestDy = d;
              }
              if (bestDy !== null) {
                nextY += bestDy;
                guides.push({ axis: 'y', position: ug.position, start: Math.min(nextX, 0), end: Math.max(nextX + moving.width, boardW) });
              }
            }
          }
        }
        setSnapGuides(guides);
      } else {
        setSnapGuides([]);
      }
      dragTo(act.nodeId, nextX, nextY);

      if (act.unlinkedDuringDrag && moving) {
        setInsertionPreview(null);
        setUnlinkDragBadge({
          mode: act.unlinkedMode ?? 'detached',
          box: { x: nextX, y: nextY, w: moving.width, h: moving.height }
        });
        return;
      }

      // Smart Connector Insertion detection (respects Auto default vs Ctrl-only; Alt temporarily bypasses Auto)
      if (moving && moving.type !== 'connector' && moving.type !== 'group' && !moving.locked) {
        const allowInsert = !e.altKey && (connectorInsertMode === 'auto' || ctrl);
        if (!allowInsert) {
          setInsertionPreview(null);
        } else {
          const found = findConnectorInsertionCandidate(
            doc,
            act.nodeId,
            { x: nextX, y: nextY, width: moving.width, height: moving.height },
            { explicitCtrl: ctrl, zoom: camera.zoom }
          );
          if (found.candidate || found.ambiguous) {
            setInsertionPreview({
              candidate: found.candidate,
              ambiguous: found.ambiguous,
              ctrl,
              box: { x: nextX, y: nextY, w: moving.width, h: moving.height }
            });
          } else {
            setInsertionPreview(null);
          }
        }
      } else {
        setInsertionPreview(null);
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      activeTouchesRef.current.delete(e.pointerId);
      if (activeTouchesRef.current.size < 2 && pinchRef.current) {
        pinchRef.current = null;
        try {
          e.currentTarget.releasePointerCapture(e.pointerId);
        } catch {}
        return;
      }
    }
    const act = interactionRef.current;
    if (!act) return;
    if (act.kind === 'marquee') {
      const minX = Math.min(act.startWorldX, act.curWorldX);
      const maxX = Math.max(act.startWorldX, act.curWorldX);
      const minY = Math.min(act.startWorldY, act.curWorldY);
      const maxY = Math.max(act.startWorldY, act.curWorldY);
      if (maxX - minX > 4 || maxY - minY > 4) {
        const hitIds = doc.nodeOrder.filter((id) => {
          const n = doc.nodes[id];
          if (!n || !n.visible || n.locked) return false;
          return n.x + n.width >= minX && n.x <= maxX && n.y + n.height >= minY && n.y <= maxY;
        });
        if (act.additive) {
          setSelection(Array.from(new Set([...selectedNodeIds, ...hitIds])));
        } else {
          setSelection(hitIds);
        }
      }
      setMarquee(null);
    }
    if (act.kind === 'drag-bezier') {
      endDrag();
    }
    if (act.kind === 'drag-node' || act.kind === 'resize-node' || act.kind === 'drag-annotation') {
      setResizeHud(null);
      setEndpointHud(null);
      if (act.kind === 'drag-node') {
        setUnlinkDragBadge(null);
        if (act.unlinkedDuringDrag) {
          setInsertionPreview(null);
          endDrag();
        } else {
          // Re-evaluate against the latest committed store doc so fast drags never miss due to stale React state!
          const liveState = useEditorStore.getState();
          const ctrl = e.ctrlKey || e.metaKey;
          const allowInsert = !e.altKey && (liveState.connectorInsertMode === 'auto' || ctrl);
          const movingNow = liveState.doc.nodes[act.nodeId];
          const freshCandidate =
            allowInsert && movingNow && movingNow.type !== 'connector' && movingNow.type !== 'group' && !movingNow.locked
              ? findConnectorInsertionCandidate(
                  liveState.doc,
                  act.nodeId,
                  { x: movingNow.x, y: movingNow.y, width: movingNow.width, height: movingNow.height },
                  { explicitCtrl: ctrl, zoom: liveState.camera.zoom }
                ).candidate
              : null;
          const targetConnId = freshCandidate?.connId ?? null;
          setInsertionPreview(null);
          if (targetConnId) {
            insertNodeIntoConnector(targetConnId, act.nodeId);
          } else {
            endDrag();
          }
        }
      } else {
        setInsertionPreview(null);
        setUnlinkDragBadge(null);
        endDrag();
      }
    }
    if (act.kind === 'drag-guide') {
      const rect = containerRef.current?.getBoundingClientRect();
      const moved =
        act.startClientX !== undefined && act.startClientY !== undefined
          ? Math.hypot(e.clientX - act.startClientX, e.clientY - act.startClientY)
          : 999;
      // Drop back onto the ruler strip (<= 24px) to remove the guide cleanly.
      // If it was a simple click on the ruler (no drag), open the Ruler & Guides popover so clicking always responds!
      if (rect) {
        const droppedOnRuler =
          act.axis === 'x'
            ? e.clientX - rect.left <= 24
            : e.clientY - rect.top <= 24;
        if (droppedOnRuler) {
          removeUserGuide(act.guideId);
          if (act.spawnedFromRuler && moved < 6) {
            setGuidesMenuOpen(true);
          }
        }
      }
      setActiveGuideDrag(null);
    }
    if (act.kind === 'resize-selection') {
      endDrag();
    }
    if (act.kind === 'drag-custom-anchor') {
      endDrag();
      setAnchorSnapGuides([]);
      setAnchorHoverPt(null);
    }
    if (act.kind === 'drag-endpoint') {
      setEndpointHud(null);
      setResizeHud(null);
      endDrag();
      setDraggingEndpoint(null);
      setHoveredPort(null);
    }
    if (act.kind === 'draw-connector') {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
        const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
        const port = findNearestAnchorPort(wx, wy, doc, new Set(), 22 / camera.zoom);
        const target: ConnectorAnchor = port
          ? {
              nodeId: port.nodeId,
              side: port.side,
              ...(port.isCustomPoint ? { anchorId: port.id } : {}),
              relX: port.relX,
              relY: port.relY,
              x: port.x,
              y: port.y
            }
          : { nodeId: null, side: 'custom', relX: 0.5, relY: 0.5, x: Math.round(wx * 10) / 10, y: Math.round(wy * 10) / 10 };
        if (Math.hypot(target.x - act.source.x, target.y - act.source.y) > 8) {
          createConnectorBetween(act.source, target, 'straight');
        }
      }
      setDraftConnector(null);
      setHoveredPort(null);
    }
    if (act.kind === 'draw-brush') {
      const simplified = simplifyPoints(act.points, Math.max(6, 10 / camera.zoom));
      if (simplified.length >= 2) {
        const first = simplified[0]!;
        const last = simplified[simplified.length - 1]!;
        const shouldClose = simplified.length >= 4 && Math.hypot(last.x - first.x, last.y - first.y) <= 22 / camera.zoom;
        const finalPts = shouldClose ? simplified.slice(0, -1) : simplified;
        addPathBrush(activeBrushKind, finalPts, shouldClose);
      }
      setDraftBrushPts(null);
    }
    interactionRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const cam = useEditorStore.getState().camera;
      const worldX = (px - cam.x) / cam.zoom;
      const worldY = (py - cam.y) / cam.zoom;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = Math.max(0.12, Math.min(6, cam.zoom * factor));
      useEditorStore.getState().setCamera({ x: px - worldX * nextZoom, y: py - worldY * nextZoom, zoom: nextZoom });
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Generate adaptive ruler ticks in document physical unit (mm/cm/px)
  const unit: 'mm' | 'cm' | 'px' =
    rulerUnit === 'auto'
      ? doc.document.unit === 'px'
        ? 'px'
        : doc.document.unit === 'cm'
        ? 'cm'
        : 'mm'
      : rulerUnit;
  const pxPerUnit = toCssPx(1, unit) * camera.zoom;
  const desiredMinLabelPx = 56;
  const candidates =
    unit === 'px'
      ? [10, 20, 50, 100, 200, 250, 500, 1000]
      : unit === 'cm'
      ? [0.5, 1, 2, 5, 10, 20, 50]
      : [5, 10, 20, 50, 100, 200, 500];
  const tickStepUnit =
    candidates.find((c) => c * pxPerUnit >= desiredMinLabelPx) ?? candidates[candidates.length - 1]!;
  const boardW = toCssPx(doc.document.width, doc.document.unit);
  const boardH = toCssPx(doc.document.height, doc.document.unit);

  // Visible world range on rulers so ticks always fill the entire screen smoothly (even negative pan / past page edge)
  const visStartUnitX = Math.floor(fromCssPx(-camera.x / camera.zoom, unit) / tickStepUnit) * tickStepUnit;
  const visEndUnitX = Math.ceil(fromCssPx((size.width - camera.x) / camera.zoom, unit) / tickStepUnit) * tickStepUnit;
  const visStartUnitY = Math.floor(fromCssPx(-camera.y / camera.zoom, unit) / tickStepUnit) * tickStepUnit;
  const visEndUnitY = Math.ceil(fromCssPx((size.height - camera.y) / camera.zoom, unit) / tickStepUnit) * tickStepUnit;
  const rulerTicksX: number[] = [];
  for (let v = visStartUnitX; v <= visEndUnitX && rulerTicksX.length < 80; v = Math.round((v + tickStepUnit) * 100) / 100) {
    rulerTicksX.push(v);
  }
  const rulerTicksY: number[] = [];
  for (let v = visStartUnitY; v <= visEndUnitY && rulerTicksY.length < 80; v = Math.round((v + tickStepUnit) * 100) / 100) {
    rulerTicksY.push(v);
  }

  // Selection span highlight on both rulers (Figma-style teal range band)
  const selSpan = (() => {
    if (selectedNodeIds.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const sid of selectedNodeIds) {
      const sn = doc.nodes[sid];
      if (!sn) continue;
      if (sn.type === 'connector') {
        minX = Math.min(minX, sn.sourceAnchor.x, sn.targetAnchor.x);
        maxX = Math.max(maxX, sn.sourceAnchor.x, sn.targetAnchor.x);
        minY = Math.min(minY, sn.sourceAnchor.y, sn.targetAnchor.y);
        maxY = Math.max(maxY, sn.sourceAnchor.y, sn.targetAnchor.y);
      } else {
        minX = Math.min(minX, sn.x);
        maxX = Math.max(maxX, sn.x + sn.width);
        minY = Math.min(minY, sn.y);
        maxY = Math.max(maxY, sn.y + sn.height);
      }
    }
    if (!Number.isFinite(minX)) return null;
    return { minX, maxX, minY, maxY };
  })();

  const fmtUnitVal = (worldPx: number) => {
    const val = fromCssPx(worldPx, unit);
    const rounded = unit === 'cm' ? val.toFixed(2) : unit === 'mm' ? val.toFixed(1) : Math.round(val).toString();
    return `${rounded} ${unit}`;
  };

  const cursorClass =
    spacePressed || tool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'text' || tool === 'shape' || tool === 'connector' || tool === 'pathBrush' || tool === 'comment'
      ? 'cursor-crosshair'
      : 'cursor-default';

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const worldX = (e.clientX - rect.left - camera.x) / camera.zoom;
    const worldY = (e.clientY - rect.top - camera.y) / camera.zoom;
    const hit = hitTestWorld(worldX, worldY);
    if (hit && hit.type === 'text' && !hit.locked) {
      selectNode(hit.id);
      setEditingTextId(hit.id);
      setEditingTextVal((hit as TextNode).text);
    }
  };

  const commitInlineText = () => {
    if (!editingTextId) return;
    const id = editingTextId;
    const val = editingTextVal;
    setEditingTextId(null);
    updateNode(id, (n) => {
      if (n.type === 'text') n.text = val;
    }, 'Editar texto no canvas');
  };

  const activeCvdSpec = CVD_MODES.find((m) => m.id === cvdMode);
  const showAnchorPorts = tool === 'connector' || draggingEndpoint !== null || draftConnector !== null;

  // Exit custom-anchor edit mode automatically when Escape is pressed or target node disappears
  useEffect(() => {
    if (!editingAnchorsNodeId) return;
    if (!doc.nodes[editingAnchorsNodeId]) {
      setEditingAnchorsNodeId(null);
      setAnchorSnapGuides([]);
      setAnchorHoverPt(null);
      return;
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === 'Enter') {
        setEditingAnchorsNodeId(null);
        setAnchorSnapGuides([]);
        setAnchorHoverPt(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingAnchorsNodeId, doc.nodes, setEditingAnchorsNodeId]);

  return (
    <div
      ref={containerRef}
      className={`sf-canvas-grid relative flex-1 touch-none overflow-hidden select-none ${cursorClass}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => {
        if (!interactionRef.current) setCursorWorld(null);
      }}
      onPointerCancel={(e) => {
        if (e.pointerType === 'touch') {
          activeTouchesRef.current.delete(e.pointerId);
          if (activeTouchesRef.current.size < 2) pinchRef.current = null;
        }
        const act = interactionRef.current;
        setActiveGuideDrag(null);
        if (
          act &&
          (act.kind === 'drag-node' ||
            act.kind === 'resize-node' ||
            act.kind === 'drag-endpoint' ||
            act.kind === 'drag-bezier' ||
            act.kind === 'drag-annotation')
        ) {
          endDrag();
        }
        setResizeHud(null);
        setEndpointHud(null);
        setHoveredPort(null);
        setDraggingEndpoint(null);
        setMarquee(null);
        setDraftConnector(null);
        setDraftBrushPts(null);
        setSnapGuides([]);
        setInsertionPreview(null);
        setUnlinkDragBadge(null);
        interactionRef.current = null;
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
        const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
        const hit = hitTestWorld(wx, wy);
        if (hit && !selectedNodeIds.includes(hit.id)) {
          selectNode(hit.id, false);
        }
        setContextMenu({
          screenX: e.clientX,
          screenY: e.clientY,
          worldX: wx,
          worldY: wy,
          targetNodeId: hit ? hit.id : null
        });
      }}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-scirender-icon')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          const rect = containerRef.current?.getBoundingClientRect();
          if (rect) {
            const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
            const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
            const ctrl = e.ctrlKey || e.metaKey;
            const allowInsert = connectorInsertMode === 'auto' || ctrl;
            if (!allowInsert) {
              setInsertionPreview(null);
            } else {
              const found = findConnectorInsertionAtPoint(doc, wx, wy, 80, 80, {
                explicitCtrl: ctrl,
                zoom: camera.zoom
              });
              if (found.candidate || found.ambiguous) {
                setInsertionPreview({
                  candidate: found.candidate,
                  ambiguous: found.ambiguous,
                  ctrl,
                  box: { x: wx - 40, y: wy - 40, w: 80, h: 80 }
                });
              } else {
                setInsertionPreview(null);
              }
            }
          }
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setInsertionPreview(null);
        }
      }}
      onDrop={(e) => {
        const raw = e.dataTransfer.getData('application/x-scirender-icon');
        if (!raw) {
          setInsertionPreview(null);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) {
          setInsertionPreview(null);
          return;
        }
        const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
        const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
        const ctrl = e.ctrlKey || e.metaKey;
        const allowInsert = connectorInsertMode === 'auto' || ctrl;
        const insertTarget = allowInsert
          ? findConnectorInsertionAtPoint(doc, wx, wy, 80, 80, { explicitCtrl: ctrl, zoom: camera.zoom }).candidate
          : null;
        setInsertionPreview(null);
        try {
          const parsed = JSON.parse(raw) as { id?: unknown; svgUrl?: unknown } | null;
          if (
            !parsed ||
            typeof parsed.id !== 'string' ||
            !parsed.id ||
            typeof parsed.svgUrl !== 'string' ||
            !parsed.svgUrl ||
            !(parsed.svgUrl.startsWith('/') || /^https:\/\//i.test(parsed.svgUrl))
          ) {
            return;
          }
          // Reject untrusted cross-origin drops that lack a matching in-memory catalog record
          const st = useEditorStore.getState();
          const trustedItem =
            st.catalogItems.find((c) => c.id === parsed.id) ??
            st.recentIcons.find((c) => c.id === parsed.id) ??
            st.favIcons.find((c) => c.id === parsed.id);
          if (!trustedItem) return;
          void addIconToCanvas(
            trustedItem,
            wx,
            wy,
            insertTarget ? { insertIntoConnId: insertTarget.connId } : undefined
          );
        } catch {
          // Ignore invalid drop payload
        }
      }}
    >
      {/* Hidden SVG filter definition for zero-latency CVD colorblind simulation */}
      {activeCvdSpec?.matrix && (
        <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
          <defs>
            <filter id="scirender-cvd-filter">
              <feColorMatrix type="matrix" values={activeCvdSpec.matrix} />
            </filter>
          </defs>
        </svg>
      )}

      {/* Layer 1: HTML5 Canvas 2D Engine (Konva.js) */}
      <div
        ref={konvaMountRef}
        className="pointer-events-none absolute inset-0"
        style={activeCvdSpec?.matrix ? { filter: 'url(#scirender-cvd-filter)' } : undefined}
      />

      {/* Layer 2: Synchronous HTML/SVG Overlay (selections + smart snapping guides) */}
      <div
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})` }}
      >
        {snapGuides.map((g, idx) =>
          g.axis === 'x' ? (
            <div
              key={`gx-${idx}`}
              style={{
                position: 'absolute',
                left: g.position,
                top: g.start - 24,
                width: 1 / camera.zoom,
                height: g.end - g.start + 48,
                background: '#e11d48'
              }}
            />
          ) : (
            <div
              key={`gy-${idx}`}
              style={{
                position: 'absolute',
                top: g.position,
                left: g.start - 24,
                height: 1 / camera.zoom,
                width: g.end - g.start + 48,
                background: '#e11d48'
              }}
            />
          )
        )}

        {selectedNodeIds.map((id) => {
          const n = doc.nodes[id];
          if (!n) return null;
          if (n.type === 'connector') {
            const pad = 6 / camera.zoom;
            const bx = Math.min(n.sourceAnchor.x, n.targetAnchor.x) - pad;
            const by = Math.min(n.sourceAnchor.y, n.targetAnchor.y) - pad;
            const bw = Math.max(12 / camera.zoom, Math.abs(n.targetAnchor.x - n.sourceAnchor.x) + pad * 2);
            const bh = Math.max(12 / camera.zoom, Math.abs(n.targetAnchor.y - n.sourceAnchor.y) + pad * 2);
            return (
              <div key={id}>
                {/* Dashed orientation frame always shown on selected arrows (anchored or free) */}
                <div
                  style={{
                    position: 'absolute',
                    left: bx,
                    top: by,
                    width: bw,
                    height: bh,
                    border: `${1.3 / camera.zoom}px dashed #0b6e66`,
                    borderRadius: 4 / camera.zoom,
                    background: 'rgba(11, 110, 102, 0.04)',
                    pointerEvents: 'none'
                  }}
                />
                {selectedNodeIds.length === 1 && (['source', 'target'] as const).map((end) => {
                  const anchor = end === 'source' ? n.sourceAnchor : n.targetAnchor;
                  const anchored = Boolean(anchor.nodeId);
                  const isActiveEp = activeEndpoint?.connId === n.id && activeEndpoint?.end === end;
                  const r = (isActiveEp ? 8 : 7) / camera.zoom;
                  return (
                    <div
                      key={end}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        attachConnectorEndpoint(n.id, end, {
                          nodeId: null,
                          side: 'custom',
                          relX: 0.5,
                          relY: 0.5,
                          x: anchor.x + (end === 'source' ? -12 : 12),
                          y: anchor.y
                        });
                      }}
                      title={
                        anchored
                          ? en
                            ? 'Drag to detach · Double-click to unplug · Arrow keys nudge'
                            : 'Arraste para desplugar · Duplo clique desancora · Setas do teclado movem'
                          : en
                          ? 'Drag onto element dot · Arrow keys nudge'
                          : 'Arraste sobre um ponto · Setas do teclado movem'
                      }
                      style={{
                        position: 'absolute',
                        left: anchor.x - r,
                        top: anchor.y - r,
                        width: r * 2,
                        height: r * 2,
                        borderRadius: '9999px',
                        background: anchored ? '#f59e0b' : '#ffffff',
                        border: `${2.2 / camera.zoom}px solid ${anchored ? '#b45309' : '#0b6e66'}`,
                        boxShadow: isActiveEp
                          ? `0 0 0 ${3.5 / camera.zoom}px rgba(14,165,233,0.45)`
                          : `0 0 0 ${1.5 / camera.zoom}px rgba(255,255,255,0.9)`,
                        pointerEvents: 'auto',
                        cursor: 'grab'
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setActiveEndpoint({ connId: n.id, end });
                        commandManager.beginTransaction(end === 'source' ? 'Mover origem da seta' : 'Mover destino da seta');
                        setDraggingEndpoint({ connId: n.id, end });
                        interactionRef.current = { kind: 'drag-endpoint', connId: n.id, end };
                        containerRef.current?.setPointerCapture(e.pointerId);
                      }}
                    />
                  );
                })}
                {/* Draggable Bézier curve midpoint handle for curved arrows (BioRender/Figma style) */}
                {n.curveStyle === 'bezier' && selectedNodeIds.length === 1 && (() => {
                  const sx = n.sourceAnchor.x;
                  const sy = n.sourceAnchor.y;
                  const ex = n.targetAnchor.x;
                  const ey = n.targetAnchor.y;
                  const c1 = n.controlPoints[0] ?? {
                    x: sx + (ex - sx) * 0.45,
                    y: sy - Math.min(60, Math.abs(ey - sy) * 0.4 + 28)
                  };
                  const c2 = n.controlPoints[1] ?? {
                    x: ex - (ex - sx) * 0.45,
                    y: ey + Math.min(60, Math.abs(ey - sy) * 0.4 + 28)
                  };
                  const mx = 0.125 * sx + 0.375 * c1.x + 0.375 * c2.x + 0.125 * ex;
                  const my = 0.125 * sy + 0.375 * c1.y + 0.375 * c2.y + 0.125 * ey;
                  const hs = 9 / camera.zoom;
                  return (
                    <div
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        resetConnectorCurve(n.id);
                      }}
                      title={
                        en
                          ? 'Drag to bend curve · Double-click to reset'
                          : 'Arraste para curvar a seta · Duplo clique redefine'
                      }
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        commandManager.beginTransaction('Ajustar curva Bézier');
                        interactionRef.current = { kind: 'drag-bezier', connId: n.id };
                        containerRef.current?.setPointerCapture(e.pointerId);
                      }}
                      style={{
                        position: 'absolute',
                        left: mx - hs / 2,
                        top: my - hs / 2,
                        width: hs,
                        height: hs,
                        background: '#14b8a6',
                        border: `${1.8 / camera.zoom}px solid #ffffff`,
                        boxShadow: `0 0 0 ${1.5 / camera.zoom}px #0f766e`,
                        transform: 'rotate(45deg)',
                        pointerEvents: 'auto',
                        cursor: 'move'
                      }}
                    />
                  );
                })()}
                {selectedNodeIds.length === 1 && (
                  <div
                    style={{
                      position: 'absolute',
                      top: Math.min(n.sourceAnchor.y, n.targetAnchor.y) - 22 / camera.zoom,
                      left: (n.sourceAnchor.x + n.targetAnchor.x) / 2 - 24 / camera.zoom,
                      fontSize: 10 / camera.zoom,
                      background: '#0b6e66',
                      color: '#ffffff',
                      padding: `${2 / camera.zoom}px ${6 / camera.zoom}px`,
                      borderRadius: 4 / camera.zoom,
                      whiteSpace: 'nowrap',
                      fontWeight: 500
                    }}
                  >
                    {n.name ?? n.id}
                  </div>
                )}
              </div>
            );
          }
          const x = n.x;
          const y = n.y;
          const w = n.width;
          const h = n.height;
          return (
            <div
              key={id}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width: w,
                height: h,
                border: `${(selectedNodeIds.length > 1 ? 1.1 : 1.5) / camera.zoom}px ${n.sizeLocked ? 'dashed' : 'solid'} ${
                  n.sizeLocked
                    ? '#d97706'
                    : selectedNodeIds.length > 1
                      ? 'rgba(11,110,102,0.68)'
                      : '#0b6e66'
                }`,
                boxShadow: selectedNodeIds.length === 1 ? `0 0 0 ${1 / camera.zoom}px rgba(255,255,255,0.85)` : 'none'
              }}
            >
              {selectedNodeIds.length === 1 && !n.sizeLocked && (['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                const s = (size.width < 768 ? 11 : 7) / camera.zoom;
                const style: React.CSSProperties = {
                  position: 'absolute',
                  width: s,
                  height: s,
                  background: '#ffffff',
                  border: `${1.5 / camera.zoom}px solid #0b6e66`,
                  borderRadius: 2 / camera.zoom
                };
                if (corner.includes('n')) style.top = -s / 2;
                else style.bottom = -s / 2;
                if (corner.includes('w')) style.left = -s / 2;
                else style.right = -s / 2;
                return <div key={corner} style={style} />;
              })}
              {selectedNodeIds.length === 1 && (
                <div
                  style={{
                    position: 'absolute',
                    top: (editingAnchorsNodeId === n.id ? -38 : -29) / camera.zoom,
                    left: 0,
                    fontSize: 10 / camera.zoom,
                    background: n.sizeLocked ? '#b45309' : '#0b6e66',
                    color: '#ffffff',
                    padding: `${2 / camera.zoom}px ${6 / camera.zoom}px`,
                    borderRadius: 4 / camera.zoom,
                    whiteSpace: 'nowrap',
                    fontWeight: 500
                  }}
                >
                  {n.sizeLocked ? `🔒 ${n.name ?? n.id}` : n.name ?? n.id}
                </div>
              )}

              {/* Quick-connect arrow handles on ANY selected connectable node (zero tool switch!) */}
              {selectedNodeIds.length === 1 &&
                tool === 'select' &&
                !n.locked &&
                editingAnchorsNodeId !== n.id &&
                !draftConnector &&
                !draggingEndpoint &&
                n.type !== 'group' && (() => {
                  const outDist = 14 / camera.zoom;
                  const hr = (size.width < 768 ? 10 : 7.5) / camera.zoom;
                  const cardinalHandles: Array<{
                    key: string;
                    side: 'top' | 'right' | 'bottom' | 'left';
                    relX: number;
                    relY: number;
                    lx: number;
                    ly: number;
                    ox: number;
                    oy: number;
                  }> = [
                    { key: 'top', side: 'top', relX: 0.5, relY: 0, lx: w / 2, ly: 0, ox: 0, oy: -outDist },
                    { key: 'right', side: 'right', relX: 1, relY: 0.5, lx: w, ly: h / 2, ox: outDist, oy: 0 },
                    { key: 'bottom', side: 'bottom', relX: 0.5, relY: 1, lx: w / 2, ly: h, ox: 0, oy: outDist },
                    { key: 'left', side: 'left', relX: 0, relY: 0.5, lx: 0, ly: h / 2, ox: -outDist, oy: 0 }
                  ];
                  const customHandles = (n.customAnchors ?? []).map((ca) => {
                    const pt = getNodeAnchorPoint(n, 'custom', ca.relX, ca.relY);
                    return { id: ca.id, relX: ca.relX, relY: ca.relY, wx: pt.x, wy: pt.y, label: ca.label };
                  });
                  return (
                    <>
                      {cardinalHandles.map((ch) => (
                        <div
                          key={`qc-${ch.key}`}
                          role="button"
                          aria-label={en ? `Drag arrow from ${ch.side}` : `Arrastar seta (${ch.side})`}
                          title={en ? 'Drag to draw a connected arrow' : 'Arraste para puxar uma seta conectada'}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            const pt = getNodeAnchorPoint(n, ch.side, ch.relX, ch.relY);
                            const source: ConnectorAnchor = {
                              nodeId: n.id,
                              side: ch.side,
                              relX: ch.relX,
                              relY: ch.relY,
                              x: Math.round(pt.x * 10) / 10,
                              y: Math.round(pt.y * 10) / 10
                            };
                            interactionRef.current = { kind: 'draw-connector', source };
                            setDraftConnector({ source, curX: source.x, curY: source.y });
                            containerRef.current?.setPointerCapture(e.pointerId);
                          }}
                          style={{
                            position: 'absolute',
                            left: ch.lx + ch.ox - hr,
                            top: ch.ly + ch.oy - hr,
                            width: hr * 2,
                            height: hr * 2,
                            borderRadius: '9999px',
                            background: '#0b6e66',
                            color: '#ffffff',
                            border: `${1.5 / camera.zoom}px solid #ffffff`,
                            boxShadow: `0 1px ${4 / camera.zoom}px rgba(15,23,42,0.28)`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: (size.width < 768 ? 12 : 9.5) / camera.zoom,
                            fontWeight: 700,
                            lineHeight: 1,
                            pointerEvents: 'auto',
                            cursor: 'crosshair'
                          }}
                        >
                          +
                        </div>
                      ))}
                      {customHandles.map((ch) => (
                        <div
                          key={`qcc-${ch.id}`}
                          role="button"
                          aria-label={ch.label || (en ? 'Drag arrow from custom point' : 'Arrastar seta do ponto fixo')}
                          title={en ? 'Fixed point — drag to draw arrow' : 'Ponto fixo — arraste para puxar seta'}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            const source: ConnectorAnchor = {
                              nodeId: n.id,
                              side: 'custom',
                              anchorId: ch.id,
                              relX: ch.relX,
                              relY: ch.relY,
                              x: Math.round(ch.wx * 10) / 10,
                              y: Math.round(ch.wy * 10) / 10
                            };
                            interactionRef.current = { kind: 'draw-connector', source };
                            setDraftConnector({ source, curX: source.x, curY: source.y });
                            containerRef.current?.setPointerCapture(e.pointerId);
                          }}
                          style={{
                            position: 'absolute',
                            left: (ch.wx - x) - hr,
                            top: (ch.wy - y) - hr,
                            width: hr * 2,
                            height: hr * 2,
                            borderRadius: '9999px',
                            background: '#0d9488',
                            color: '#ffffff',
                            border: `${2 / camera.zoom}px solid #ffffff`,
                            boxShadow: `0 0 0 ${1.5 / camera.zoom}px #0f766e`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: (size.width < 768 ? 11 : 9) / camera.zoom,
                            fontWeight: 700,
                            lineHeight: 1,
                            pointerEvents: 'auto',
                            cursor: 'crosshair'
                          }}
                        >
                          •
                        </div>
                      ))}
                    </>
                  );
                })()}
            </div>
          );
        })}

        {/* Combined multi-selection bounding box with 4 draggable corner resize handles */}
        {selectedNodeIds.length > 1 && (() => {
          const selSet = new Set(selectedNodeIds);
          const scalableNodes = selectedNodeIds
            .map((sid) => doc.nodes[sid])
            .filter(
              (sn): sn is SceneNode =>
                Boolean(
                  sn &&
                    sn.visible &&
                    !sn.locked &&
                    !sn.sizeLocked &&
                    sn.type !== 'connector' &&
                    (!sn.parentId || !selSet.has(sn.parentId))
                )
            );
          if (scalableNodes.length === 0) return null;
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const sn of scalableNodes) {
            minX = Math.min(minX, sn.x);
            minY = Math.min(minY, sn.y);
            maxX = Math.max(maxX, sn.x + sn.width);
            maxY = Math.max(maxY, sn.y + sn.height);
          }
          if (!Number.isFinite(minX)) return null;
          const bw = Math.max(12, maxX - minX);
          const bh = Math.max(12, maxY - minY);
          const hs = (size.width < 768 ? 13 : 9) / camera.zoom;

          const startMultiResize = (
            e: React.PointerEvent<HTMLDivElement>,
            corner: 'nw' | 'ne' | 'sw' | 'se'
          ) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            const anchorX = corner.includes('w') ? maxX : minX;
            const anchorY = corner.includes('n') ? maxY : minY;
            const starts: Record<
              string,
              {
                x: number;
                y: number;
                width: number;
                height: number;
                fontSizePt?: number;
                cornerRadius?: number;
                points?: Point2D[];
                spacing?: number;
                sx?: number;
                sy?: number;
                tx?: number;
                ty?: number;
                cps?: Point2D[];
                freeSrc?: boolean;
                freeTgt?: boolean;
                scaleCtrl?: boolean;
              }
            > = {};
            for (const sn of scalableNodes) {
              starts[sn.id] = {
                x: sn.x,
                y: sn.y,
                width: sn.width,
                height: sn.height,
                ...(sn.type === 'text' ? { fontSizePt: sn.fontSizePt } : {}),
                ...(sn.type === 'shape' ? { cornerRadius: sn.cornerRadius } : {}),
                ...(sn.type === 'pathBrush'
                  ? { points: sn.points.map((p) => ({ ...p })), spacing: sn.spacing }
                  : {})
              };
            }
            for (const sid of selectedNodeIds) {
              const cn = doc.nodes[sid];
              if (!cn || cn.type !== 'connector' || !cn.visible || cn.locked) continue;
              const freeSrc = !cn.sourceAnchor.nodeId;
              const freeTgt = !cn.targetAnchor.nodeId;
              const scaleCtrl =
                (!cn.sourceAnchor.nodeId || selSet.has(cn.sourceAnchor.nodeId)) &&
                (!cn.targetAnchor.nodeId || selSet.has(cn.targetAnchor.nodeId));
              starts[cn.id] = {
                x: cn.x,
                y: cn.y,
                width: cn.width,
                height: cn.height,
                freeSrc,
                freeTgt,
                scaleCtrl,
                sx: cn.sourceAnchor.x,
                sy: cn.sourceAnchor.y,
                tx: cn.targetAnchor.x,
                ty: cn.targetAnchor.y,
                cps: cn.controlPoints.map((p) => ({ ...p }))
              };
            }
            commandManager.beginTransaction('Redimensionar seleção');
            interactionRef.current = {
              kind: 'resize-selection',
              corner,
              anchorX,
              anchorY,
              startBoxW: bw,
              startBoxH: bh,
              starts
            };
            containerRef.current?.setPointerCapture(e.pointerId);
          };

          const corners: ReadonlyArray<{ corner: 'nw' | 'ne' | 'sw' | 'se'; cursor: string }> = [
            { corner: 'nw', cursor: 'nwse-resize' },
            { corner: 'ne', cursor: 'nesw-resize' },
            { corner: 'sw', cursor: 'nesw-resize' },
            { corner: 'se', cursor: 'nwse-resize' }
          ];

          return (
            <div
              style={{
                position: 'absolute',
                left: minX,
                top: minY,
                width: bw,
                height: bh,
                border: `${1.6 / camera.zoom}px solid #0b6e66`,
                borderRadius: 3 / camera.zoom,
                boxShadow: `0 0 0 ${1 / camera.zoom}px rgba(255,255,255,0.75)`,
                pointerEvents: 'none'
              }}
            >
              {corners.map(({ corner, cursor }) => (
                <div
                  key={`ms-${corner}`}
                  role="button"
                  aria-label={en ? 'Drag to expand or shrink selection' : 'Arraste para expandir ou diminuir a seleção'}
                  title={en ? 'Drag corner to resize all selected items' : 'Arraste o canto para expandir ou diminuir todos os itens'}
                  onPointerDown={(e) => startMultiResize(e, corner)}
                  style={{
                    position: 'absolute',
                    width: hs,
                    height: hs,
                    background: '#ffffff',
                    border: `${2 / camera.zoom}px solid #0b6e66`,
                    borderRadius: 2 / camera.zoom,
                    boxShadow: `0 1px ${4 / camera.zoom}px rgba(15,23,42,0.25)`,
                    pointerEvents: 'auto',
                    cursor,
                    ...(corner.includes('n') ? { top: -hs / 2 } : { bottom: -hs / 2 }),
                    ...(corner.includes('w') ? { left: -hs / 2 } : { right: -hs / 2 })
                  }}
                />
              ))}
            </div>
          );
        })()}

        {/* Dedicated Custom Anchor Edit Mode (crosshair + add/drag/delete + replicate to all!) */}
        {editingAnchorsNodeId && (() => {
          const enNode = doc.nodes[editingAnchorsNodeId];
          if (!enNode || enNode.type === 'connector') return null;
          const pr = (size.width < 768 ? 9 : 6.5) / camera.zoom;
          const anchors = enNode.customAnchors ?? [];
          return (
            <>
              {/* Alignment guides (teal = own center/edges, magenta = other images' anchors/centers) */}
              {anchorSnapGuides.map((g, idx) => {
                const isSelf = g.kind === 'self-center' || g.kind === 'self-edge';
                const color = isSelf ? '#0d9488' : '#e11d48';
                return g.axis === 'x' ? (
                  <div
                    key={`agx-${idx}`}
                    style={{
                      position: 'absolute',
                      left: g.position,
                      top: g.start,
                      width: 1.4 / camera.zoom,
                      height: Math.max(8, g.end - g.start),
                      borderLeft: `${1.4 / camera.zoom}px ${isSelf ? 'dashed' : 'solid'} ${color}`,
                      pointerEvents: 'none'
                    }}
                  />
                ) : (
                  <div
                    key={`agy-${idx}`}
                    style={{
                      position: 'absolute',
                      top: g.position,
                      left: g.start,
                      height: 1.4 / camera.zoom,
                      width: Math.max(8, g.end - g.start),
                      borderTop: `${1.4 / camera.zoom}px ${isSelf ? 'dashed' : 'solid'} ${color}`,
                      pointerEvents: 'none'
                    }}
                  />
                );
              })}

              {/* Interactive placement surface over the target node (click adds a snapped fixed point!) */}
              <div
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
                  const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
                  const snapped = computeAnchorSnapGuides(enNode, wx, wy, doc, {
                    thresholdPx: 7 / camera.zoom,
                    disableSnap: e.altKey
                  });
                  addCustomAnchor(enNode.id, snapped.relX, snapped.relY);
                }}
                style={{
                  position: 'absolute',
                  left: enNode.x - 10 / camera.zoom,
                  top: enNode.y - 10 / camera.zoom,
                  width: enNode.width + 20 / camera.zoom,
                  height: enNode.height + 20 / camera.zoom,
                  border: `${1.6 / camera.zoom}px dashed #0d9488`,
                  borderRadius: 6 / camera.zoom,
                  background: 'rgba(13,148,136,0.06)',
                  pointerEvents: 'auto',
                  cursor: 'crosshair'
                }}
              >
                {/* Internal center crosshair */}
                <div
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: 0,
                    bottom: 0,
                    borderLeft: `${1 / camera.zoom}px dashed rgba(13,148,136,0.45)`,
                    pointerEvents: 'none'
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: 0,
                    right: 0,
                    borderTop: `${1 / camera.zoom}px dashed rgba(13,148,136,0.45)`,
                    pointerEvents: 'none'
                  }}
                />
              </div>

              {/* Hover ghost dot showing exact snapped placement before click */}
              {anchorHoverPt && (
                <div
                  style={{
                    position: 'absolute',
                    left: anchorHoverPt.x - pr * 0.75,
                    top: anchorHoverPt.y - pr * 0.75,
                    width: pr * 1.5,
                    height: pr * 1.5,
                    borderRadius: '9999px',
                    background: 'rgba(13,148,136,0.35)',
                    border: `${1.5 / camera.zoom}px solid #0d9488`,
                    pointerEvents: 'none'
                  }}
                />
              )}

              {/* Existing custom anchor handles (drag to move, right-click or double-click to remove) */}
              {anchors.map((ca) => {
                const pt = getNodeAnchorPoint(enNode, 'custom', ca.relX, ca.relY);
                return (
                  <div
                    key={`edit-anc-${ca.id}`}
                    title={en ? 'Drag to align (Alt = free) · Double-click or right-click to delete' : 'Arraste para alinhar (Alt = livre) · Duplo clique ou botão direito apaga'}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      commandManager.beginTransaction('Mover ponto de conexão');
                      interactionRef.current = { kind: 'drag-custom-anchor', nodeId: enNode.id, anchorId: ca.id };
                      containerRef.current?.setPointerCapture(e.pointerId);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      removeCustomAnchor(enNode.id, ca.id);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeCustomAnchor(enNode.id, ca.id);
                    }}
                    style={{
                      position: 'absolute',
                      left: pt.x - pr,
                      top: pt.y - pr,
                      width: pr * 2,
                      height: pr * 2,
                      borderRadius: '9999px',
                      background: '#0d9488',
                      border: `${2 / camera.zoom}px solid #ffffff`,
                      boxShadow: `0 0 0 ${1.8 / camera.zoom}px #0f766e`,
                      pointerEvents: 'auto',
                      cursor: 'grab'
                    }}
                  />
                );
              })}

              {/* Floating action toolbar above the edited node */}
              <div
                onPointerDown={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  left: enNode.x + enNode.width / 2,
                  top: enNode.y - 18 / camera.zoom,
                  transform: `translate(-50%, -100%) scale(${1 / camera.zoom})`,
                  transformOrigin: 'center bottom',
                  pointerEvents: 'auto'
                }}
                className="flex items-center gap-1 rounded-full border border-teal-300 bg-white/95 px-2 py-1 text-[10px] font-semibold whitespace-nowrap text-slate-800 shadow-lg backdrop-blur-xs"
              >
                <button
                  type="button"
                  onClick={() => addCustomAnchor(enNode.id, 0.5, 0.5)}
                  className="sf-focus rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-teal-900 hover:bg-teal-100"
                >
                  {en ? '+ Center' : '+ Centro'}
                </button>
                {anchors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => replicateCustomAnchors(enNode.id, 'all')}
                    className="sf-focus rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-800 hover:border-teal-400 hover:bg-teal-50"
                  >
                    {en ? 'Apply to all' : 'Aplicar p/ todos'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingAnchorsNodeId(null);
                    setAnchorSnapGuides([]);
                    setAnchorHoverPt(null);
                  }}
                  className="sf-focus rounded-full bg-teal-700 px-2.5 py-0.5 text-white hover:bg-teal-800"
                >
                  {en ? 'Done' : 'Concluir'}
                </button>
              </div>
            </>
          );
        })()}

        {/* Magnetic anchor ports overlay when drawing or re-attaching a connector */}
        {showAnchorPorts &&
          doc.nodeOrder.map((nid) => {
            const node = doc.nodes[nid];
            if (!node || !node.visible || node.type === 'connector') return null;
            return getNodePorts(node).map((port) => {
              const isSnapped =
                hoveredPort?.nodeId === port.nodeId && hoveredPort?.id === port.id;
              const isCustom = Boolean(port.isCustomPoint);
              const r = (isSnapped ? 7 : isCustom ? 5.2 : 4.2) / camera.zoom;
              return (
                <div
                  key={`${port.nodeId}-${port.id}`}
                  style={{
                    position: 'absolute',
                    left: port.x - r,
                    top: port.y - r,
                    width: r * 2,
                    height: r * 2,
                    borderRadius: '9999px',
                    background: isSnapped ? '#f59e0b' : isCustom ? '#0d9488' : '#ffffff',
                    border: `${1.8 / camera.zoom}px solid ${isSnapped ? '#b45309' : isCustom ? '#ffffff' : '#0b6e66'}`,
                    boxShadow: isSnapped
                      ? `0 0 0 ${4 / camera.zoom}px rgba(245,158,11,0.35)`
                      : isCustom
                      ? `0 0 0 ${1.5 / camera.zoom}px #0f766e`
                      : `0 0 0 ${1 / camera.zoom}px rgba(255,255,255,0.85)`
                  }}
                />
              );
            });
          })}

        {/* Smart Connector Insertion live preview (Source -> Moving Node -> Target) */}
        {unlinkDragBadge && (
          <div
            className="pointer-events-none flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50/95 px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-amber-900 shadow-sm"
            style={{
              position: 'absolute',
              left: unlinkDragBadge.box.x + unlinkDragBadge.box.w / 2,
              top: unlinkDragBadge.box.y - 12 / camera.zoom,
              transform: `translate(-50%, -100%) scale(${1 / camera.zoom})`,
              transformOrigin: 'center bottom'
            }}
          >
            <Unlink2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>
              {unlinkDragBadge.mode === 'reconnected'
                ? en
                  ? 'Unlinked from flow (A → C)'
                  : 'Desvinculado do fluxo (A → C)'
                : en
                  ? 'Unlinked from flow'
                  : 'Desvinculado do fluxo'}
            </span>
          </div>
        )}
        {insertionPreview && (
          <div style={{ pointerEvents: 'none' }}>
            {insertionPreview.candidate ? (
              <>
                <svg
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: 1,
                    height: 1,
                    overflow: 'visible',
                    pointerEvents: 'none'
                  }}
                >
                  <defs>
                    <marker
                      id="sf-insert-arrow"
                      viewBox="0 0 10 10"
                      refX="8"
                      refY="5"
                      markerWidth="5.5"
                      markerHeight="5.5"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0b6e66" />
                    </marker>
                  </defs>
                  {/* Original connector faded out to show split */}
                  <line
                    x1={insertionPreview.candidate.origStart.x}
                    y1={insertionPreview.candidate.origStart.y}
                    x2={insertionPreview.candidate.origEnd.x}
                    y2={insertionPreview.candidate.origEnd.y}
                    stroke="#f59e0b"
                    strokeWidth={Math.max(1.5, insertionPreview.candidate.strokeWidth) / camera.zoom * 1.1}
                    strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`}
                    opacity={0.75}
                  />
                  {/* Predicted leg 1: Source -> New Element */}
                  <line
                    x1={insertionPreview.candidate.leg1.source.x}
                    y1={insertionPreview.candidate.leg1.source.y}
                    x2={insertionPreview.candidate.leg1.target.x}
                    y2={insertionPreview.candidate.leg1.target.y}
                    stroke="#0b6e66"
                    strokeWidth={2.4 / camera.zoom}
                    strokeDasharray={`${6 / camera.zoom} ${3.5 / camera.zoom}`}
                    markerEnd="url(#sf-insert-arrow)"
                  />
                  {/* Predicted leg 2: New Element -> Target */}
                  <line
                    x1={insertionPreview.candidate.leg2.source.x}
                    y1={insertionPreview.candidate.leg2.source.y}
                    x2={insertionPreview.candidate.leg2.target.x}
                    y2={insertionPreview.candidate.leg2.target.y}
                    stroke="#0b6e66"
                    strokeWidth={2.4 / camera.zoom}
                    strokeDasharray={`${6 / camera.zoom} ${3.5 / camera.zoom}`}
                    markerEnd="url(#sf-insert-arrow)"
                  />
                  {/* Highlight new anchor points */}
                  {[
                    insertionPreview.candidate.leg1.source,
                    insertionPreview.candidate.leg1.target,
                    insertionPreview.candidate.leg2.source,
                    insertionPreview.candidate.leg2.target
                  ].map((pt, idx) => (
                    <circle
                      key={idx}
                      cx={pt.x}
                      cy={pt.y}
                      r={4 / camera.zoom}
                      fill="#14b8a6"
                      stroke="#ffffff"
                      strokeWidth={1.6 / camera.zoom}
                    />
                  ))}
                </svg>

                {/* Highlight ring around dragged node */}
                <div
                  style={{
                    position: 'absolute',
                    left: insertionPreview.box.x - 4 / camera.zoom,
                    top: insertionPreview.box.y - 4 / camera.zoom,
                    width: insertionPreview.box.w + 8 / camera.zoom,
                    height: insertionPreview.box.h + 8 / camera.zoom,
                    border: `${2.2 / camera.zoom}px solid #0b6e66`,
                    borderRadius: 8 / camera.zoom,
                    background: 'rgba(13,148,136,0.08)',
                    boxShadow: `0 0 0 ${4 / camera.zoom}px rgba(20,184,166,0.22)`
                  }}
                />

                {/* Action hint pill */}
                <div
                  style={{
                    position: 'absolute',
                    left: insertionPreview.box.x + insertionPreview.box.w / 2,
                    top: insertionPreview.box.y - 12 / camera.zoom,
                    transform: `translate(-50%, -100%) scale(${1 / camera.zoom})`,
                    transformOrigin: 'bottom center',
                    background: '#0b6e66',
                    color: '#ffffff',
                    padding: '3px 9px',
                    borderRadius: '9999px',
                    fontSize: '10.5px',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.22)'
                  }}
                >
                  {insertionPreview.ctrl
                    ? en
                      ? `Insert (Ctrl): ${insertionPreview.candidate.sourceLabel} → ${insertionPreview.candidate.targetLabel}`
                      : `Inserir (Ctrl): ${insertionPreview.candidate.sourceLabel} → ${insertionPreview.candidate.targetLabel}`
                    : en
                    ? 'Drop to insert into flow'
                    : 'Solte para inserir no fluxo'}
                </div>
              </>
            ) : insertionPreview.ambiguous ? (
              <div
                style={{
                  position: 'absolute',
                  left: insertionPreview.box.x + insertionPreview.box.w / 2,
                  top: insertionPreview.box.y - 12 / camera.zoom,
                  transform: `translate(-50%, -100%) scale(${1 / camera.zoom})`,
                  transformOrigin: 'bottom center',
                  background: '#b45309',
                  color: '#ffffff',
                  padding: '3px 9px',
                  borderRadius: '9999px',
                  fontSize: '10.5px',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  boxShadow: '0 4px 12px rgba(15,23,42,0.22)'
                }}
              >
                {en
                  ? 'Multiple arrows nearby — hold Ctrl to pick closest'
                  : 'Setas muito próximas — segure Ctrl p/ inserir'}
              </div>
            ) : null}
          </div>
        )}

        {/* Arrow endpoint alignment guides & live length/angle pill */}
        {endpointHud && (
          <div>
            {endpointHud.guideX !== null && (
              <div
                style={{
                  position: 'absolute',
                  left: endpointHud.guideX,
                  top: -2000,
                  width: 1.2 / camera.zoom,
                  height: 4000,
                  background: '#e11d48',
                  opacity: 0.85
                }}
              />
            )}
            {endpointHud.guideY !== null && (
              <div
                style={{
                  position: 'absolute',
                  top: endpointHud.guideY,
                  left: -2000,
                  height: 1.2 / camera.zoom,
                  width: 4000,
                  background: '#e11d48',
                  opacity: 0.85
                }}
              />
            )}
            {endpointHud.matchedBoxes.map((b, i) => (
              <div
                key={`eb-${i}`}
                style={{
                  position: 'absolute',
                  left: b.x,
                  top: b.y,
                  width: b.w,
                  height: b.h,
                  border: `${1.8 / camera.zoom}px dashed #e11d48`,
                  borderRadius: 4 / camera.zoom,
                  background: 'rgba(225,29,72,0.06)'
                }}
              />
            ))}
            {endpointHud.matchedArrows.length > 0 && (
              <svg
                style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
                width={1}
                height={1}
                aria-hidden="true"
              >
                {endpointHud.matchedArrows.map((a, i) => (
                  <line
                    key={`ea-${i}`}
                    x1={a.x1}
                    y1={a.y1}
                    x2={a.x2}
                    y2={a.y2}
                    stroke="#e11d48"
                    strokeWidth={3.5 / camera.zoom}
                    strokeDasharray={`${6 / camera.zoom} ${4 / camera.zoom}`}
                    opacity={0.75}
                  />
                ))}
              </svg>
            )}
            <div
              style={{
                position: 'absolute',
                left: endpointHud.x,
                top: endpointHud.y + 14 / camera.zoom,
                transform: 'translateX(-50%)',
                background:
                  endpointHud.guideX !== null ||
                  endpointHud.guideY !== null ||
                  endpointHud.matchedLen ||
                  endpointHud.matchedDir
                    ? '#e11d48'
                    : '#0f172a',
                color: '#ffffff',
                fontSize: 10 / camera.zoom,
                fontWeight: 600,
                padding: `${2 / camera.zoom}px ${7 / camera.zoom}px`,
                borderRadius: 999 / camera.zoom,
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 6px rgba(15,23,42,0.2)'
              }}
            >
              {`${endpointHud.lengthMm.toFixed(1)} mm · ${endpointHud.angleDeg}°`}
              {endpointHud.matchedLen ? (en ? ' · =Len' : ' · =Comp.') : ''}
              {endpointHud.matchedDir ? (en ? ' · =Dir' : ' · =Dir.') : ''}
            </div>
          </div>
        )}

        {/* Canva-style matching height/width bracket guides & live size badge */}
        {resizeHud && (
          <div>
            {resizeHud.matchedH.map((m, i) => (
              <div
                key={`mh-${i}`}
                style={{
                  position: 'absolute',
                  left: m.x,
                  top: m.y,
                  width: 6 / camera.zoom,
                  height: m.h,
                  borderRight: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderTop: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderBottom: `${1.8 / camera.zoom}px solid #e11d48`
                }}
              />
            ))}
            {resizeHud.matchedH.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  left: resizeHud.x + resizeHud.w + 6 / camera.zoom,
                  top: resizeHud.y,
                  width: 6 / camera.zoom,
                  height: resizeHud.h,
                  borderRight: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderTop: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderBottom: `${1.8 / camera.zoom}px solid #e11d48`
                }}
              />
            )}
            {resizeHud.matchedW.map((m, i) => (
              <div
                key={`mw-${i}`}
                style={{
                  position: 'absolute',
                  left: m.x,
                  top: m.y,
                  width: m.w,
                  height: 6 / camera.zoom,
                  borderBottom: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderLeft: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderRight: `${1.8 / camera.zoom}px solid #e11d48`
                }}
              />
            ))}
            {resizeHud.matchedW.length > 0 && (
              <div
                style={{
                  position: 'absolute',
                  left: resizeHud.x,
                  top: resizeHud.y + resizeHud.h + 6 / camera.zoom,
                  width: resizeHud.w,
                  height: 6 / camera.zoom,
                  borderBottom: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderLeft: `${1.8 / camera.zoom}px solid #e11d48`,
                  borderRight: `${1.8 / camera.zoom}px solid #e11d48`
                }}
              />
            )}
            <div
              style={{
                position: 'absolute',
                left: resizeHud.x + resizeHud.w / 2,
                top: resizeHud.y + resizeHud.h + 14 / camera.zoom,
                transform: 'translateX(-50%)',
                background: resizeHud.matchedH.length > 0 || resizeHud.matchedW.length > 0 ? '#e11d48' : '#0f172a',
                color: '#ffffff',
                fontSize: 10 / camera.zoom,
                fontWeight: 600,
                padding: `${2 / camera.zoom}px ${7 / camera.zoom}px`,
                borderRadius: 999 / camera.zoom,
                whiteSpace: 'nowrap',
                boxShadow: '0 2px 6px rgba(15,23,42,0.2)'
              }}
            >
              {`${fromCssPx(resizeHud.w, 'mm').toFixed(1)} × ${fromCssPx(resizeHud.h, 'mm').toFixed(1)} mm`}
              {resizeHud.matchedH.length > 0 ? (en ? ' · =H' : ' · =A') : ''}
              {resizeHud.matchedW.length > 0 ? (en ? ' · =W' : ' · =L') : ''}
            </div>
          </div>
        )}

        {/* Draft preview line while dragging a new connector */}
        {draftConnector && (
          <svg
            style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
            width={1}
            height={1}
            aria-hidden="true"
          >
            <line
              x1={draftConnector.source.x}
              y1={draftConnector.source.y}
              x2={draftConnector.curX}
              y2={draftConnector.curY}
              stroke="#0b6e66"
              strokeWidth={2 / camera.zoom}
              strokeDasharray={`${5 / camera.zoom} ${4 / camera.zoom}`}
            />
          </svg>
        )}

        {/* Marquee / Rubber-band Drag Selection Rectangle */}
        {marquee && (Math.abs(marquee.x2 - marquee.x1) > 2 || Math.abs(marquee.y2 - marquee.y1) > 2) && (
          <div
            style={{
              position: 'absolute',
              left: Math.min(marquee.x1, marquee.x2),
              top: Math.min(marquee.y1, marquee.y2),
              width: Math.abs(marquee.x2 - marquee.x1),
              height: Math.abs(marquee.y2 - marquee.y1),
              border: `${1.2 / camera.zoom}px solid #0b6e66`,
              background: 'rgba(13, 148, 136, 0.12)',
              borderRadius: 2 / camera.zoom,
              pointerEvents: 'none'
            }}
          />
        )}

        {/* Draft preview stroke while drawing a scientific path brush */}
        {draftBrushPts && draftBrushPts.length > 1 && (
          <svg
            style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
            width={1}
            height={1}
            aria-hidden="true"
          >
            <polyline
              points={draftBrushPts.map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke={PATH_BRUSH_DEFAULTS[activeBrushKind].stroke}
              strokeWidth={2.5 / camera.zoom}
              strokeDasharray={`${6 / camera.zoom} ${4 / camera.zoom}`}
              strokeLinecap="round"
            />
          </svg>
        )}
      </div>

      {/* Active mode pill (CVD simulation / magnetic arrow / path brush / comment pin) */}
      {(cvdMode !== 'none' || tool === 'connector' || tool === 'pathBrush' || tool === 'comment') && (
        <div
          className="pointer-events-auto absolute top-7 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-[11px] font-medium text-slate-800 shadow-md backdrop-blur-xs"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {cvdMode !== 'none' && activeCvdSpec && (
            <div className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              <span>
                {en ? `CVD preview: ${activeCvdSpec.labelEn}` : `Simulação: ${activeCvdSpec.labelPt}`}
              </span>
              <button
                type="button"
                onClick={() => setCvdMode('none')}
                className="sf-focus rounded px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 hover:bg-teal-50"
              >
                {en ? 'Exit' : 'Sair'}
              </button>
            </div>
          )}
          {tool === 'connector' && (
            <span>
              {en
                ? 'Drag between element dots to anchor arrow'
                : 'Arraste entre os pontos dos elementos para ancorar a seta'}
            </span>
          )}
          {tool === 'pathBrush' && (
            <span>
              {en
                ? `Draw ${PATH_BRUSH_DEFAULTS[activeBrushKind].labelEn} (return to start to close)`
                : `Desenhe ${PATH_BRUSH_DEFAULTS[activeBrushKind].labelPt} (volte ao início p/ fechar)`}
            </span>
          )}
          {tool === 'comment' && (
            <span>
              {en
                ? 'Click anywhere on the figure to drop a review note'
                : 'Clique em qualquer ponto da figura para fixar uma nota de revisão'}
            </span>
          )}
        </div>
      )}

      {/* Empty Canvas Onboarding Hint (disappears as soon as the first element is added) */}
      {doc.nodeOrder.length === 0 && tool === 'select' && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-14 z-10 flex justify-center px-3"
        >
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2 text-[11px] text-slate-600 shadow-[0_6px_20px_rgba(15,23,42,0.08)] backdrop-blur-xs">
            <span className="font-medium text-slate-800">
              {en ? 'Empty artboard — start here:' : 'Prancheta vazia — comece por aqui:'}
            </span>
            <button
              type="button"
              onClick={() => addShape('roundedRect')}
              className="sf-focus rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
            >
              {en ? '+ Shape' : '+ Forma'}
            </button>
            <button
              type="button"
              onClick={() => addText('H_{2}O → Ca^{2+}')}
              className="sf-focus rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800"
            >
              {en ? '+ Text H₂O' : '+ Texto H₂O'}
            </button>
            <button
              type="button"
              onClick={() => window.dispatchEvent(new CustomEvent('scirender:open-tab', { detail: 'templates' }))}
              className="sf-focus rounded-lg border border-teal-200 bg-teal-50 px-2 py-1 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
            >
              {en ? 'Templates' : 'Templates'}
            </button>
            <span className="hidden text-[10px] text-slate-400 sm:inline">
              {en ? 'or drag icons / paste Ctrl+V' : 'ou arraste ícones / cole Ctrl+V'}
            </span>
          </div>
        </div>
      )}

      {/* Universal BioRender/Canva-style Contextual Top-Center Floating Bar */}
      <ContextualSelectionBar
        customFonts={customFonts}
        hidden={Boolean(editingTextId) || cvdMode !== 'none' || tool === 'connector' || tool === 'pathBrush' || tool === 'comment'}
      />

      {/* Right-click Canvas Context Menu */}
      <CanvasContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />

      {/* Inline Text Editor Overlay (on double-click of a text node) */}
      {editingTextId && (() => {
        const tn = doc.nodes[editingTextId] as TextNode | undefined;
        if (!tn || tn.type !== 'text') return null;
        return (
          <textarea
            autoFocus
            value={editingTextVal}
            onChange={(e) => setEditingTextVal(e.target.value)}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={commitInlineText}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setEditingTextId(null);
              } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                commitInlineText();
              }
            }}
            style={{
              position: 'absolute',
              left: camera.x + tn.x * camera.zoom - 4,
              top: camera.y + tn.y * camera.zoom - 4,
              minWidth: Math.max(120, tn.width * camera.zoom + 8),
              minHeight: Math.max(36, tn.height * camera.zoom + 8),
              fontSize: Math.max(11, ptToCssPx(tn.fontSizePt) * camera.zoom),
              zIndex: 40
            }}
            className="sf-focus resize rounded-md border-2 border-teal-600 bg-white px-2 py-1 text-slate-900 shadow-lg outline-none"
          />
        );
      })()}

      {/* Review Annotation Pins Overlay (anchored in world coords, excluded from exports by default) */}
      {showAnnotations && (doc.annotations ?? []).length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
          {(doc.annotations ?? []).map((ann, idx) => {
            const sx = camera.x + ann.x * camera.zoom;
            const sy = camera.y + ann.y * camera.zoom;
            const isOpen = activeAnnotationId === ann.id;
            return (
              <div
                key={ann.id}
                className="pointer-events-auto absolute"
                style={{ left: sx, top: sy, transform: 'translate(-50%, -50%)' }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    commandManager.beginTransaction('Mover nota de revisão');
                    interactionRef.current = {
                      kind: 'drag-annotation',
                      annId: ann.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startX: ann.x,
                      startY: ann.y
                    };
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveAnnotationId(isOpen ? null : ann.id);
                  }}
                  title={ann.text || (en ? 'Review note' : 'Nota de revisão')}
                  className={`sf-focus flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold text-white shadow-md transition-transform hover:scale-110 ${
                    ann.resolved ? 'bg-slate-500 opacity-75' : 'bg-amber-500'
                  }`}
                >
                  {idx + 1}
                </button>

                {isOpen && (
                  <div className="absolute top-7 left-1/2 z-30 w-60 -translate-x-1/2 rounded-xl border border-slate-200 bg-white p-2.5 text-[11px] shadow-xl">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        {en ? `Note #${idx + 1}` : `Nota #${idx + 1}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateAnnotation(ann.id, { resolved: !ann.resolved })}
                        className={`sf-focus rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          ann.resolved
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-800 hover:bg-emerald-50 hover:text-emerald-700'
                        }`}
                      >
                        {ann.resolved ? (en ? 'Resolved ✓' : 'Resolvida ✓') : en ? 'Mark resolved' : 'Resolver'}
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      autoFocus
                      value={ann.text}
                      onChange={(e) => updateAnnotation(ann.id, { text: e.target.value })}
                      placeholder={en ? 'Write review note…' : 'Escreva a nota de revisão…'}
                      className="sf-focus w-full rounded-md border border-slate-200 bg-slate-50 p-1.5 text-[11px] text-slate-900"
                    />
                    <div className="mt-1.5 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => deleteAnnotation(ann.id)}
                        className="sf-focus rounded px-1.5 py-0.5 text-[10px] font-medium text-red-600 hover:bg-red-50"
                      >
                        {en ? 'Delete' : 'Excluir'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveAnnotationId(null)}
                        className="sf-focus rounded bg-[#0b6e66] px-2.5 py-0.5 text-[10px] font-medium text-white hover:bg-[#085952]"
                      >
                        {en ? 'Done' : 'Concluir'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Functional Rulers (drag out guides, live cursor crosshair, selection span, unit toggle) */}
      {showRulers && (
        <>
          {/* Persistent draggable guide lines inside world viewport */}
          {userGuides.map((g) => {
            const isDraggingThis = activeGuideDrag?.id === g.id;
            if (g.axis === 'x') {
              const sx = camera.x + g.position * camera.zoom;
              if (sx < 18 || sx > size.width + 4) return null;
              return (
                <div
                  key={g.id}
                  title={en ? 'Drag to move · Drag back to ruler or double-click to remove' : 'Arraste para mover · Volte p/ régua ou duplo clique para remover'}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    e.stopPropagation();
                    interactionRef.current = { kind: 'drag-guide', guideId: g.id, axis: 'x' };
                    setActiveGuideDrag({ id: g.id, axis: 'x', position: g.position });
                    containerRef.current?.setPointerCapture(e.pointerId);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    removeUserGuide(g.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    removeUserGuide(g.id);
                  }}
                  style={{ left: sx - 3 }}
                  className="pointer-events-auto absolute top-6 bottom-0 z-20 w-[7px] cursor-col-resize group"
                >
                  <div
                    className={`mx-auto h-full w-px transition-colors ${
                      isDraggingThis ? 'bg-sky-600 shadow-[0_0_0_1px_rgba(2,132,199,0.25)]' : 'bg-cyan-500/80 group-hover:bg-sky-600'
                    }`}
                  />
                  {isDraggingThis && (
                    <div className="pointer-events-none absolute top-2 left-2.5 rounded bg-sky-700 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white shadow-sm tabular-nums">
                      X: {fmtUnitVal(g.position)}
                    </div>
                  )}
                </div>
              );
            }
            const sy = camera.y + g.position * camera.zoom;
            if (sy < 18 || sy > size.height + 4) return null;
            return (
              <div
                key={g.id}
                title={en ? 'Drag to move · Drag back to ruler or double-click to remove' : 'Arraste para mover · Volte p/ régua ou duplo clique para remover'}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  interactionRef.current = { kind: 'drag-guide', guideId: g.id, axis: 'y' };
                  setActiveGuideDrag({ id: g.id, axis: 'y', position: g.position });
                  containerRef.current?.setPointerCapture(e.pointerId);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  removeUserGuide(g.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  removeUserGuide(g.id);
                }}
                style={{ top: sy - 3 }}
                className="pointer-events-auto absolute right-0 left-6 z-20 h-[7px] cursor-row-resize group"
              >
                <div
                  className={`my-auto h-px w-full transition-colors ${
                    isDraggingThis ? 'bg-sky-600 shadow-[0_0_0_1px_rgba(2,132,199,0.25)]' : 'bg-cyan-500/80 group-hover:bg-sky-600'
                  }`}
                />
                {isDraggingThis && (
                  <div className="pointer-events-none absolute top-2.5 left-2 rounded bg-sky-700 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white shadow-sm tabular-nums">
                    Y: {fmtUnitVal(g.position)}
                  </div>
                )}
              </div>
            );
          })}

          {/* Horizontal top ruler (drag down to spawn a horizontal guide!) */}
          <div
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
              const id = addUserGuide('y', wy);
              interactionRef.current = {
                kind: 'drag-guide',
                guideId: id,
                axis: 'y',
                spawnedFromRuler: true,
                startClientX: e.clientX,
                startClientY: e.clientY
              };
              setActiveGuideDrag({ id, axis: 'y', position: wy });
              containerRef.current?.setPointerCapture(e.pointerId);
            }}
            title={en ? 'Drag down to add a guide · Click to open guide layouts' : 'Arraste para baixo p/ criar guia · Clique p/ abrir layouts'}
            className="pointer-events-auto absolute top-0 right-0 left-6 z-30 h-6 cursor-row-resize overflow-hidden border-b border-slate-300/80 bg-white/95 text-[9px] text-slate-500 tabular-nums backdrop-blur-xs select-none"
          >
            {/* Selection span highlight */}
            {selSpan && (
              <div
                style={{
                  left: Math.max(0, camera.x + selSpan.minX * camera.zoom - 24),
                  width: Math.max(2, (selSpan.maxX - selSpan.minX) * camera.zoom)
                }}
                className="pointer-events-none absolute top-0 bottom-0 bg-teal-500/20 border-x border-teal-600/50"
              />
            )}
            {rulerTicksX.map((val) => {
              const sx = camera.x + toCssPx(val, unit) * camera.zoom - 24;
              if (sx < -40 || sx > size.width) return null;
              const subStep = tickStepUnit * 0.5;
              const subSx = camera.x + toCssPx(val + subStep, unit) * camera.zoom - 24;
              return (
                <div key={`tx-${val}`}>
                  <div
                    className={`absolute top-0 bottom-0 border-l pl-0.5 pt-0.5 ${
                      val === 0 ? 'border-teal-600 font-bold text-teal-800' : 'border-slate-300'
                    }`}
                    style={{ left: sx }}
                  >
                    {val}
                  </div>
                  <div
                    className="absolute bottom-0 h-1.5 border-l border-slate-300/70"
                    style={{ left: subSx }}
                  />
                </div>
              );
            })}
            {/* Live cursor crosshair */}
            {cursorWorld && (
              <div
                style={{ left: camera.x + cursorWorld.x * camera.zoom - 24 }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-teal-600"
              />
            )}
          </div>

          {/* Vertical left ruler (drag right to spawn a vertical guide!) */}
          <div
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              const rect = containerRef.current?.getBoundingClientRect();
              if (!rect) return;
              const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
              const id = addUserGuide('x', wx);
              interactionRef.current = {
                kind: 'drag-guide',
                guideId: id,
                axis: 'x',
                spawnedFromRuler: true,
                startClientX: e.clientX,
                startClientY: e.clientY
              };
              setActiveGuideDrag({ id, axis: 'x', position: wx });
              containerRef.current?.setPointerCapture(e.pointerId);
            }}
            title={en ? 'Drag right to add a guide · Click to open guide layouts' : 'Arraste para a direita p/ criar guia · Clique p/ abrir layouts'}
            className="pointer-events-auto absolute top-6 bottom-0 left-0 z-30 w-6 cursor-col-resize overflow-hidden border-r border-slate-300/80 bg-white/95 text-[8.5px] text-slate-500 tabular-nums backdrop-blur-xs select-none"
          >
            {selSpan && (
              <div
                style={{
                  top: Math.max(0, camera.y + selSpan.minY * camera.zoom - 24),
                  height: Math.max(2, (selSpan.maxY - selSpan.minY) * camera.zoom)
                }}
                className="pointer-events-none absolute right-0 left-0 bg-teal-500/20 border-y border-teal-600/50"
              />
            )}
            {rulerTicksY.map((val) => {
              const sy = camera.y + toCssPx(val, unit) * camera.zoom - 24;
              if (sy < -40 || sy > size.height) return null;
              const subStep = tickStepUnit * 0.5;
              const subSy = camera.y + toCssPx(val + subStep, unit) * camera.zoom - 24;
              return (
                <div key={`ty-${val}`}>
                  <div
                    className={`absolute right-0 left-0 border-t pt-0.5 text-center ${
                      val === 0 ? 'border-teal-600 font-bold text-teal-800' : 'border-slate-300'
                    }`}
                    style={{ top: sy }}
                  >
                    {val}
                  </div>
                  <div
                    className="absolute right-0 w-1.5 border-t border-slate-300/70"
                    style={{ top: subSy }}
                  />
                </div>
              );
            })}
            {cursorWorld && (
              <div
                style={{ top: camera.y + cursorWorld.y * camera.zoom - 24 }}
                className="pointer-events-none absolute right-0 left-0 h-px bg-teal-600"
              />
            )}
          </div>

          {/* Interactive corner button: click cycles mm -> cm -> px; right-click clears guides */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              const next: 'mm' | 'cm' | 'px' = unit === 'mm' ? 'cm' : unit === 'cm' ? 'px' : 'mm';
              setRulerUnit(next);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (userGuides.length > 0) clearUserGuides();
            }}
            title={
              userGuides.length > 0
                ? en
                  ? `Unit: ${unit} (click to switch · right-click clears ${userGuides.length} guide(s))`
                  : `Unidade: ${unit} (clique troca · botão direito limpa ${userGuides.length} guia(s))`
                : en
                ? `Unit: ${unit} (click to cycle mm/cm/px)`
                : `Unidade: ${unit} (clique alterna mm/cm/px)`
            }
            className={`sf-focus pointer-events-auto absolute top-0 left-0 z-30 flex h-6 w-6 items-center justify-center border-r border-b border-slate-300/80 text-[8.5px] font-bold transition-colors ${
              userGuides.length > 0
                ? 'bg-cyan-50 text-cyan-800 hover:bg-cyan-100'
                : 'bg-slate-50 text-slate-600 hover:bg-teal-50 hover:text-teal-800'
            }`}
          >
            {unit}
          </button>

          {/* Minimalist ruler + gear button opening preset/custom guide layouts */}
          <button
            ref={guidesBtnRef}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setGuidesMenuOpen((v) => !v);
            }}
            aria-expanded={guidesMenuOpen}
            aria-label={en ? 'Ruler & guide layouts' : 'Layouts de régua e guias'}
            title={en ? 'Ruler & guide layouts (center on paper, presets, saved)' : 'Régua e guias (centralizar no papel, layouts e salvos)'}
            className={`sf-focus pointer-events-auto absolute top-0 left-6 z-30 flex h-6 w-7 items-center justify-center border-r border-b border-slate-300/80 transition-colors ${
              guidesMenuOpen
                ? 'bg-teal-600 text-white'
                : userGuides.length > 0
                ? 'bg-cyan-50 text-cyan-900 hover:bg-cyan-100'
                : 'bg-white/95 text-slate-600 hover:bg-teal-50 hover:text-teal-800'
            }`}
          >
            <span className="relative flex items-center justify-center">
              <Ruler className="h-3.5 w-3.5" aria-hidden="true" />
              <Settings
                className="absolute -right-1 -bottom-0.5 h-2 w-2 rounded-full bg-current/10"
                strokeWidth={2.5}
                aria-hidden="true"
              />
            </span>
          </button>

          <RulerGuidesPopover
            open={guidesMenuOpen}
            en={en}
            boardW={boardW}
            boardH={boardH}
            currentGuides={userGuides}
            ignoreRef={guidesBtnRef}
            onApplyGuides={(guides, mode) => {
              setUserGuides(guides, mode);
            }}
            onAddPaperCenterGuide={(axis) => {
              const cx = boardW / 2;
              const cy = boardH / 2;
              const next: Array<{ axis: 'x' | 'y'; position: number }> =
                axis === 'x'
                  ? [{ axis: 'x', position: cx }]
                  : axis === 'y'
                  ? [{ axis: 'y', position: cy }]
                  : [
                      { axis: 'x', position: cx },
                      { axis: 'y', position: cy }
                    ];
              setUserGuides(next, 'add');
            }}
            onUndoGuides={undoUserGuides}
            canUndoGuides={userGuidesHistory.length > 0}
            onClearGuides={clearUserGuides}
            onClose={() => setGuidesMenuOpen(false)}
          />

          {userGuides.length > 0 && !guidesMenuOpen && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                clearUserGuides();
              }}
              title={en ? `Clear ${userGuides.length} guide(s)` : `Limpar ${userGuides.length} linha(s)-guia`}
              className="sf-focus pointer-events-auto absolute top-7 left-7 z-30 rounded-full border border-cyan-300 bg-white/95 px-2 py-0.5 text-[9.5px] font-semibold text-cyan-900 shadow-xs hover:bg-cyan-50"
            >
              {en ? `Clear ${userGuides.length} guide(s)` : `Limpar ${userGuides.length} guia(s)`}
            </button>
          )}
        </>
      )}

      {/* Collapsible Diagnostics Pill (desktop/tablet; hidden on phones to keep canvas uncluttered) */}
      <div
        className={`pointer-events-auto absolute bottom-3 left-3 z-30 flex-col items-start gap-2 sm:left-7 ${
          compactMobile ? 'hidden' : 'hidden sm:flex'
        }`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {diagOpen && (
          <div className="w-64 rounded-xl border border-slate-200 bg-white p-3 text-[11px] text-slate-700 shadow-[0_10px_28px_rgba(15,23,42,0.12)]">
            <div className="mb-2 flex items-center gap-1.5 font-semibold text-slate-900">
              <SlidersHorizontal className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
              {en ? 'Engine Diagnostics' : 'Diagnóstico do Motor'}
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
              <div className="rounded-md bg-slate-50 p-1.5">
                <div className="text-slate-500">Frame p50 / p95</div>
                <div className="font-semibold text-slate-900">{metrics.frameMsP50} / {metrics.frameMsP95} ms</div>
              </div>
              <div className="rounded-md bg-slate-50 p-1.5">
                <div className="text-slate-500">{en ? 'Visible' : 'Visíveis'}</div>
                <div className="font-semibold text-slate-900">{metrics.visibleNodes}/{metrics.totalNodes}</div>
              </div>
              <div className="rounded-md bg-slate-50 p-1.5">
                <div className="text-slate-500">Cache LRU</div>
                <div className="font-semibold text-slate-900">{metrics.cacheEntries} ({metrics.cacheMb} MB)</div>
              </div>
              <div className="rounded-md bg-slate-50 p-1.5">
                <div className="text-slate-500">Hits / Misses</div>
                <div className="font-semibold text-slate-900">{metrics.cacheHits} / {metrics.cacheMisses}</div>
              </div>
            </div>
            <div className="mt-2.5 flex items-center gap-3 text-[11px]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={enableCache} onChange={(e) => setEnableCache(e.target.checked)} className="accent-teal-700" />
                Cache
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input type="checkbox" checked={enableCulling} onChange={(e) => setEnableCulling(e.target.checked)} className="accent-teal-700" />
                Culling
              </label>
            </div>
            <button
              type="button"
              onClick={runPanZoomSweep}
              disabled={sweeping}
              className="sf-focus mt-2.5 w-full rounded-lg bg-[#0b6e66] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#085952] disabled:opacity-50"
            >
              {sweeping
                ? en ? 'Measuring pan/zoom…' : 'Medindo pan/zoom…'
                : en ? 'Run Pan/Zoom Test' : 'Executar Teste Pan/Zoom'}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setDiagOpen((v) => !v)}
          aria-expanded={diagOpen}
          className="sf-focus flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.08)] hover:border-teal-300 tabular-nums sm:gap-2 sm:px-3"
        >
          <Activity className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
          <span className="hidden sm:inline">{metrics.fps} FPS</span>
          <span className="hidden text-slate-300 sm:inline">|</span>
          <span>{metrics.frameMsP50} ms</span>
          <span className="hidden text-slate-300 md:inline">|</span>
          <span className="hidden text-slate-500 md:inline">
            {diagOpen ? (en ? 'Close' : 'Fechar') : en ? 'Diagnostics' : 'Diagnóstico'}
          </span>
        </button>
      </div>

      {/* One-time dismissible touch gesture tip (mobile phones only) */}
      {compactMobile && !touchTipDismissed && !editingTextId && selectedNodeIds.length === 0 && (
        <div
          role="status"
          aria-live="polite"
          onPointerDown={(e) => e.stopPropagation()}
          className={`pointer-events-auto absolute left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-2 rounded-full bg-slate-900/88 px-3 py-1.5 text-[11px] font-medium text-white shadow-lg backdrop-blur-xs ${
            doc.nodeOrder.length > 0 ? 'bottom-[52px]' : 'top-8'
          }`}
        >
          <span className="truncate">
            {en
              ? '1 finger pans · 2 fingers zoom · tap + to add'
              : '1 dedo move · 2 dedos dão zoom · toque em + p/ criar'}
          </span>
          <button
            type="button"
            onClick={dismissTouchTip}
            aria-label={en ? 'Dismiss tip' : 'Dispensar dica'}
            className="sf-focus flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Contextual zero-model "Next likely element" ribbon (hidden while mobile touch tip is visible) */}
      {(!compactMobile || touchTipDismissed) && (
        <NextElementBar compactMobile={compactMobile} />
      )}

      {/* Floating Zoom Bar (centered thumb-friendly pill on phones; bottom-right on desktop/tablet) */}
      <div
        className={`pointer-events-auto absolute flex items-center gap-0.5 rounded-full border border-slate-200 p-1 text-[11px] backdrop-blur-xs tabular-nums ${
          compactMobile
            ? 'bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 shadow-[0_4px_14px_rgba(15,23,42,0.12)]'
            : 'bottom-2.5 left-1/2 -translate-x-1/2 bg-white/95 shadow-[0_4px_14px_rgba(15,23,42,0.12)] sm:right-3 sm:bottom-3 sm:left-auto sm:translate-x-0 sm:bg-white sm:shadow-[0_2px_8px_rgba(15,23,42,0.08)]'
        }`}
        onPointerDown={(e) => e.stopPropagation()}
        role="group"
        aria-label={en ? 'Zoom controls' : 'Controles de zoom'}
      >
        <button
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
          aria-label={en ? 'Zoom out' : 'Diminuir zoom'}
          className="sf-focus flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 sm:h-6 sm:w-6"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => {
            const bw = toCssPx(doc.document.width, doc.document.unit);
            const bh = toCssPx(doc.document.height, doc.document.unit);
            setCamera({
              x: Math.round((size.width - bw) / 2),
              y: Math.round((size.height - bh) / 2),
              zoom: 1
            });
          }}
          aria-label={en ? 'Actual size 100%' : 'Tamanho real 100%'}
          title={en ? 'Actual size (100% · Ctrl+1)' : 'Tamanho real (100% · Ctrl+1)'}
          className="sf-focus min-w-[46px] rounded-full px-1.5 py-1 text-center font-medium text-slate-800 hover:bg-slate-100 sm:min-w-[44px] sm:py-0.5"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          aria-label={en ? 'Zoom in' : 'Aumentar zoom'}
          className="sf-focus flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 sm:h-6 sm:w-6"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-slate-200" />
        <button
          type="button"
          onClick={() => setConnectorInsertMode(connectorInsertMode === 'auto' ? 'ctrl' : 'auto')}
          aria-pressed={connectorInsertMode === 'auto'}
          aria-label={
            connectorInsertMode === 'auto'
              ? en ? 'Insert into arrows: Auto (click for Ctrl only)' : 'Inserir em setas: Auto (clique p/ só Ctrl)'
              : en ? 'Insert into arrows: Ctrl only (click for Auto)' : 'Inserir em setas: só Ctrl (clique p/ Auto)'
          }
          title={
            connectorInsertMode === 'auto'
              ? en
                ? 'Smart arrow insertion: Auto (drop onto any arrow). Click to require Ctrl.'
                : 'Inserção em setas: Auto (soltar na seta). Clique para exigir Ctrl.'
              : en
                ? 'Smart arrow insertion: Ctrl+drag only. Click to switch to Auto.'
                : 'Inserção em setas: só com Ctrl+arrastar. Clique para mudar para Auto.'
          }
          className={`sf-focus flex h-8 items-center gap-1 rounded-full px-2 text-[10px] font-semibold transition-colors sm:h-6 ${
            connectorInsertMode === 'auto'
              ? 'bg-teal-50 text-teal-800 ring-1 ring-teal-200/80 hover:bg-teal-100'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <GitMerge className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">{connectorInsertMode === 'auto' ? 'Auto' : 'Ctrl'}</span>
        </button>
        <button
          type="button"
          onClick={() => setShowRulers(!showRulers)}
          aria-pressed={showRulers}
          aria-label={showRulers ? (en ? 'Hide rulers' : 'Ocultar régua') : en ? 'Show rulers' : 'Mostrar régua'}
          title={showRulers ? (en ? 'Hide rulers' : 'Ocultar régua') : en ? 'Show rulers' : 'Mostrar régua'}
          className={`sf-focus flex h-8 w-8 items-center justify-center rounded-full sm:h-6 sm:w-6 ${
            showRulers ? 'bg-teal-50 text-teal-800' : 'text-slate-500 hover:bg-slate-100'
          }`}
        >
          <Ruler className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={fitToView}
          aria-label={en ? 'Fit artboard to screen' : 'Ajustar prancheta à tela'}
          title={en ? 'Fit to screen' : 'Ajustar à tela'}
          className="sf-focus flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 sm:h-6 sm:w-6"
        >
          <Maximize2 className="h-3.5 w-3.5 sm:h-3 sm:w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
