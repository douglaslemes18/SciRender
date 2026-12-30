import { create } from 'zustand';
import {
  alignNodes,
  appendFlowNodesToDraft,
  applyJournalPreset,
  applyJournalTheme,
  applyPanelTemplate,
  buildProtocolFlowchartNodes,
  CommandManager,
  computeDraftLabelPlacement,
  computePathBrushBounds,
  createEmptyDocument,
  detachDeletedNodeAnchors,
  distributeNodes,
  duplicatePanelStage,
  extractColorsFromSvg,
  fromCssPx,
  groupNodes,
  harmonizeSceneGraphPalette,
  parseScientificRuns,
  PATH_BRUSH_DEFAULTS,
  pruneUnusedAssets,
  ptToCssPx,
  recomputeConnectorBounds,
  renumberPanels,
  bypassAndUnlinkNode,
  chooseBestAnchorPair,
  splitConnectorWithNode,
  syncAnchoredConnectors,
  toCssPx,
  ungroupNode,
  type AlignMode,
  type Annotation,
  type CameraState,
  type CatalogItem,
  type ConnectorAnchor,
  type PanelLabelStyle,
  type ConnectorNode,
  type CustomAnchorPoint,
  type CvdMode,
  type DraftLabelPreference,
  type FlowLayoutMode,
  type FlowStep,
  type FlowThemeId,
  type HistoryInfo,
  type IconNode,
  type JournalThemeId,
  type PanelTemplateId,
  type PathBrushKind,
  type PathBrushNode,
  type PhysicalUnit,
  type Point2D,
  type ScaleBarNode,
  type SceneGraph,
  type SceneNode,
  type ScientificDraftPlan,
  type ShapeKind,
  type ShapeNode,
  type SnapGuide,
  type TextNode
} from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import {
  cacheSvgLocal,
  clearWorkspaceLocal,
  deleteProjectLocal,
  deleteUserTemplateLocal,
  deleteUserUploadLocal,
  getCachedSvgLocal,
  listProjectsLocal,
  listUserTemplatesLocal,
  listUserUploadsLocal,
  loadWorkspaceLocal,
  saveProjectLocal,
  saveUserTemplateLocal,
  saveUserUploadLocal,
  saveWorkspaceLocal,
  type SavedProjectRecord,
  type SavedUserTemplateRecord,
  type SavedUserUploadRecord
} from '../lib/local-db.js';
import { getCurrentLocale } from '../lib/i18n.js';
import { sanitizeSvgClient } from '../lib/sanitize-svg.js';
import { getStaticCatalogItemsByIds, loadStaticSources, searchStaticCatalog } from '../lib/static-catalog.js';
import type { ProcessedUserUpload } from '../lib/upload-sanitizer.js';

export interface SourceStatus {
  id: string;
  name: string;
  homeUrl: string;
  defaultLicense: string;
  shareAlike: boolean;
  format: string;
  mode: string;
  status: string;
  itemCount: number;
  cachedCount: number;
  lastMessage: string | null;
  attributionNote: string;
  description: string;
}

export interface PerfMetrics {
  fps: number;
  frameMsP50: number;
  frameMsP95: number;
  totalNodes: number;
  visibleNodes: number;
  cacheEntries: number;
  cacheMb: number;
  cacheHits: number;
  cacheMisses: number;
  lastLoadMs: number;
}

export type ScenePresetMode = 'workspace' | 'collision' | 'benchmark';
export type EditorTool = 'select' | 'pan' | 'text' | 'shape' | 'connector' | 'pathBrush' | 'comment';

export interface CopiedStyle {
  sourceType: SceneNode['type'];
  opacity: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  strokeStyle?: 'solid' | 'dashed';
  cornerRadius?: number;
  fontFamily?: string;
  fontSizePt?: number;
  fontWeight?: TextNode['fontWeight'];
  fontStyle?: 'normal' | 'italic';
  textAlign?: 'left' | 'center' | 'right';
  lineHeight?: number;
  curveStyle?: ConnectorNode['curveStyle'];
  startMarker?: ConnectorNode['startMarker'];
  endMarker?: ConnectorNode['endMarker'];
  color?: string;
  thickness?: number;
  colorOverrides?: Record<string, string>;
}

function findCascadeOffset(doc: SceneGraph, baseX: number, baseY: number): { x: number; y: number } {
  let x = Math.round(baseX);
  let y = Math.round(baseY);
  for (let i = 0; i < 8; i++) {
    const clash = doc.nodeOrder.some((id) => {
      const n = doc.nodes[id];
      return n && n.type !== 'connector' && Math.abs(n.x - x) < 10 && Math.abs(n.y - y) < 10;
    });
    if (!clash) break;
    x += 18;
    y += 18;
  }
  return { x, y };
}

function estimateTextBoxHeight(node: TextNode): number {
  const fontSizePx = ptToCssPx(node.fontSizePt);
  const lineH = fontSizePx * node.lineHeight;
  const avgCharW = fontSizePx * (node.fontWeight === 'bold' || Number(node.fontWeight) >= 600 ? 0.58 : 0.54);
  const charsPerLine = Math.max(4, Math.floor((node.width - 4) / Math.max(3, avgCharW)));
  const rawLines = node.text.split(/\r?\n/);
  let totalLines = 0;
  for (const raw of rawLines) {
    const plain = parseScientificRuns(raw).map((r) => r.text).join('');
    if (!plain) {
      totalLines += 1;
      continue;
    }
    const words = plain.split(/\s+/);
    let curLen = 0;
    let wrapped = 1;
    for (const w of words) {
      if (curLen === 0) {
        curLen = w.length;
        while (curLen > charsPerLine) {
          wrapped += 1;
          curLen -= charsPerLine;
        }
      } else if (curLen + 1 + w.length <= charsPerLine) {
        curLen += 1 + w.length;
      } else {
        wrapped += 1;
        curLen = w.length;
      }
    }
    totalLines += wrapped;
  }
  return Math.max(Math.ceil(lineH + 6), Math.ceil(totalLines * lineH + 8));
}
export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const RECENT_ICONS_KEY = 'scirender-recent-icons-v1';
const FAV_ICONS_KEY = 'scirender-fav-icons-v1';

function loadCatalogList(key: string): CatalogItem[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CatalogItem[]) : [];
  } catch {
    return [];
  }
}

function persistCatalogList(key: string, items: CatalogItem[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function detectPanelStyle(panels: ReadonlyArray<{ label: string }>): PanelLabelStyle {
  const first = panels[0]?.label?.trim() ?? '';
  if (/^Fig\.\s*\d+[A-Z]/i.test(first)) return 'Fig. 1A';
  if (/^\d+[A-Z]$/i.test(first)) return '1A';
  if (/^[a-z]$/.test(first)) return 'a';
  return 'A';
}

function isEnglishLocale(): boolean {
  try {
    return getCurrentLocale() === 'en';
  } catch {
    return false;
  }
}

function buildStarterDocument(): SceneGraph {
  const doc = createEmptyDocument({
    title: isEnglishLocale() ? 'Figure 1' : 'Figura 1',
    unit: 'mm',
    width: 180,
    height: 105,
    dpi: 300,
    backgroundColor: '#ffffff'
  });
  const boardW = toCssPx(180, 'mm');
  const boardH = toCssPx(105, 'mm');
  const gap = 14;
  const margin = 18;
  const pw = Math.round((boardW - margin * 2 - gap * 2) / 3);
  const ph = Math.round(boardH - margin * 2);
  doc.panels = [
    { id: 'panel_a', label: 'A', x: margin, y: margin, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'panel_b', label: 'B', x: margin + pw + gap, y: margin, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' },
    { id: 'panel_c', label: 'C', x: margin + (pw + gap) * 2, y: margin, width: pw, height: ph, locked: false, backgroundColor: '#f8fafc' }
  ];
  return doc;
}

const initialMgr = new CommandManager(buildStarterDocument());
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

interface EditorStore {
  commandManager: CommandManager;
  doc: SceneGraph;
  history: HistoryInfo;
  svgAssets: Record<string, string>;
  extractedColorsByAsset: Record<string, string[]>;
  originalRasterDataByAsset: Record<string, string>;
  userUploads: SavedUserUploadRecord[];
  userTemplates: SavedUserTemplateRecord[];
  savedProjects: SavedProjectRecord[];
  activeProjectId: string | null;
  showAnnotations: boolean;
  activeAnnotationId: string | null;
  bgEditor: {
    open: boolean;
    mode: 'insert' | 'edit';
    title: string;
    sourceDataUrl: string;
    nodeId?: string;
    fallbackUpload?: ProcessedUserUpload;
  } | null;
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  activeEndpoint: { connId: string; end: 'source' | 'target' } | null;
  clipboardNodes: SceneNode[];
  copiedStyle: CopiedStyle | null;
  camera: CameraState;
  mode: ScenePresetMode;
  enableCache: boolean;
  enableCulling: boolean;
  showRulers: boolean;
  rulerUnit: 'auto' | 'mm' | 'cm' | 'px';
  userGuides: Array<{ id: string; axis: 'x' | 'y'; position: number }>;
  userGuidesHistory: Array<Array<{ id: string; axis: 'x' | 'y'; position: number }>>;
  snapEnabled: boolean;
  connectorInsertMode: 'auto' | 'ctrl';
  snapGuides: SnapGuide[];
  tool: EditorTool;
  activeBrushKind: PathBrushKind;
  cvdMode: CvdMode;
  editingAnchorsNodeId: string | null;
  catalogItems: CatalogItem[];
  catalogTotal: number;
  recentIcons: CatalogItem[];
  favIcons: CatalogItem[];
  sources: SourceStatus[];
  loadingCatalog: boolean;
  loadingMoreCatalog: boolean;
  loadingScene: boolean;
  saveState: SaveState;
  lastSavedAt: string | null;
  statusMessage: string | null;
  metrics: PerfMetrics;
  bitmapVersion: number;

  setCamera: (camera: CameraState) => void;
  setTool: (tool: EditorTool) => void;
  setEditingAnchorsNodeId: (nodeId: string | null) => void;
  addCustomAnchor: (nodeId: string, relX: number, relY: number, label?: string) => string | null;
  moveCustomAnchor: (nodeId: string, anchorId: string, relX: number, relY: number, commit?: boolean) => void;
  removeCustomAnchor: (nodeId: string, anchorId: string) => void;
  replicateCustomAnchors: (sourceNodeId: string, scope: 'all' | 'icons' | 'selected') => number;
  setActiveBrushKind: (kind: PathBrushKind) => void;
  setCvdMode: (mode: CvdMode) => void;
  selectNode: (id: string | null, additive?: boolean) => void;
  setSelection: (ids: string[]) => void;
  selectAll: () => void;
  toggleFavIcon: (item: CatalogItem) => void;
  setActiveEndpoint: (ep: { connId: string; end: 'source' | 'target' } | null) => void;
  nudgeSelection: (dx: number, dy: number) => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  copyStyleSelected: () => void;
  pasteStyleSelected: () => void;
  setSnapGuides: (guides: SnapGuide[]) => void;
  setEnableCache: (enabled: boolean) => void;
  setEnableCulling: (enabled: boolean) => void;
  setShowRulers: (show: boolean) => void;
  setRulerUnit: (unit: 'auto' | 'mm' | 'cm' | 'px') => void;
  addUserGuide: (axis: 'x' | 'y', position: number) => string;
  setUserGuides: (guides: Array<{ axis: 'x' | 'y'; position: number }>, mode?: 'replace' | 'add') => void;
  moveUserGuide: (id: string, position: number) => void;
  removeUserGuide: (id: string) => void;
  clearUserGuides: () => void;
  undoUserGuides: () => void;
  setSnapEnabled: (enabled: boolean) => void;
  setConnectorInsertMode: (mode: 'auto' | 'ctrl') => void;
  updateMetrics: (partial: Partial<PerfMetrics>) => void;
  bumpBitmapVersion: () => void;
  setStatus: (msg: string | null) => void;

  hydrateWorkspace: () => Promise<void>;
  scheduleAutoSave: () => void;
  flushAutoSave: () => Promise<void>;
  resetNewDocument: () => Promise<void>;
  loadScifigDocument: (doc: SceneGraph, incomingAssets?: Readonly<Record<string, string>>) => void;
  updateDocumentMeta: (partial: {
    title?: string;
    unit?: PhysicalUnit;
    width?: number;
    height?: number;
    dpi?: number;
    backgroundColor?: string;
    gridEnabled?: boolean;
  }) => void;

  fetchSources: () => Promise<void>;
  searchCatalog: (params: {
    q?: string;
    source?: string;
    excludeSources?: string[];
    category?: string;
    license?: string;
    excludeShareAlike?: boolean;
    limit?: number;
    offset?: number;
    append?: boolean;
  }) => Promise<void>;
  fetchNormalizedSvg: (asset: CatalogItem) => Promise<string>;
  addIconToCanvas: (
    asset: CatalogItem,
    dropX?: number,
    dropY?: number,
    opts?: { insertIntoConnId?: string }
  ) => Promise<void>;
  addUserUpload: (
    upload: ProcessedUserUpload,
    opts?: { originalDataUrl?: string; skipSaveLibrary?: boolean; initialWidth?: number }
  ) => void;
  saveGeneratedSvgsToLibrary: (uploads: readonly ProcessedUserUpload[]) => void;
  replaceIconWithCatalogItem: (nodeId: string, asset: CatalogItem) => Promise<void>;
  replaceIconWithUpload: (
    nodeId: string,
    upload: ProcessedUserUpload,
    opts?: { originalDataUrl?: string; skipSaveLibrary?: boolean }
  ) => void;
  insertSavedUserUpload: (record: SavedUserUploadRecord) => void;
  toggleFavoriteUserUpload: (assetId: string) => Promise<void>;
  deleteSavedUserUpload: (assetId: string) => Promise<void>;
  saveCurrentAsProject: (customTitle?: string) => Promise<void>;
  openSavedProject: (record: SavedProjectRecord) => void;
  deleteSavedProject: (id: string) => Promise<void>;
  saveCurrentAsTemplate: (customTitle?: string) => Promise<void>;
  openUserTemplate: (record: SavedUserTemplateRecord) => void;
  deleteUserTemplate: (id: string) => Promise<void>;
  toggleShowAnnotations: () => void;
  setActiveAnnotationId: (id: string | null) => void;
  addAnnotation: (x: number, y: number, text?: string) => string;
  updateAnnotation: (id: string, patch: Partial<Pick<Annotation, 'text' | 'resolved' | 'color'>>) => void;
  moveAnnotation: (id: string, x: number, y: number) => void;
  deleteAnnotation: (id: string) => void;
  openBgEditorForUpload: (upload: ProcessedUserUpload, sourceDataUrl: string) => void;
  openBgEditorForNode: (nodeId: string) => void;
  restoreOriginalImageForNode: (nodeId: string) => void;
  closeBgEditor: () => void;
  keepOriginalFromBgEditor: () => void;
  applyBgEditorResult: (transparentPngDataUrl: string, width: number, height: number, originalDataUrl: string) => void;

  applyJournalPresetAction: (presetId: string) => void;
  applyPanelTemplateAction: (templateId: PanelTemplateId) => void;
  duplicatePanelAction: (panelId: string) => void;
  updatePanel: (panelId: string, patch: { label?: string; backgroundColor?: string }) => void;
  deletePanelAction: (panelId: string) => void;
  movePanelOrder: (panelId: string, dir: -1 | 1) => void;
  renumberPanelsAction: (style?: PanelLabelStyle) => void;

  addShape: (kind: ShapeKind, x?: number, y?: number) => void;
  addText: (initialText?: string, x?: number, y?: number) => void;
  addConnector: (curveStyle?: ConnectorNode['curveStyle'], endMarker?: ConnectorNode['endMarker']) => void;
  createConnectorBetween: (source: ConnectorAnchor, target: ConnectorAnchor, curveStyle?: ConnectorNode['curveStyle']) => void;
  autoConnectNodes: (direction: 'horizontal' | 'vertical' | 'snake' | 'circular' | 'order') => number;
  attachConnectorEndpoint: (connId: string, end: 'source' | 'target', anchor: ConnectorAnchor, commit?: boolean) => void;
  flipConnectorDirection: (connId: string) => void;
  resetConnectorCurve: (connId: string) => void;
  setConnectorControlPoint: (connId: string, midpointWorld: Point2D, commit?: boolean) => void;
  addPathBrush: (kind: PathBrushKind, points: Point2D[], closed?: boolean) => void;
  addDemoPathBrush: (kind: PathBrushKind) => void;
  addScaleBar: () => void;

  updateNode: (nodeId: string, updater: (draftNode: SceneNode) => void, label?: string) => void;
  renameNode: (nodeId: string, name: string) => void;
  toggleNodeVisibility: (nodeId: string) => void;
  toggleNodeLock: (nodeId: string) => void;
  toggleNodeSizeLock: (nodeId?: string) => void;
  moveNodeOrder: (nodeId: string, direction: 'up' | 'down' | 'front' | 'back') => void;
  reorderLayer: (draggedId: string, targetId: string, placeAbove: boolean) => void;
  insertProtocolFlowchart: (opts: {
    steps: FlowStep[];
    layout: FlowLayoutMode;
    theme: FlowThemeId;
    numbered: boolean;
    showSubtitles: boolean;
  }) => void;
  duplicateSelected: () => void;
  alignSelected: (mode: AlignMode) => void;
  distributeSelected: (axis: 'horizontal' | 'vertical') => void;
  scaleSelected: (factor: number) => number;
  groupSelected: () => void;
  ungroupSelected: () => void;
  harmonizeFigurePalette: (paletteId: string) => void;
  applyJournalThemeAction: (themeId: JournalThemeId) => void;
  applyFontToAllTexts: (family: string, weight?: TextNode['fontWeight'], style?: TextNode['fontStyle']) => void;
  applyFontPairing: (titleFamily: string, bodyFamily: string) => void;
  applySceneSnapshot: (nextDoc: SceneGraph, label: string, statusMsg?: string) => void;
  insertDraftFromText: (
    plan: ScientificDraftPlan,
    iconMap: ReadonlyMap<string, CatalogItem | null>,
    opts?: {
      layout?: 'horizontal' | 'snake' | 'vertical';
      placement?: 'below' | 'side' | 'replace';
      includeArrows?: boolean;
      useIcons?: boolean;
      labelPreference?: DraftLabelPreference;
      customSvgByEntId?: ReadonlyMap<string, ProcessedUserUpload>;
    }
  ) => Promise<void>;

  loadCollisionScene: () => Promise<void>;
  loadBenchmarkScene: (count?: number) => Promise<void>;

  beginDrag: (nodeId: string) => void;
  dragTo: (nodeId: string, x: number, y: number) => void;
  dragSelectionBy: (
    starts: Readonly<Record<string, { x: number; y: number; points?: Point2D[]; sx?: number; sy?: number; tx?: number; ty?: number; cps?: Point2D[] }>>,
    dx: number,
    dy: number
  ) => void;
  resizeTo: (nodeId: string, x: number, y: number, width: number, height: number) => void;
  scaleSelectionFromSnapshot: (
    starts: Readonly<
      Record<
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
      >
    >,
    factor: number,
    anchorX: number,
    anchorY: number
  ) => void;
  endDrag: () => void;
  insertNodeIntoConnector: (connId: string, nodeId: string) => boolean;
  unlinkNodeConnectors: (nodeId: string) => 'reconnected' | 'detached' | 'none';
  setIconColorOverride: (nodeId: string, originalHex: string, replacementHex: string) => void;
  setIconColorOverridesBatch: (nodeId: string, overrides: Record<string, string>) => void;
  resetIconColors: (nodeId: string) => void;
  updateTextFontSizePt: (nodeId: string, fontSizePt: number) => void;
  deleteSelected: () => void;
  undo: () => void;
  redo: () => void;
}

export const useEditorStore = create<EditorStore>((set, get) => {
  const commitDoc = (nextDoc: SceneGraph, extra?: Partial<EditorStore>) => {
    set({
      doc: nextDoc,
      history: get().commandManager.getHistoryInfo(),
      ...extra
    });
    if (get().mode !== 'benchmark') {
      get().scheduleAutoSave();
    }
  };

  return {
    commandManager: initialMgr,
    doc: initialMgr.getState(),
    history: initialMgr.getHistoryInfo(),
    svgAssets: {},
    extractedColorsByAsset: {},
    originalRasterDataByAsset: {},
    userUploads: [],
    userTemplates: [],
    savedProjects: [],
    activeProjectId: null,
    showAnnotations: true,
    activeAnnotationId: null,
    bgEditor: null,
    selectedNodeId: null,
    selectedNodeIds: [],
    activeEndpoint: null,
    clipboardNodes: [],
    copiedStyle: null,
    camera: { x: 64, y: 44, zoom: 1 },
    mode: 'workspace',
    enableCache: true,
    enableCulling: true,
    showRulers: true,
    rulerUnit: 'auto',
    userGuides: [],
    userGuidesHistory: [],
    snapEnabled: true,
    connectorInsertMode: (() => {
      try {
        return localStorage.getItem('scirender-connector-insert-mode-v1') === 'ctrl' ? 'ctrl' : 'auto';
      } catch {
        return 'auto';
      }
    })(),
    snapGuides: [],
    tool: 'select',
    activeBrushKind: 'membrane',
    cvdMode: 'none',
    editingAnchorsNodeId: null,
    catalogItems: [],
    catalogTotal: 0,
    recentIcons: loadCatalogList(RECENT_ICONS_KEY),
    favIcons: loadCatalogList(FAV_ICONS_KEY),
    sources: [],
    loadingCatalog: false,
    loadingMoreCatalog: false,
    loadingScene: false,
    saveState: 'idle',
    lastSavedAt: null,
    statusMessage: isEnglishLocale()
      ? 'Ready — changes are auto-saved in this browser (IndexedDB).'
      : 'Pronto — alterações salvas automaticamente neste navegador (IndexedDB).',
    bitmapVersion: 0,
    metrics: {
      fps: 0,
      frameMsP50: 0,
      frameMsP95: 0,
      totalNodes: 0,
      visibleNodes: 0,
      cacheEntries: 0,
      cacheMb: 0,
      cacheHits: 0,
      cacheMisses: 0,
      lastLoadMs: 0
    },

    setCamera: (camera) => set({ camera }),
    setTool: (tool) => set({ tool }),
    setActiveBrushKind: (activeBrushKind) => set({ activeBrushKind }),

    setEditingAnchorsNodeId: (editingAnchorsNodeId) => set({ editingAnchorsNodeId }),

    addCustomAnchor: (nodeId, relX, relY, label) => {
      const target = get().commandManager.getState().nodes[nodeId];
      if (!target || target.type === 'connector') return null;
      const anchorId = `anc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const entry: CustomAnchorPoint = {
        id: anchorId,
        relX: Math.round(relX * 1000) / 1000,
        relY: Math.round(relY * 1000) / 1000,
        ...(label ? { label } : {})
      };
      const next = get().commandManager.execute('Adicionar ponto de conexão', (draft) => {
        const n = draft.nodes[nodeId];
        if (!n || n.type === 'connector') return;
        n.customAnchors = [...(n.customAnchors ?? []), entry];
      });
      commitDoc(next);
      return anchorId;
    },

    moveCustomAnchor: (nodeId, anchorId, relX, relY, commit = true) => {
      const rx = Math.round(relX * 1000) / 1000;
      const ry = Math.round(relY * 1000) / 1000;
      const mutate = (draft: SceneGraph) => {
        const n = draft.nodes[nodeId];
        if (!n || !n.customAnchors) return;
        const hit = n.customAnchors.find((a) => a.id === anchorId);
        if (!hit) return;
        hit.relX = rx;
        hit.relY = ry;
        syncAnchoredConnectors(draft, new Set([nodeId]));
      };
      if (!commit) {
        const next = get().commandManager.updateTransaction(mutate);
        set({ doc: next, history: get().commandManager.getHistoryInfo() });
        return;
      }
      const next = get().commandManager.execute('Mover ponto de conexão', mutate);
      commitDoc(next);
    },

    removeCustomAnchor: (nodeId, anchorId) => {
      const next = get().commandManager.execute('Remover ponto de conexão', (draft) => {
        const n = draft.nodes[nodeId];
        if (!n || !n.customAnchors) return;
        n.customAnchors = n.customAnchors.filter((a) => a.id !== anchorId);
        // Detach anchorId references safely while preserving current coordinates
        for (const id of draft.nodeOrder) {
          const c = draft.nodes[id];
          if (!c || c.type !== 'connector') continue;
          if (c.sourceAnchor.nodeId === nodeId && c.sourceAnchor.anchorId === anchorId) {
            delete c.sourceAnchor.anchorId;
          }
          if (c.targetAnchor.nodeId === nodeId && c.targetAnchor.anchorId === anchorId) {
            delete c.targetAnchor.anchorId;
          }
        }
      });
      commitDoc(next);
    },

    replicateCustomAnchors: (sourceNodeId, scope) => {
      const st = get();
      const src = st.commandManager.getState().nodes[sourceNodeId];
      if (!src || src.type === 'connector') return 0;
      const srcAnchors = src.customAnchors ?? [];
      const selectedSet = new Set(st.selectedNodeIds);
      let count = 0;

      const next = st.commandManager.execute('Replicar pontos de conexão', (draft) => {
        const touched = new Set<string>();
        for (const id of draft.nodeOrder) {
          if (id === sourceNodeId) continue;
          const n = draft.nodes[id];
          if (!n || !n.visible || n.type === 'connector' || n.type === 'text' || n.type === 'scaleBar') continue;
          if (scope === 'icons' && n.type !== 'icon') continue;
          if (scope === 'selected' && !selectedSet.has(id)) continue;

          n.customAnchors = srcAnchors.map((a, idx) => ({
            id: `anc_r_${id.slice(0, 6)}_${idx}_${Date.now().toString(36).slice(-3)}`,
            relX: a.relX,
            relY: a.relY,
            ...(a.label ? { label: a.label } : {})
          }));
          touched.add(id);
          count += 1;
        }
        if (touched.size > 0) {
          syncAnchoredConnectors(draft, touched);
        }
      });

      const en = isEnglishLocale();
      commitDoc(next, {
        statusMessage:
          count > 0
            ? en
              ? `Replicated ${srcAnchors.length} point(s) to ${count} item(s) (Ctrl+Z undoes).`
              : `${srcAnchors.length} ponto(s) replicado(s) para ${count} item(ns) (Ctrl+Z desfaz).`
            : en
            ? 'No other matching items found to replicate.'
            : 'Nenhum outro item encontrado para replicar.'
      });
      return count;
    },
    setCvdMode: (cvdMode) => set({ cvdMode }),
    setSnapGuides: (snapGuides) => set({ snapGuides }),
    setEnableCache: (enableCache) => set({ enableCache }),
    setEnableCulling: (enableCulling) => set({ enableCulling }),
    setShowRulers: (showRulers) => set({ showRulers }),
    setRulerUnit: (rulerUnit) => set({ rulerUnit }),
    addUserGuide: (axis, position) => {
      const id = `guide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      set((s) => ({
        userGuidesHistory: [...s.userGuidesHistory.slice(-19), s.userGuides],
        userGuides: [...s.userGuides, { id, axis, position: Math.round(position * 10) / 10 }]
      }));
      return id;
    },
    setUserGuides: (guides, mode = 'replace') => {
      const stamped = guides.map((g, idx) => ({
        id: `guide_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
        axis: g.axis,
        position: Math.round(g.position * 10) / 10
      }));
      set((s) => {
        const nextGuides =
          mode === 'replace'
            ? stamped
            : (() => {
                const existingKeys = new Set(s.userGuides.map((g) => `${g.axis}:${Math.round(g.position)}`));
                const filtered = stamped.filter((g) => !existingKeys.has(`${g.axis}:${Math.round(g.position)}`));
                return [...s.userGuides, ...filtered];
              })();
        return {
          userGuidesHistory: [...s.userGuidesHistory.slice(-19), s.userGuides],
          userGuides: nextGuides
        };
      });
    },
    moveUserGuide: (id, position) => {
      const rounded = Math.round(position * 10) / 10;
      set((s) => ({
        userGuides: s.userGuides.map((g) => (g.id === id ? { ...g, position: rounded } : g))
      }));
    },
    removeUserGuide: (id) => {
      set((s) => {
        const next = s.userGuides.filter((g) => g.id !== id);
        if (next.length === s.userGuides.length) return {};
        return {
          userGuidesHistory: [...s.userGuidesHistory.slice(-19), s.userGuides],
          userGuides: next
        };
      });
    },
    clearUserGuides: () =>
      set((s) => {
        if (s.userGuides.length === 0) return {};
        return {
          userGuidesHistory: [...s.userGuidesHistory.slice(-19), s.userGuides],
          userGuides: []
        };
      }),
    undoUserGuides: () =>
      set((s) => {
        if (s.userGuidesHistory.length === 0) return {};
        const prev = s.userGuidesHistory[s.userGuidesHistory.length - 1]!;
        return {
          userGuides: prev,
          userGuidesHistory: s.userGuidesHistory.slice(0, -1)
        };
      }),
    setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
    setConnectorInsertMode: (connectorInsertMode) => {
      try {
        localStorage.setItem('scirender-connector-insert-mode-v1', connectorInsertMode);
      } catch {}
      set({ connectorInsertMode });
    },
    updateMetrics: (partial) => set((s) => ({ metrics: { ...s.metrics, ...partial } })),
    bumpBitmapVersion: () => set((s) => ({ bitmapVersion: s.bitmapVersion + 1 })),
    setStatus: (statusMessage) => set({ statusMessage }),

    selectNode: (id, additive = false) => {
      if (!id) {
        set({ selectedNodeId: null, selectedNodeIds: [], activeEndpoint: null });
        return;
      }
      if (!additive) {
        const prevEp = get().activeEndpoint;
        set({
          selectedNodeId: id,
          selectedNodeIds: [id],
          activeEndpoint: prevEp && prevEp.connId === id ? prevEp : null
        });
        return;
      }
      const prev = get().selectedNodeIds;
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      set({ selectedNodeIds: next, selectedNodeId: next[next.length - 1] ?? null, activeEndpoint: null });
    },

    setSelection: (ids) => {
      const doc = get().doc;
      const valid = ids.filter((id) => {
        const n = doc.nodes[id];
        return n && n.visible && !n.locked;
      });
      set({ selectedNodeIds: valid, selectedNodeId: valid[valid.length - 1] ?? null, activeEndpoint: null });
    },

    selectAll: () => {
      const doc = get().doc;
      const ids = doc.nodeOrder.filter((id) => {
        const n = doc.nodes[id];
        return n && n.visible && !n.locked;
      });
      set({ selectedNodeIds: ids, selectedNodeId: ids[ids.length - 1] ?? null, activeEndpoint: null });
    },

    toggleFavIcon: (item) => {
      const current = get().favIcons;
      const exists = current.some((x) => x.id === item.id);
      const next = exists ? current.filter((x) => x.id !== item.id) : [item, ...current].slice(0, 60);
      persistCatalogList(FAV_ICONS_KEY, next);
      set({ favIcons: next });
    },

    setActiveEndpoint: (activeEndpoint) => set({ activeEndpoint }),

    nudgeSelection: (dx, dy) => {
      const { activeEndpoint, selectedNodeIds } = get();
      if (activeEndpoint) {
        const next = get().commandManager.execute('Mover ponta da seta', (draft) => {
          const n = draft.nodes[activeEndpoint.connId];
          if (!n || n.type !== 'connector' || n.locked) return;
          const anchor = activeEndpoint.end === 'source' ? n.sourceAnchor : n.targetAnchor;
          anchor.nodeId = null;
          anchor.side = 'custom';
          anchor.x = Math.round((anchor.x + dx) * 10) / 10;
          anchor.y = Math.round((anchor.y + dy) * 10) / 10;
          recomputeConnectorBounds(n);
        });
        commitDoc(next);
        return;
      }
      if (selectedNodeIds.length === 0) return;
      const next = get().commandManager.execute('Mover elemento(s)', (draft) => {
        const moved = new Set<string>();
        for (const id of selectedNodeIds) {
          const n = draft.nodes[id];
          if (!n || n.locked) continue;
          n.x = Math.round((n.x + dx) * 10) / 10;
          n.y = Math.round((n.y + dy) * 10) / 10;
          if (n.type === 'connector') {
            n.sourceAnchor.nodeId = null;
            n.sourceAnchor.x += dx;
            n.sourceAnchor.y += dy;
            n.targetAnchor.nodeId = null;
            n.targetAnchor.x += dx;
            n.targetAnchor.y += dy;
            n.controlPoints = n.controlPoints.map((p) => ({ x: p.x + dx, y: p.y + dy }));
          } else if (n.type === 'pathBrush') {
            n.points = n.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
          }
          moved.add(id);
        }
        syncAnchoredConnectors(draft, moved);
      });
      commitDoc(next);
    },

    copySelected: () => {
      const { doc, selectedNodeIds } = get();
      if (selectedNodeIds.length === 0) return;
      const copied = selectedNodeIds
        .map((id) => doc.nodes[id])
        .filter((n): n is SceneNode => Boolean(n))
        .map((n) => JSON.parse(JSON.stringify(n)) as SceneNode);
      if (copied.length > 0) {
        set({
          clipboardNodes: copied,
          statusMessage: isEnglishLocale()
            ? `Copied ${copied.length} element(s). Press Ctrl+V to paste.`
            : `${copied.length} elemento(s) copiado(s). Pressione Ctrl+V para colar.`
        });
      }
    },

    pasteClipboard: () => {
      const { clipboardNodes } = get();
      if (clipboardNodes.length === 0) return;
      const newIds: string[] = [];
      const next = get().commandManager.execute('Colar elemento(s)', (draft) => {
        const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        const idMap = new Map<string, string>();
        clipboardNodes.forEach((orig, idx) => {
          idMap.set(orig.id, `${orig.type}_${uid}_${idx}`);
        });

        clipboardNodes.forEach((orig) => {
          const copy = JSON.parse(JSON.stringify(orig)) as SceneNode;
          const nid = idMap.get(orig.id)!;
          copy.id = nid;
          copy.x = Math.round((copy.x + 24) * 10) / 10;
          copy.y = Math.round((copy.y + 24) * 10) / 10;
          if (copy.type === 'connector') {
            copy.sourceAnchor.x = Math.round((copy.sourceAnchor.x + 24) * 10) / 10;
            copy.sourceAnchor.y = Math.round((copy.sourceAnchor.y + 24) * 10) / 10;
            copy.targetAnchor.x = Math.round((copy.targetAnchor.x + 24) * 10) / 10;
            copy.targetAnchor.y = Math.round((copy.targetAnchor.y + 24) * 10) / 10;
            copy.sourceAnchor.nodeId = copy.sourceAnchor.nodeId
              ? idMap.get(copy.sourceAnchor.nodeId) ?? null
              : null;
            copy.targetAnchor.nodeId = copy.targetAnchor.nodeId
              ? idMap.get(copy.targetAnchor.nodeId) ?? null
              : null;
            copy.controlPoints = copy.controlPoints.map((p) => ({ x: p.x + 24, y: p.y + 24 }));
            recomputeConnectorBounds(copy);
          } else if (copy.type === 'pathBrush') {
            copy.points = copy.points.map((p) => ({ x: p.x + 24, y: p.y + 24 }));
          }
          draft.nodes[nid] = copy;
          draft.nodeOrder.push(nid);
          newIds.push(nid);
        });
      });
      commitDoc(next, {
        selectedNodeId: newIds[newIds.length - 1] ?? null,
        selectedNodeIds: newIds,
        activeEndpoint: null
      });
    },

    copyStyleSelected: () => {
      const { doc, selectedNodeId, selectedNodeIds } = get();
      const targetId = selectedNodeId ?? selectedNodeIds[0];
      if (!targetId) return;
      const n = doc.nodes[targetId];
      if (!n) return;
      const style: CopiedStyle = { sourceType: n.type, opacity: n.opacity };
      if (n.type === 'shape') {
        style.fill = n.fill;
        style.stroke = n.stroke;
        style.strokeWidth = n.strokeWidth;
        style.strokeStyle = n.strokeStyle;
        style.cornerRadius = n.cornerRadius;
      } else if (n.type === 'text') {
        style.fill = n.fill;
        style.fontFamily = n.fontFamily;
        style.fontSizePt = n.fontSizePt;
        style.fontWeight = n.fontWeight;
        style.fontStyle = n.fontStyle;
        style.textAlign = n.textAlign;
        style.lineHeight = n.lineHeight;
      } else if (n.type === 'connector') {
        style.stroke = n.stroke;
        style.strokeWidth = n.strokeWidth;
        style.strokeStyle = n.strokeStyle;
        style.curveStyle = n.curveStyle;
        style.startMarker = n.startMarker;
        style.endMarker = n.endMarker;
      } else if (n.type === 'pathBrush') {
        style.fill = n.fill;
        style.stroke = n.stroke;
      } else if (n.type === 'scaleBar') {
        style.color = n.color;
        style.thickness = n.thickness;
      } else if (n.type === 'icon') {
        style.colorOverrides = { ...n.colorOverrides };
      }
      set({
        copiedStyle: style,
        statusMessage: isEnglishLocale()
          ? 'Style copied. Select target element(s) and click Paste Style (Ctrl+Alt+V).'
          : 'Estilo copiado. Selecione outro(s) elemento(s) e clique em Colar estilo (Ctrl+Alt+V).'
      });
    },

    pasteStyleSelected: () => {
      const { copiedStyle, selectedNodeIds } = get();
      if (!copiedStyle || selectedNodeIds.length === 0) return;
      let applied = 0;
      const next = get().commandManager.execute('Colar estilo', (draft) => {
        for (const id of selectedNodeIds) {
          const n = draft.nodes[id];
          if (!n || n.locked) continue;
          n.opacity = copiedStyle.opacity;
          if (n.type === 'shape') {
            if (copiedStyle.fill) n.fill = copiedStyle.fill;
            if (copiedStyle.stroke) n.stroke = copiedStyle.stroke;
            if (copiedStyle.strokeWidth !== undefined) n.strokeWidth = copiedStyle.strokeWidth;
            if (copiedStyle.strokeStyle) n.strokeStyle = copiedStyle.strokeStyle;
            if (copiedStyle.cornerRadius !== undefined) n.cornerRadius = copiedStyle.cornerRadius;
          } else if (n.type === 'text') {
            if (copiedStyle.fill) n.fill = copiedStyle.fill;
            else if (copiedStyle.stroke) n.fill = copiedStyle.stroke;
            if (copiedStyle.fontFamily) n.fontFamily = copiedStyle.fontFamily;
            if (copiedStyle.fontSizePt !== undefined) n.fontSizePt = copiedStyle.fontSizePt;
            if (copiedStyle.fontWeight) n.fontWeight = copiedStyle.fontWeight;
            if (copiedStyle.fontStyle) n.fontStyle = copiedStyle.fontStyle;
            if (copiedStyle.textAlign) n.textAlign = copiedStyle.textAlign;
            if (copiedStyle.lineHeight !== undefined) n.lineHeight = copiedStyle.lineHeight;
          } else if (n.type === 'connector') {
            if (copiedStyle.stroke) n.stroke = copiedStyle.stroke;
            else if (copiedStyle.fill) n.stroke = copiedStyle.fill;
            if (copiedStyle.strokeWidth !== undefined) n.strokeWidth = copiedStyle.strokeWidth;
            if (copiedStyle.strokeStyle) n.strokeStyle = copiedStyle.strokeStyle;
            if (copiedStyle.curveStyle) n.curveStyle = copiedStyle.curveStyle;
            if (copiedStyle.startMarker) n.startMarker = copiedStyle.startMarker;
            if (copiedStyle.endMarker) n.endMarker = copiedStyle.endMarker;
          } else if (n.type === 'pathBrush') {
            if (copiedStyle.fill) n.fill = copiedStyle.fill;
            if (copiedStyle.stroke) n.stroke = copiedStyle.stroke;
          } else if (n.type === 'scaleBar') {
            if (copiedStyle.color) n.color = copiedStyle.color;
            else if (copiedStyle.stroke) n.color = copiedStyle.stroke;
            if (copiedStyle.thickness !== undefined) n.thickness = copiedStyle.thickness;
          } else if (n.type === 'icon' && copiedStyle.colorOverrides && copiedStyle.sourceType === 'icon') {
            n.colorOverrides = { ...copiedStyle.colorOverrides };
          }
          applied += 1;
        }
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? `Style applied to ${applied} element(s).`
          : `Estilo aplicado a ${applied} elemento(s).`
      });
    },

    harmonizeFigurePalette: (paletteId) => {
      let touched = 0;
      const next = get().commandManager.execute(`Harmonizar paleta (${paletteId})`, (draft) => {
        touched = harmonizeSceneGraphPalette(draft, paletteId);
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? `Figure palette harmonized (${paletteId}): ${touched} element(s) updated. Undo with Ctrl+Z.`
          : `Paleta da figura harmonizada (${paletteId}): ${touched} elemento(s) atualizado(s). Desfaça com Ctrl+Z.`
      });
    },

    applyJournalThemeAction: (themeId) => {
      let summary = { themeName: themeId as string, widthMm: 0, heightMm: 0, minFontPt: 7, colorsUpdated: 0, textsUpdated: 0, connectorsUpdated: 0 };
      const next = get().commandManager.execute(`Aplicar tema ${themeId}`, (draft) => {
        const res = applyJournalTheme(draft, themeId);
        summary = {
          themeName: res.theme.name,
          widthMm: res.theme.widthMm,
          heightMm: res.theme.heightMm,
          minFontPt: res.theme.minFontPt,
          colorsUpdated: res.colorsUpdated,
          textsUpdated: res.textsUpdated,
          connectorsUpdated: res.connectorsUpdated,
        };
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? `Journal Theme “${summary.themeName}” applied (${summary.widthMm}×${summary.heightMm} mm · ≥${summary.minFontPt} pt · ${summary.colorsUpdated} color, ${summary.textsUpdated} text, ${summary.connectorsUpdated} arrow). Undo with Ctrl+Z.`
          : `Tema “${summary.themeName}” aplicado (${summary.widthMm}×${summary.heightMm} mm · ≥${summary.minFontPt} pt · ${summary.colorsUpdated} cor, ${summary.textsUpdated} texto, ${summary.connectorsUpdated} seta). Desfaça com Ctrl+Z.`
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('scirender:fit'));
      }
    },

    applyFontToAllTexts: (family, weight, style) => {
      let count = 0;
      const next = get().commandManager.execute('Aplicar tipografia a todos os textos', (draft) => {
        for (const id of draft.nodeOrder) {
          const n = draft.nodes[id];
          if (!n || n.type !== 'text' || n.locked) continue;
          n.fontFamily = family;
          if (weight) n.fontWeight = weight;
          if (style) n.fontStyle = style;
          count++;
        }
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? `Typography applied to ${count} text node(s). Undo with Ctrl+Z.`
          : `Tipografia aplicada a ${count} texto(s). Desfaça com Ctrl+Z.`
      });
    },

    applyFontPairing: (titleFamily, bodyFamily) => {
      let count = 0;
      const next = get().commandManager.execute('Aplicar par tipográfico', (draft) => {
        for (const id of draft.nodeOrder) {
          const n = draft.nodes[id];
          if (!n || n.type !== 'text' || n.locked) continue;
          const isHeading = n.fontWeight === 'bold' || Number(n.fontWeight) >= 600 || n.fontSizePt >= 10;
          n.fontFamily = isHeading ? titleFamily : bodyFamily;
          count++;
        }
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? `Font pairing applied to ${count} text node(s). Undo with Ctrl+Z.`
          : `Par tipográfico aplicado a ${count} texto(s). Desfaça com Ctrl+Z.`
      });
    },

    applySceneSnapshot: (nextDoc, label, statusMsg) => {
      const next = get().commandManager.execute(label, (draft) => {
        draft.document = structuredClone(nextDoc.document);
        draft.nodes = structuredClone(nextDoc.nodes);
        draft.nodeOrder = [...nextDoc.nodeOrder];
        draft.panels = structuredClone(nextDoc.panels);
        draft.annotations = structuredClone(nextDoc.annotations ?? []);
        syncAnchoredConnectors(draft);
      });
      commitDoc(next, statusMsg ? { statusMessage: statusMsg } : undefined);
    },

    insertDraftFromText: async (plan, iconMap, opts) => {
      if (plan.entities.length === 0) return;
      const layout = opts?.layout ?? (plan.entities.length <= 4 ? 'horizontal' : 'snake');
      const includeArrows = opts?.includeArrows !== false;
      const useIcons = opts?.useIcons !== false;
      const labelPreference: DraftLabelPreference = opts?.labelPreference ?? 'above';
      const customSvgByEntId = opts?.customSvgByEntId;
      const curState = get().commandManager.getState();
      const hasExisting = curState.nodeOrder.some((id) => curState.nodes[id]?.visible);
      const placement: 'below' | 'side' | 'replace' =
        opts?.placement ?? (hasExisting ? 'below' : 'replace');

      const baseBoardW = toCssPx(curState.document.width, curState.document.unit);
      const baseBoardH = toCssPx(curState.document.height, curState.document.unit);
      const n = plan.entities.length;
      const cols =
        layout === 'vertical'
          ? 1
          : layout === 'horizontal'
          ? n
          : Math.min(n, Math.max(2, Math.ceil(n / 2)));
      const rows = Math.ceil(n / cols);

      // Precompute grid cell coordinates & arrow anchor sides so labels NEVER collide with arrows
      const gridInfo = new Map<string, { row: number; col: number }>();
      for (let i = 0; i < n; i++) {
        const ent = plan.entities[i]!;
        const r = Math.floor(i / cols);
        const c = i % cols;
        const colEff = layout === 'snake' && r % 2 === 1 ? cols - 1 - c : c;
        gridInfo.set(ent.id, { row: r, col: colEff });
      }

      const occupiedSidesByEnt = new Map<string, Set<'top' | 'bottom' | 'left' | 'right'>>();
      let hasVerticalArrows = false;
      let hasTopArc = false;
      if (includeArrows) {
        for (const rel of plan.relations) {
          const fg = gridInfo.get(rel.fromId);
          const tg = gridInfo.get(rel.toId);
          if (!fg || !tg) continue;
          const sameRow = fg.row === tg.row;
          const nonAdj = sameRow && Math.abs(fg.col - tg.col) > 1;
          const goingRight = tg.col >= fg.col;
          const srcSide: ConnectorAnchor['side'] = nonAdj
            ? 'top'
            : sameRow
            ? goingRight ? 'right' : 'left'
            : tg.row > fg.row ? 'bottom' : 'top';
          const tgtSide: ConnectorAnchor['side'] = nonAdj
            ? 'top'
            : sameRow
            ? goingRight ? 'left' : 'right'
            : tg.row > fg.row ? 'top' : 'bottom';
          if (!sameRow) hasVerticalArrows = true;
          if (nonAdj) hasTopArc = true;
          if (!occupiedSidesByEnt.has(rel.fromId)) occupiedSidesByEnt.set(rel.fromId, new Set());
          if (!occupiedSidesByEnt.has(rel.toId)) occupiedSidesByEnt.set(rel.toId, new Set());
          occupiedSidesByEnt.get(rel.fromId)!.add(srcSide);
          occupiedSidesByEnt.get(rel.toId)!.add(tgtSide);
        }
      }

      const cellW = layout === 'vertical' ? (labelPreference === 'side' ? 220 : 176) : 148;
      const cellH = hasVerticalArrows ? 148 : 126;
      const topHeadroom = hasTopArc ? 44 : 26;
      const sidePadX = labelPreference === 'side' && hasVerticalArrows ? 64 : 32;
      const draftW = cols * cellW;
      const draftH = rows * cellH;

      let startX = sidePadX;
      let startY = 30 + topHeadroom;
      if (placement === 'replace' || !hasExisting) {
        startX = Math.max(sidePadX, Math.round((Math.max(baseBoardW, draftW + sidePadX * 2) - draftW) / 2));
        startY = Math.max(30 + topHeadroom, Math.round((Math.max(baseBoardH, draftH + 60 + topHeadroom) - draftH) / 2));
      } else if (placement === 'below') {
        let maxY = 0;
        for (const id of curState.nodeOrder) {
          const nd = curState.nodes[id];
          if (!nd || !nd.visible || nd.type === 'connector') continue;
          maxY = Math.max(maxY, nd.y + nd.height);
        }
        startX = Math.max(sidePadX, Math.round((Math.max(baseBoardW, draftW + sidePadX * 2) - draftW) / 2));
        startY = Math.round(maxY + 42 + topHeadroom);
      } else {
        // side
        let maxX = 0;
        for (const id of curState.nodeOrder) {
          const nd = curState.nodes[id];
          if (!nd || !nd.visible || nd.type === 'connector') continue;
          maxX = Math.max(maxX, nd.x + nd.width);
        }
        startX = Math.round(maxX + 48 + sidePadX);
        startY = 34 + topHeadroom;
      }

      const requiredW = Math.max(baseBoardW, startX + draftW + sidePadX);
      const requiredH = Math.max(baseBoardH, startY + draftH + 40);

      const entityPositions = new Map<
        string,
        { x: number; y: number; w: number; h: number; row: number; col: number }
      >();
      const entityItems = new Map<
        string,
        { item: CatalogItem | null; customUpload: ProcessedUserUpload | null; svgText: string | null }
      >();
      const newSvgAssets: Record<string, string> = {};
      const newExtractedColors: Record<string, string[]> = {};

      // Pre-fetch icon SVG strings in parallel (respecting CORS proxy & sanitizer)
      await Promise.all(
        plan.entities.map(async (ent) => {
          const customUpload = useIcons ? customSvgByEntId?.get(ent.id) ?? null : null;
          if (customUpload) {
            const safeSvg = sanitizeSvgClient(customUpload.svg);
            newSvgAssets[customUpload.assetId] = safeSvg;
            newExtractedColors[customUpload.assetId] = customUpload.extractedColors;
            entityItems.set(ent.id, { item: null, customUpload: { ...customUpload, svg: safeSvg }, svgText: safeSvg });
            return;
          }
          const item = useIcons ? iconMap.get(ent.id) ?? null : null;
          let svgText: string | null = null;
          if (item?.svgUrl) {
            try {
              const cached = await getCachedSvgLocal(item.id);
              if (cached) {
                svgText = cached;
              } else {
                const res = await fetch(apiUrl(item.svgUrl));
                if (res.ok) {
                  const raw = await res.text();
                  svgText = sanitizeSvgClient(raw);
                  void cacheSvgLocal(item.id, svgText);
                }
              }
            } catch {
              svgText = null;
            }
          }
          if (item && svgText) {
            newSvgAssets[item.id] = svgText;
            newExtractedColors[item.id] = extractColorsFromSvg(svgText);
          }
          entityItems.set(ent.id, { item, customUpload: null, svgText });
        })
      );

      const createdIds: string[] = [];
      const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

      const next = get().commandManager.execute('Gerar rascunho a partir de texto', (draft) => {
        if (placement === 'replace') {
          draft.nodes = {};
          draft.nodeOrder = [];
          draft.panels = [];
        }

        if (requiredW > baseBoardW + 1) {
          draft.document.width = Math.round(fromCssPx(requiredW, draft.document.unit) * 10) / 10;
        }
        if (requiredH > baseBoardH + 1) {
          draft.document.height = Math.round(fromCssPx(requiredH, draft.document.unit) * 10) / 10;
        }

        const nodeIdByEnt = new Map<string, string>();
        for (let i = 0; i < n; i++) {
          const ent = plan.entities[i]!;
          const r = Math.floor(i / cols);
          const c = i % cols;
          // Snake ordering on odd rows for natural left-right-down-left reading flow
          const colEff = layout === 'snake' && r % 2 === 1 ? cols - 1 - c : c;
          const cx = startX + colEff * cellW + cellW / 2;
          const cy = startY + r * cellH + 40;

          const resolved = entityItems.get(ent.id);
          const nodeId = `draft_${uid}_${i}`;
          nodeIdByEnt.set(ent.id, nodeId);

          let nodeW: number;
          let nodeH: number;
          let nodeX: number;
          let nodeY: number;

          if (resolved?.customUpload && resolved.svgText) {
            const up = resolved.customUpload;
            const vb = up.viewBox ?? { x: 0, y: 0, width: 120, height: 120 };
            const aspect = vb.height > 0 ? vb.width / vb.height : 1;
            const maxDim = 64;
            nodeW = aspect >= 1 ? maxDim : Math.max(30, Math.round(maxDim * aspect));
            nodeH = aspect >= 1 ? Math.max(30, Math.round(maxDim / aspect)) : maxDim;
            nodeX = Math.round(cx - nodeW / 2);
            nodeY = Math.round(cy - nodeH / 2);

            draft.assetsManifest[up.assetId] = {
              assetId: up.assetId,
              hash: up.hash,
              title: up.title,
              source: 'user-upload',
              author: 'Usuário (local)',
              license: 'Upload Local',
              sourceUrl: 'https://local.invalid/upload'
            };
            const icNode: IconNode = {
              id: nodeId,
              type: 'icon',
              name: ent.label,
              assetId: up.assetId,
              parentId: null,
              x: nodeX,
              y: nodeY,
              width: nodeW,
              height: nodeH,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
              flipX: false,
              flipY: false,
              opacity: 1,
              visible: true,
              locked: false,
              sourceViewBox: vb,
              colorOverrides: {},
              preserveAspectRatio: 'xMidYMid meet'
            };
            draft.nodes[nodeId] = icNode;
          } else if (resolved?.item && resolved.svgText) {
            const vb = resolved.item.viewBox ?? { x: 0, y: 0, width: 100, height: 100 };
            const aspect = vb.height > 0 ? vb.width / vb.height : 1;
            const maxDim = 62;
            nodeW = aspect >= 1 ? maxDim : Math.max(30, Math.round(maxDim * aspect));
            nodeH = aspect >= 1 ? Math.max(30, Math.round(maxDim / aspect)) : maxDim;
            nodeX = Math.round(cx - nodeW / 2);
            nodeY = Math.round(cy - nodeH / 2);

            draft.assetsManifest[resolved.item.id] = {
              assetId: resolved.item.id,
              hash: resolved.item.hash,
              title: resolved.item.titleEn,
              source: resolved.item.source,
              author: resolved.item.author,
              license: resolved.item.license,
              sourceUrl: resolved.item.sourceUrl,
              shareAlike: resolved.item.shareAlike,
              citationDoi: resolved.item.citationDoi
            };
            const icNode: IconNode = {
              id: nodeId,
              type: 'icon',
              name: ent.label,
              assetId: resolved.item.id,
              parentId: null,
              x: nodeX,
              y: nodeY,
              width: nodeW,
              height: nodeH,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
              flipX: false,
              flipY: false,
              opacity: 1,
              visible: true,
              locked: false,
              sourceViewBox: vb,
              colorOverrides: {},
              preserveAspectRatio: 'xMidYMid meet'
            };
            draft.nodes[nodeId] = icNode;
          } else {
            nodeW = 88;
            nodeH = 44;
            nodeX = Math.round(cx - nodeW / 2);
            nodeY = Math.round(cy - nodeH / 2);

            const fill =
              ent.categoryHint === 'instrument' ? '#e0f2fe'
                : ent.categoryHint === 'molecule' ? '#fef3c7'
                : ent.categoryHint === 'cell' ? '#ccfbf1'
                : '#f1f5f9';
            const stroke =
              ent.categoryHint === 'instrument' ? '#0284c7'
                : ent.categoryHint === 'molecule' ? '#d97706'
                : ent.categoryHint === 'cell' ? '#0f766e'
                : '#475569';
            const shNode: ShapeNode = {
              id: nodeId,
              type: 'shape',
              shapeKind: 'roundedRect',
              name: ent.label,
              parentId: null,
              x: nodeX,
              y: nodeY,
              width: nodeW,
              height: nodeH,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
              flipX: false,
              flipY: false,
              opacity: 1,
              visible: true,
              locked: false,
              fill,
              stroke,
              strokeWidth: 1.5,
              strokeStyle: 'solid',
              cornerRadius: 10
            };
            draft.nodes[nodeId] = shNode;
          }

          // Store EXACT real bounds used for label alignment & arrow anchoring
          entityPositions.set(ent.id, { x: nodeX, y: nodeY, w: nodeW, h: nodeH, row: r, col: colEff });
          draft.nodeOrder.push(nodeId);
          createdIds.push(nodeId);

          const lblId = `draft_lbl_${uid}_${i}`;
          const occupied = occupiedSidesByEnt.get(ent.id) ?? new Set();
          const preferredSideHint: 'left' | 'right' =
            cols > 1 && colEff === 0 ? 'left' : 'right';
          const lblPlace = computeDraftLabelPlacement(
            { x: nodeX, y: nodeY, w: nodeW, h: nodeH },
            occupied,
            labelPreference,
            {
              labelWidth: Math.max(98, nodeW + 14),
              labelHeight: 24,
              gap: 8,
              sideGap: 10,
              preferredSideHint
            }
          );
          const lblNode: TextNode = {
            id: lblId,
            type: 'text',
            name: ent.label,
            parentId: null,
            x: lblPlace.x,
            y: lblPlace.y,
            width: lblPlace.width,
            height: lblPlace.height,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            flipX: false,
            flipY: false,
            opacity: 1,
            visible: true,
            locked: false,
            text: ent.label,
            fontFamily: 'Inter, Arial, sans-serif',
            fontSizePt: 7.5,
            fontWeight: 'bold',
            fontStyle: 'normal',
            fill: '#0f172a',
            textAlign: lblPlace.textAlign,
            lineHeight: 1.15
          };
          draft.nodes[lblId] = lblNode;
          draft.nodeOrder.push(lblId);
          createdIds.push(lblId);
        }

        // Anchored magnetic arrows connecting entities (curved arcs for non-adjacent same-row hops!)
        if (includeArrows) for (let k = 0; k < plan.relations.length; k++) {
          const rel = plan.relations[k]!;
          const fromNodeId = nodeIdByEnt.get(rel.fromId);
          const toNodeId = nodeIdByEnt.get(rel.toId);
          const fp = entityPositions.get(rel.fromId);
          const tp = entityPositions.get(rel.toId);
          if (!fromNodeId || !toNodeId || !fp || !tp) continue;

          const sameRow = fp.row === tp.row;
          const nonAdjacentSameRow = sameRow && Math.abs(fp.col - tp.col) > 1;
          const goingRight = tp.col >= fp.col;
          const srcSide: ConnectorAnchor['side'] = nonAdjacentSameRow
            ? 'top'
            : sameRow
            ? goingRight ? 'right' : 'left'
            : tp.row > fp.row ? 'bottom' : 'top';
          const tgtSide: ConnectorAnchor['side'] = nonAdjacentSameRow
            ? 'top'
            : sameRow
            ? goingRight ? 'left' : 'right'
            : tp.row > fp.row ? 'top' : 'bottom';

          const stroke =
            rel.kind === 'inhibit' ? '#dc2626'
              : rel.kind === 'activate' ? '#0f766e'
              : rel.kind === 'convert' ? '#1d4ed8'
              : '#475569';

          const midX = (fp.x + fp.w / 2 + tp.x + tp.w / 2) / 2;
          const topY = Math.min(fp.y, tp.y) - 34;
          const controlPoints = nonAdjacentSameRow ? [{ x: Math.round(midX), y: Math.max(8, Math.round(topY)) }] : [];

          const connId = `draft_conn_${uid}_${k}`;
          const conn: ConnectorNode = {
            id: connId,
            type: 'connector',
            name: rel.verb,
            parentId: null,
            x: 0,
            y: 0,
            width: 10,
            height: 10,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            flipX: false,
            flipY: false,
            opacity: 1,
            visible: true,
            locked: false,
            curveStyle: nonAdjacentSameRow ? 'bezier' : 'straight',
            stroke,
            strokeWidth: 1.6,
            strokeStyle: 'solid',
            startMarker: 'none',
            endMarker: rel.kind === 'inhibit' ? 'inhibitT' : 'arrow',
            sourceAnchor: {
              nodeId: fromNodeId,
              side: srcSide,
              relX: srcSide === 'right' ? 1 : srcSide === 'left' ? 0 : 0.5,
              relY: srcSide === 'bottom' ? 1 : srcSide === 'top' ? 0 : 0.5,
              x: fp.x + fp.w / 2,
              y: fp.y + fp.h / 2
            },
            targetAnchor: {
              nodeId: toNodeId,
              side: tgtSide,
              relX: tgtSide === 'left' ? 0 : tgtSide === 'right' ? 1 : 0.5,
              relY: tgtSide === 'top' ? 0 : tgtSide === 'bottom' ? 1 : 0.5,
              x: tp.x + tp.w / 2,
              y: tp.y + tp.h / 2
            },
            controlPoints
          };
          draft.nodes[connId] = conn;
          draft.nodeOrder.push(connId);
          createdIds.push(connId);
        }

        syncAnchoredConnectors(draft);
      });

      const mergedSvgAssets = { ...get().svgAssets, ...newSvgAssets };
      const mergedColors = { ...get().extractedColorsByAsset, ...newExtractedColors };

      commitDoc(next, {
        svgAssets: mergedSvgAssets,
        extractedColorsByAsset: mergedColors,
        selectedNodeId: null,
        selectedNodeIds: [],
        tool: 'select'
      });

      get().bumpBitmapVersion();
      if (typeof window !== 'undefined') {
        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('scirender:fit')));
      }
    },

    scheduleAutoSave: () => {
      if (autosaveTimer) clearTimeout(autosaveTimer);
      set({ saveState: 'saving' });
      autosaveTimer = setTimeout(() => {
        autosaveTimer = null;
        void get().flushAutoSave();
      }, 650);
    },

    flushAutoSave: async () => {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      set({ saveState: 'saving' });
      const { doc, svgAssets, originalRasterDataByAsset, activeProjectId } = get();
      try {
        const [savedAt] = await Promise.all([
          saveWorkspaceLocal(doc, svgAssets, originalRasterDataByAsset),
          activeProjectId
            ? saveProjectLocal(activeProjectId, doc, svgAssets).then((rec) => {
                set((s) => ({
                  savedProjects: [rec, ...s.savedProjects.filter((p) => p.id !== rec.id)]
                }));
              })
            : Promise.resolve()
        ]);
        set({ saveState: 'saved', lastSavedAt: savedAt });
      } catch {
        set({ saveState: 'error' });
      }
    },

    hydrateWorkspace: async () => {
      try {
        const savedProjects = await listProjectsLocal().catch(() => [] as SavedProjectRecord[]);
        if (savedProjects.length > 0) set({ savedProjects });
        const savedTemplates = await listUserTemplatesLocal().catch(() => [] as SavedUserTemplateRecord[]);
        if (savedTemplates.length > 0) set({ userTemplates: savedTemplates });
        const savedUploads = await listUserUploadsLocal().catch(() => [] as SavedUserUploadRecord[]);
        if (savedUploads.length > 0) {
          const uploadOrig: Record<string, string> = {};
          const uploadSvgs: Record<string, string> = {};
          for (const rec of savedUploads) {
            uploadSvgs[rec.assetId] = rec.svg;
            if (rec.originalDataUrl) uploadOrig[rec.assetId] = rec.originalDataUrl;
          }
          set((s) => ({
            userUploads: savedUploads,
            svgAssets: { ...uploadSvgs, ...s.svgAssets },
            originalRasterDataByAsset: { ...uploadOrig, ...s.originalRasterDataByAsset }
          }));
        }
        const saved = await loadWorkspaceLocal();
        if (saved && (saved.doc.nodeOrder.length > 0 || saved.doc.panels.length > 0)) {
          // Do not clobber user edits made before async IndexedDB hydration resolved
          if (get().doc.nodeOrder.length > 0 || get().history.undoCount > 0) {
            set((s) => ({
              svgAssets: { ...saved.userSvgAssets, ...s.svgAssets },
              originalRasterDataByAsset: {
                ...(saved.originalRasterDataByAsset ?? {}),
                ...s.originalRasterDataByAsset
              }
            }));
            return;
          }
          get().commandManager.reset(saved.doc);
          const isEn = getCurrentLocale() === 'en';
          set((s) => ({
            doc: get().commandManager.getState(),
            history: get().commandManager.getHistoryInfo(),
            svgAssets: { ...saved.userSvgAssets, ...s.svgAssets },
            originalRasterDataByAsset: {
              ...(saved.originalRasterDataByAsset ?? {}),
              ...s.originalRasterDataByAsset
            },
            saveState: 'saved',
            lastSavedAt: saved.savedAt,
            mode: 'workspace',
            statusMessage: isEn
              ? `Work restored from IndexedDB (${saved.doc.nodeOrder.length} element(s)).`
              : `Trabalho restaurado do IndexedDB (${saved.doc.nodeOrder.length} elemento(s)).`
          }));
          // Refetch any missing catalog SVGs referenced by restored doc
          for (const id of saved.doc.nodeOrder) {
            const node = saved.doc.nodes[id];
            if (node && node.type === 'icon' && !saved.userSvgAssets[node.assetId]) {
              const cached = await getCachedSvgLocal(node.assetId);
              if (cached) {
                set((s) => ({ svgAssets: { ...s.svgAssets, [node.assetId]: cached } }));
              } else if (!node.assetId.startsWith('upload_')) {
                try {
                  const res = await fetch(apiUrl(`/api/catalog/assets/${encodeURIComponent(node.assetId)}/svg`));
                  if (res.ok) {
                    const txt = sanitizeSvgClient(await res.text());
                    set((s) => ({ svgAssets: { ...s.svgAssets, [node.assetId]: txt } }));
                    void cacheSvgLocal(node.assetId, txt);
                  }
                } catch {
                  // Offline fallback — placeholder stays visible until API returns
                }
              }
            }
          }
          return;
        }
      } catch {
        // IndexedDB unavailable (private mode edge case)
      }
      set({ mode: 'workspace', statusMessage: 'Figura inicial de 3 painéis (A, B, C) pronta para editar.' });
    },

    resetNewDocument: async () => {
      const fresh = buildStarterDocument();
      get().commandManager.reset(fresh);
      set({
        doc: get().commandManager.getState(),
        history: get().commandManager.getHistoryInfo(),
        activeProjectId: null,
        selectedNodeId: null,
        selectedNodeIds: [],
        mode: 'workspace',
        camera: { x: 64, y: 44, zoom: 1 },
        statusMessage: isEnglishLocale()
          ? 'New 3-panel figure (A, B, C) created.'
          : 'Nova figura de 3 painéis (A, B, C) criada.'
      });
      try {
        await clearWorkspaceLocal();
      } catch {
        // Ignore clear errors
      }
      get().scheduleAutoSave();
    },

    loadScifigDocument: (nextDoc, incomingAssets) => {
      // Sanitize any incoming embedded SVG assets before storing (defense in depth)
      const cleanIncoming: Record<string, string> = {};
      if (incomingAssets) {
        for (const [assetId, raw] of Object.entries(incomingAssets)) {
          if (typeof raw !== 'string' || !raw.toLowerCase().includes('<svg')) continue;
          try {
            const clean = sanitizeSvgClient(raw);
            if (clean && clean.toLowerCase().includes('<svg')) {
              cleanIncoming[assetId] = clean;
            }
          } catch {
            // Skip invalid SVG asset without breaking scene hydration
          }
        }
      }

      get().commandManager.reset(nextDoc);
      set((s) => ({
        doc: get().commandManager.getState(),
        history: get().commandManager.getHistoryInfo(),
        svgAssets: Object.keys(cleanIncoming).length > 0 ? { ...s.svgAssets, ...cleanIncoming } : s.svgAssets,
        bitmapVersion: s.bitmapVersion + 1,
        selectedNodeId: null,
        selectedNodeIds: [],
        activeEndpoint: null,
        editingAnchorsNodeId: null,
        bgEditor: null,
        tool: 'select',
        mode: 'workspace',
        camera: { x: 64, y: 44, zoom: 1 },
        statusMessage: `Arquivo "${nextDoc.document.title}.scifig" aberto com sucesso.`
      }));
      if (typeof window !== 'undefined') {
        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('scirender:fit')));
      }
      get().scheduleAutoSave();

      // Hydrate any missing catalog assets (IndexedDB -> static catalog shards -> local dev API fallback)
      const missingIds: string[] = [];
      const seenMissing = new Set<string>();
      for (const id of nextDoc.nodeOrder) {
        const node = nextDoc.nodes[id];
        if (!node || node.type !== 'icon') continue;
        if (get().svgAssets[node.assetId] || seenMissing.has(node.assetId)) continue;
        seenMissing.add(node.assetId);
        missingIds.push(node.assetId);
      }

      if (missingIds.length > 0) {
        void (async () => {
          const stillMissing: string[] = [];
          for (const assetId of missingIds) {
            try {
              const cached = await getCachedSvgLocal(assetId);
              if (cached) {
                const clean = sanitizeSvgClient(cached);
                set((s) => ({
                  svgAssets: { ...s.svgAssets, [assetId]: clean },
                  bitmapVersion: s.bitmapVersion + 1
                }));
                continue;
              }
            } catch {
              // IndexedDB unavailable (private mode) — continue to static catalog
            }
            if (!assetId.startsWith('upload_')) {
              stillMissing.push(assetId);
            }
          }

          if (stillMissing.length === 0) return;

          // Resolve via static catalog shards first (works on Cloudflare Pages static hosting!)
          let resolvedMap = new Map<string, CatalogItem>();
          try {
            resolvedMap = await getStaticCatalogItemsByIds(stillMissing);
          } catch {
            // Static catalog unavailable — fall through to dev API
          }

          for (const assetId of stillMissing) {
            const catItem = resolvedMap.get(assetId);
            if (catItem) {
              try {
                await get().fetchNormalizedSvg(catItem);
                set((s) => ({ bitmapVersion: s.bitmapVersion + 1 }));
                continue;
              } catch {
                // Fall through to dev API
              }
            }
            // Fallback for local Express dev server
            try {
              const res = await fetch(apiUrl(`/api/catalog/assets/${encodeURIComponent(assetId)}/svg`));
              if (res.ok) {
                const clean = sanitizeSvgClient(await res.text());
                set((s) => ({
                  svgAssets: { ...s.svgAssets, [assetId]: clean },
                  bitmapVersion: s.bitmapVersion + 1
                }));
                void cacheSvgLocal(assetId, clean);
              }
            } catch {
              // Offline or unavailable
            }
          }
        })();
      }
    },

    updateDocumentMeta: (partial) => {
      const next = get().commandManager.execute('Atualizar prancheta', (draft) => {
        if (partial.title !== undefined) draft.document.title = partial.title.trim() || 'Sem título';
        if (partial.unit !== undefined) draft.document.unit = partial.unit;
        if (partial.width !== undefined && partial.width > 0) draft.document.width = partial.width;
        if (partial.height !== undefined && partial.height > 0) draft.document.height = partial.height;
        if (partial.dpi !== undefined && partial.dpi > 0) draft.document.dpi = partial.dpi;
        if (partial.backgroundColor !== undefined) draft.document.backgroundColor = partial.backgroundColor;
        if (partial.gridEnabled !== undefined) draft.document.grid.enabled = partial.gridEnabled;
      });
      commitDoc(next);
    },

    fetchSources: async () => {
      try {
        const res = await fetch(apiUrl('/api/catalog/sources'));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { sources: SourceStatus[] };
        set({ sources: data.sources });
      } catch {
        try {
          const staticSources = await loadStaticSources();
          set({ sources: staticSources });
        } catch {
          set({ statusMessage: 'API do catálogo offline — itens já salvos no IndexedDB seguem disponíveis.' });
        }
      }
    },

    searchCatalog: async ({ q = '', source = 'all', excludeSources = [], category = 'all', license = 'all', excludeShareAlike = false, limit = 60, offset = 0, append = false }) => {
      if (append) {
        if (get().loadingMoreCatalog || get().loadingCatalog) return;
        set({ loadingMoreCatalog: true });
      } else {
        set({ loadingCatalog: true });
      }
      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set('q', q.trim());
        if (source && source !== 'all') params.set('source', source);
        if (excludeSources.length > 0) params.set('excludeSources', excludeSources.join(','));
        if (category && category !== 'all') params.set('category', category);
        if (license && license !== 'all') params.set('license', license);
        if (excludeShareAlike) params.set('excludeShareAlike', 'true');
        params.set('limit', String(limit));
        if (offset > 0) params.set('offset', String(offset));

        let data: { total: number; items: CatalogItem[] };
        try {
          const res = await fetch(apiUrl(`/api/catalog/search?${params.toString()}`));
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          data = (await res.json()) as { total: number; items: CatalogItem[] };
        } catch {
          data = await searchStaticCatalog({
            q,
            source,
            excludeSources,
            category,
            license,
            excludeShareAlike,
            limit,
            offset
          });
        }
        if (append) {
          set((s) => {
            const seen = new Set(s.catalogItems.map((i) => i.id));
            const merged = [...s.catalogItems];
            for (const item of data.items) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            }
            return { catalogItems: merged, catalogTotal: data.total, loadingMoreCatalog: false };
          });
        } else {
          set({ catalogItems: data.items, catalogTotal: data.total, loadingCatalog: false, loadingMoreCatalog: false });
        }
      } catch (err) {
        set({ loadingCatalog: false, loadingMoreCatalog: false, statusMessage: `Erro na busca online: ${String(err)}` });
      }
    },

    fetchNormalizedSvg: async (asset) => {
      const existing = get().svgAssets[asset.id];
      if (existing) return existing;

      // Try IndexedDB cache first
      try {
        const idbCached = await getCachedSvgLocal(asset.id);
        if (idbCached) {
          set((s) => ({
            svgAssets: { ...s.svgAssets, [asset.id]: idbCached },
            extractedColorsByAsset: { ...s.extractedColorsByAsset, [asset.id]: asset.extractedColors }
          }));
          return idbCached;
        }
      } catch {
        // Continue to network fetch
      }

      const resolvedUrl = apiUrl(asset.svgUrl);
      const isSafeAssetUrl = (() => {
        if (!resolvedUrl) return false;
        if (resolvedUrl.startsWith('/') && !resolvedUrl.startsWith('//')) return true;
        try {
          const u = new URL(resolvedUrl, window.location.origin);
          if (u.origin === window.location.origin) return true;
          if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return true;
          return u.protocol === 'https:';
        } catch {
          return false;
        }
      })();
      if (!isSafeAssetUrl) {
        throw new Error('URL de ativo inválida ou insegura.');
      }
      const res = await fetch(resolvedUrl);
      if (!res.ok) throw new Error(`Falha ao buscar ativo (HTTP ${res.status})`);
      const ct = (res.headers.get('content-type') ?? '').toLowerCase();
      let sanitized = '';
      if (ct.includes('image/png') || /\.png(\?|$)/i.test(asset.svgUrl)) {
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Falha ao converter PNG'));
          reader.readAsDataURL(blob);
        });
        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () => resolve({ w: img.naturalWidth || 200, h: img.naturalHeight || 200 });
          img.onerror = () => resolve({ w: 200, h: 200 });
          img.src = dataUrl;
        });
        sanitized = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}"><image href="${dataUrl}" width="${dims.w}" height="${dims.h}" preserveAspectRatio="xMidYMid meet"/></svg>`;
      } else {
        sanitized = sanitizeSvgClient(await res.text());
      }
      void cacheSvgLocal(asset.id, sanitized).catch(() => {});

      let colors = asset.extractedColors;
      if (colors.length === 0 && !asset.id.startsWith('wikimedia_') && !asset.id.startsWith('chembl_quick_')) {
        try {
          const metaRes = await fetch(apiUrl(`/api/catalog/assets/${encodeURIComponent(asset.id)}`));
          if (metaRes.ok) {
            const metaData = (await metaRes.json()) as { item: CatalogItem };
            colors = metaData.item.extractedColors;
          }
        } catch {
          // Non-fatal
        }
      }

      set((s) => ({
        svgAssets: { ...s.svgAssets, [asset.id]: sanitized },
        extractedColorsByAsset: { ...s.extractedColorsByAsset, [asset.id]: colors }
      }));
      return sanitized;
    },

    addIconToCanvas: async (asset, dropX, dropY, opts) => {
      try {
        set({ statusMessage: `Inserindo “${asset.titlePt}”…` });
        await get().fetchNormalizedSvg(asset);
        const doc = get().commandManager.getState();
        const firstPanel = doc.panels[0];
        const boardW = toCssPx(doc.document.width, doc.document.unit);
        const boardH = toCssPx(doc.document.height, doc.document.unit);
        const id = `icon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const vb = asset.viewBox ?? { x: 0, y: 0, width: 100, height: 100 };
        const aspect = vb.height > 0 ? vb.width / vb.height : 1;
        const size = 84;
        const w = aspect >= 1 ? size : Math.round(size * aspect);
        const h = aspect >= 1 ? Math.round(size / aspect) : size;
        const offset = (doc.nodeOrder.length % 5) * 14;
        const cx = dropX ?? (firstPanel ? firstPanel.x + firstPanel.width / 2 : boardW / 2);
        const cy = dropY ?? (firstPanel ? firstPanel.y + firstPanel.height / 2 : boardH / 2);
        const x = dropX !== undefined ? Math.round(cx - w / 2) : Math.round(cx - w / 2 + offset - 20);
        const y = dropY !== undefined ? Math.round(cy - h / 2) : Math.round(cy - h / 2 + offset - 20);

        const node: IconNode = {
          id,
          name: asset.titleEn,
          type: 'icon',
          assetId: asset.id,
          parentId: null,
          x,
          y,
          width: w,
          height: h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          flipX: false,
          flipY: false,
          visible: true,
          locked: false,
          opacity: 1,
          sourceViewBox: vb,
          colorOverrides: {},
          preserveAspectRatio: 'xMidYMid meet'
        };

        let splitOk = false;
        const next = get().commandManager.execute(
          opts?.insertIntoConnId ? `Inserir ${asset.titleEn} no fluxo` : `Adicionar ${asset.titleEn}`,
          (draft) => {
            draft.nodes[id] = node;
            draft.nodeOrder.push(id);
            draft.assetsManifest[asset.id] = {
              assetId: asset.id,
              hash: asset.hash,
              title: asset.titleEn,
              source: asset.source,
              author: asset.author,
              license: asset.license,
              sourceUrl: asset.sourceUrl,
              shareAlike: asset.shareAlike,
              citationDoi: asset.citationDoi
            };
            if (opts?.insertIntoConnId) {
              splitOk = splitConnectorWithNode(draft, opts.insertIntoConnId, id);
            }
          }
        );

        const nextRecent = [asset, ...get().recentIcons.filter((x) => x.id !== asset.id)].slice(0, 12);
        persistCatalogList(RECENT_ICONS_KEY, nextRecent);
        commitDoc(next, {
          selectedNodeId: id,
          selectedNodeIds: [id],
          recentIcons: nextRecent,
          statusMessage: splitOk
            ? `“${asset.titleEn}” inserido no fluxo (Ctrl+Z desfaz em 1 passo).`
            : `“${asset.titleEn}” inserido (${asset.license}).`
        });
      } catch (err) {
        set({ statusMessage: `Erro ao inserir ícone: ${String(err)}` });
      }
    },

    replaceIconWithCatalogItem: async (nodeId, asset) => {
      try {
        set({ statusMessage: `Substituindo por “${asset.titlePt}”…` });
        await get().fetchNormalizedSvg(asset);
        let arrowCount = 0;
        const next = get().commandManager.execute(`Substituir por ${asset.titleEn}`, (draft) => {
          const target = draft.nodes[nodeId];
          if (!target || (target.type !== 'icon' && target.type !== 'shape')) return;
          const vb = asset.viewBox ?? { x: 0, y: 0, width: 100, height: 100 };
          const aspect = vb.height > 0 ? vb.width / vb.height : 1;
          const box = Math.max(target.width, target.height, 24);
          const cx = target.x + target.width / 2;
          const cy = target.y + target.height / 2;
          const newW = aspect >= 1 ? box : Math.max(20, Math.round(box * aspect));
          const newH = aspect >= 1 ? Math.max(20, Math.round(box / aspect)) : box;

          if (target.type === 'shape') {
            const converted: IconNode = {
              id: target.id,
              type: 'icon',
              name: target.name || asset.titleEn,
              assetId: asset.id,
              parentId: target.parentId,
              x: Math.round(cx - newW / 2),
              y: Math.round(cy - newH / 2),
              width: newW,
              height: newH,
              rotation: target.rotation,
              scaleX: target.scaleX,
              scaleY: target.scaleY,
              flipX: target.flipX,
              flipY: target.flipY,
              opacity: target.opacity,
              visible: target.visible,
              locked: target.locked,
              ...(target.sizeLocked ? { sizeLocked: true } : {}),
              sourceViewBox: vb,
              colorOverrides: {},
              preserveAspectRatio: 'xMidYMid meet'
            };
            draft.nodes[nodeId] = converted;
          } else {
            target.assetId = asset.id;
            target.name = asset.titleEn;
            target.sourceViewBox = vb;
            target.colorOverrides = {};
            target.x = Math.round(cx - newW / 2);
            target.y = Math.round(cy - newH / 2);
            target.width = newW;
            target.height = newH;
          }

          draft.assetsManifest[asset.id] = {
            assetId: asset.id,
            hash: asset.hash,
            title: asset.titleEn,
            source: asset.source,
            author: asset.author,
            license: asset.license,
            sourceUrl: asset.sourceUrl,
            shareAlike: asset.shareAlike,
            citationDoi: asset.citationDoi
          };
          arrowCount = syncAnchoredConnectors(draft, new Set([nodeId]));
        });

        const nextRecent = [asset, ...get().recentIcons.filter((x) => x.id !== asset.id)].slice(0, 12);
        persistCatalogList(RECENT_ICONS_KEY, nextRecent);
        const en = isEnglishLocale();
        commitDoc(next, {
          selectedNodeId: nodeId,
          selectedNodeIds: [nodeId],
          recentIcons: nextRecent,
          statusMessage:
            arrowCount > 0
              ? en
                ? `Replaced with “${asset.titleEn}” (${arrowCount} arrow(s) kept · Ctrl+Z undoes).`
                : `Substituído por “${asset.titleEn}” (${arrowCount} seta(s) mantida(s) · Ctrl+Z desfaz).`
              : en
              ? `Replaced with “${asset.titleEn}” (Ctrl+Z undoes).`
              : `Substituído por “${asset.titleEn}” (Ctrl+Z desfaz).`
        });
      } catch (err) {
        set({ statusMessage: `Erro ao substituir ícone: ${String(err)}` });
      }
    },

    replaceIconWithUpload: (nodeId, upload, opts) => {
      set((s) => ({
        svgAssets: { ...s.svgAssets, [upload.assetId]: upload.svg },
        extractedColorsByAsset: { ...s.extractedColorsByAsset, [upload.assetId]: upload.extractedColors },
        ...(opts?.originalDataUrl
          ? { originalRasterDataByAsset: { ...s.originalRasterDataByAsset, [upload.assetId]: opts.originalDataUrl } }
          : {})
      }));

      if (!opts?.skipSaveLibrary) {
        const existingFav = get().userUploads.find((r) => r.assetId === upload.assetId)?.favorite;
        const record: SavedUserUploadRecord = {
          assetId: upload.assetId,
          title: upload.title,
          svg: upload.svg,
          viewBox: upload.viewBox,
          extractedColors: upload.extractedColors,
          hash: upload.hash,
          kind: upload.assetId.startsWith('upload_img_') ? 'image' : 'svg',
          originalDataUrl: opts?.originalDataUrl,
          ...(existingFav ? { favorite: true } : {}),
          createdAt: new Date().toISOString()
        };
        set((s) => ({
          userUploads: [record, ...s.userUploads.filter((r) => r.assetId !== record.assetId)]
        }));
        void saveUserUploadLocal(record).catch(() => {});
      }

      let arrowCount = 0;
      const next = get().commandManager.execute(`Substituir por ${upload.title}`, (draft) => {
        const target = draft.nodes[nodeId];
        if (!target || (target.type !== 'icon' && target.type !== 'shape')) return;
        const aspect = upload.viewBox.height > 0 ? upload.viewBox.width / upload.viewBox.height : 1;
        const box = Math.max(target.width, target.height, 24);
        const cx = target.x + target.width / 2;
        const cy = target.y + target.height / 2;
        const newW = aspect >= 1 ? box : Math.max(20, Math.round(box * aspect));
        const newH = aspect >= 1 ? Math.max(20, Math.round(box / aspect)) : box;

        if (target.type === 'shape') {
          const converted: IconNode = {
            id: target.id,
            type: 'icon',
            name: target.name || upload.title,
            assetId: upload.assetId,
            parentId: target.parentId,
            x: Math.round(cx - newW / 2),
            y: Math.round(cy - newH / 2),
            width: newW,
            height: newH,
            rotation: target.rotation,
            scaleX: target.scaleX,
            scaleY: target.scaleY,
            flipX: target.flipX,
            flipY: target.flipY,
            opacity: target.opacity,
            visible: target.visible,
            locked: target.locked,
            ...(target.sizeLocked ? { sizeLocked: true } : {}),
            sourceViewBox: upload.viewBox,
            colorOverrides: {},
            preserveAspectRatio: 'xMidYMid meet'
          };
          draft.nodes[nodeId] = converted;
        } else {
          target.assetId = upload.assetId;
          target.name = upload.title;
          target.sourceViewBox = upload.viewBox;
          target.colorOverrides = {};
          target.x = Math.round(cx - newW / 2);
          target.y = Math.round(cy - newH / 2);
          target.width = newW;
          target.height = newH;
        }

        draft.assetsManifest[upload.assetId] = {
          assetId: upload.assetId,
          hash: upload.hash,
          title: upload.title,
          source: 'user-upload',
          author: 'Usuário (local)',
          license: 'Upload Local',
          sourceUrl: 'https://local.invalid/upload'
        };
        arrowCount = syncAnchoredConnectors(draft, new Set([nodeId]));
      });

      const en = isEnglishLocale();
      commitDoc(next, {
        selectedNodeId: nodeId,
        selectedNodeIds: [nodeId],
        statusMessage:
          arrowCount > 0
            ? en
              ? `Replaced with “${upload.title}” (${arrowCount} arrow(s) kept · Ctrl+Z undoes).`
              : `Substituído por “${upload.title}” (${arrowCount} seta(s) mantida(s) · Ctrl+Z desfaz).`
            : en
            ? `Replaced with “${upload.title}” (Ctrl+Z undoes).`
            : `Substituído por “${upload.title}” (Ctrl+Z desfaz).`
      });
    },

    saveGeneratedSvgsToLibrary: (uploads) => {
      if (uploads.length === 0) return;
      const now = new Date().toISOString();
      const existing = get().userUploads;
      const nextSvgAssets = { ...get().svgAssets };
      const nextColors = { ...get().extractedColorsByAsset };
      const newRecords: SavedUserUploadRecord[] = [];
      for (const upload of uploads) {
        nextSvgAssets[upload.assetId] = upload.svg;
        nextColors[upload.assetId] = upload.extractedColors;
        const existingFav = existing.find((r) => r.assetId === upload.assetId)?.favorite;
        const record: SavedUserUploadRecord = {
          assetId: upload.assetId,
          title: upload.title,
          svg: upload.svg,
          viewBox: upload.viewBox,
          extractedColors: upload.extractedColors,
          hash: upload.hash,
          kind: 'svg',
          ...(existingFav ? { favorite: true } : {}),
          createdAt: now
        };
        newRecords.push(record);
        void saveUserUploadLocal(record).catch(() => {});
      }
      const newIds = new Set(newRecords.map((r) => r.assetId));
      set({
        svgAssets: nextSvgAssets,
        extractedColorsByAsset: nextColors,
        userUploads: [...newRecords, ...existing.filter((r) => !newIds.has(r.assetId))]
      });
    },

    addUserUpload: (upload, opts) => {
      const doc = get().commandManager.getState();
      const firstPanel = doc.panels[0];
      const boardW = toCssPx(doc.document.width, doc.document.unit);
      const boardH = toCssPx(doc.document.height, doc.document.unit);
      const aspect = upload.viewBox.height > 0 ? upload.viewBox.width / upload.viewBox.height : 1;
      const baseSize = opts?.initialWidth ?? 110;
      const w = aspect >= 1 ? baseSize : Math.round(baseSize * aspect);
      const h = aspect >= 1 ? Math.round(baseSize / aspect) : baseSize;
      const id = `upload_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;

      set((s) => ({
        svgAssets: { ...s.svgAssets, [upload.assetId]: upload.svg },
        extractedColorsByAsset: { ...s.extractedColorsByAsset, [upload.assetId]: upload.extractedColors },
        ...(opts?.originalDataUrl
          ? { originalRasterDataByAsset: { ...s.originalRasterDataByAsset, [upload.assetId]: opts.originalDataUrl } }
          : {})
      }));

      // Save permanently in the local "Meus Uploads" library (IndexedDB)
      if (!opts?.skipSaveLibrary) {
        const existingFav = get().userUploads.find((r) => r.assetId === upload.assetId)?.favorite;
        const record: SavedUserUploadRecord = {
          assetId: upload.assetId,
          title: upload.title,
          svg: upload.svg,
          viewBox: upload.viewBox,
          extractedColors: upload.extractedColors,
          hash: upload.hash,
          kind: upload.assetId.startsWith('upload_img_') ? 'image' : 'svg',
          originalDataUrl: opts?.originalDataUrl,
          ...(existingFav ? { favorite: true } : {}),
          createdAt: new Date().toISOString()
        };
        set((s) => ({
          userUploads: [record, ...s.userUploads.filter((r) => r.assetId !== record.assetId)]
        }));
        void saveUserUploadLocal(record).catch(() => {});
      }

      const next = get().commandManager.execute(`Upload ${upload.title}`, (draft) => {
        draft.nodes[id] = {
          id,
          name: upload.title,
          type: 'icon',
          assetId: upload.assetId,
          parentId: null,
          x: Math.round((firstPanel ? firstPanel.x + firstPanel.width / 2 : boardW / 2) - w / 2),
          y: Math.round((firstPanel ? firstPanel.y + firstPanel.height / 2 : boardH / 2) - h / 2),
          width: w,
          height: h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          flipX: false,
          flipY: false,
          visible: true,
          locked: false,
          opacity: 1,
          sourceViewBox: upload.viewBox,
          colorOverrides: {},
          preserveAspectRatio: 'xMidYMid meet'
        };
        draft.nodeOrder.push(id);
        draft.assetsManifest[upload.assetId] = {
          assetId: upload.assetId,
          hash: upload.hash,
          title: upload.title,
          source: 'user-upload',
          author: 'Usuário (local)',
          license: 'Upload Local',
          sourceUrl: 'https://local.invalid/upload'
        };
      });

      const threatNote =
        upload.neutralizedThreats > 0
          ? ` (${upload.neutralizedThreats} ameaça(s) <script>/on* neutralizada(s)!)`
          : '';
      commitDoc(next, {
        selectedNodeId: id,
        selectedNodeIds: [id],
        statusMessage: `Arquivo “${upload.title}” sanitizado e adicionado${threatNote}.`
      });
    },

    insertSavedUserUpload: (record) => {
      get().addUserUpload(
        {
          assetId: record.assetId,
          title: record.title,
          svg: record.svg,
          viewBox: record.viewBox,
          extractedColors: record.extractedColors,
          hash: record.hash,
          neutralizedThreats: 0
        },
        { originalDataUrl: record.originalDataUrl, skipSaveLibrary: true }
      );
      set({ statusMessage: `Upload salvo “${record.title}” inserido na prancheta.` });
    },

    toggleFavoriteUserUpload: async (assetId) => {
      let updated: SavedUserUploadRecord | null = null;
      set((s) => ({
        userUploads: s.userUploads.map((r) => {
          if (r.assetId !== assetId) return r;
          updated = { ...r, favorite: !r.favorite };
          return updated;
        })
      }));
      if (updated) {
        try {
          await saveUserUploadLocal(updated);
        } catch {
          // ignore IndexedDB failure silently; state stays responsive
        }
      }
    },

    deleteSavedUserUpload: async (assetId) => {
      set((s) => ({
        userUploads: s.userUploads.filter((r) => r.assetId !== assetId)
      }));
      try {
        await deleteUserUploadLocal(assetId);
        set({ statusMessage: 'Upload removido da aba Meus Uploads.' });
      } catch {
        set({ statusMessage: 'Erro ao remover upload do IndexedDB.' });
      }
    },

    saveCurrentAsProject: async (customTitle) => {
      const state = get();
      let docToSave = state.commandManager.getState();
      if (customTitle && customTitle.trim() && customTitle.trim() !== docToSave.document.title) {
        docToSave = state.commandManager.execute('Renomear projeto', (draft) => {
          draft.document.title = customTitle.trim();
        });
        commitDoc(docToSave);
      }
      const id = customTitle
        ? `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
        : state.activeProjectId ?? `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      try {
        const rec = await saveProjectLocal(id, docToSave, get().svgAssets);
        set((s) => ({
          activeProjectId: id,
          savedProjects: [rec, ...s.savedProjects.filter((p) => p.id !== id)],
          saveState: 'saved',
          lastSavedAt: rec.updatedAt,
          statusMessage: `Projeto “${rec.title}” salvo em Meus Projetos (IndexedDB).`
        }));
      } catch {
        set({ statusMessage: 'Erro ao salvar projeto no IndexedDB.' });
      }
    },

    openSavedProject: (record) => {
      get().commandManager.reset(record.doc);
      set((s) => ({
        doc: get().commandManager.getState(),
        history: get().commandManager.getHistoryInfo(),
        svgAssets: { ...s.svgAssets, ...record.svgAssets },
        activeProjectId: record.id,
        selectedNodeId: null,
        selectedNodeIds: [],
        mode: 'workspace',
        camera: { x: 64, y: 44, zoom: 1 },
        statusMessage: `Projeto “${record.title}” aberto (${record.nodeCount} elemento(s)).`
      }));
      get().bumpBitmapVersion();
      get().scheduleAutoSave();
    },

    deleteSavedProject: async (id) => {
      try {
        await deleteProjectLocal(id);
        set((s) => ({
          savedProjects: s.savedProjects.filter((p) => p.id !== id),
          activeProjectId: s.activeProjectId === id ? null : s.activeProjectId,
          statusMessage: 'Projeto removido de Meus Projetos.'
        }));
      } catch {
        set({ statusMessage: 'Erro ao remover projeto do IndexedDB.' });
      }
    },

    saveCurrentAsTemplate: async (customTitle) => {
      const { doc, svgAssets } = get();
      const title = customTitle?.trim() || doc.document.title || 'Meu Template';
      const rec = await saveUserTemplateLocal(title, doc, svgAssets);
      set((s) => ({
        userTemplates: [rec, ...s.userTemplates.filter((t) => t.id !== rec.id)],
        statusMessage: isEnglishLocale()
          ? `Template "${rec.title}" saved locally.`
          : `Template “${rec.title}” salvo localmente.`
      }));
    },

    openUserTemplate: (record) => {
      const cloned: SceneGraph = JSON.parse(JSON.stringify(record.doc)) as SceneGraph;
      get().commandManager.reset(cloned);
      set((s) => ({
        doc: get().commandManager.getState(),
        history: get().commandManager.getHistoryInfo(),
        svgAssets: { ...s.svgAssets, ...record.svgAssets },
        activeProjectId: null,
        selectedNodeId: null,
        selectedNodeIds: [],
        activeAnnotationId: null,
        mode: 'workspace',
        camera: { x: 64, y: 44, zoom: 1 },
        statusMessage: isEnglishLocale()
          ? `Template "${record.title}" loaded.`
          : `Template “${record.title}” carregado.`
      }));
      get().scheduleAutoSave();
    },

    deleteUserTemplate: async (id) => {
      await deleteUserTemplateLocal(id).catch(() => {});
      set((s) => ({
        userTemplates: s.userTemplates.filter((t) => t.id !== id),
        statusMessage: isEnglishLocale() ? 'Template deleted.' : 'Template removido.'
      }));
    },

    toggleShowAnnotations: () => set((s) => ({ showAnnotations: !s.showAnnotations })),

    setActiveAnnotationId: (activeAnnotationId) => set({ activeAnnotationId }),

    addAnnotation: (x, y, text = '') => {
      const id = `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const ann: Annotation = {
        id,
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        text,
        author: 'Local',
        color: '#f59e0b',
        resolved: false,
        createdAt: new Date().toISOString()
      };
      const next = get().commandManager.execute('Adicionar nota de revisão', (draft) => {
        if (!draft.annotations) draft.annotations = [];
        draft.annotations.push(ann);
      });
      commitDoc(next, {
        activeAnnotationId: id,
        showAnnotations: true,
        tool: 'select'
      });
      return id;
    },

    updateAnnotation: (id, patch) => {
      const next = get().commandManager.execute('Editar nota de revisão', (draft) => {
        const ann = draft.annotations?.find((a) => a.id === id);
        if (!ann) return;
        if (patch.text !== undefined) ann.text = patch.text;
        if (patch.resolved !== undefined) ann.resolved = patch.resolved;
        if (patch.color !== undefined) ann.color = patch.color;
      });
      commitDoc(next);
    },

    moveAnnotation: (id, x, y) => {
      const next = get().commandManager.updateTransaction((draft) => {
        const ann = draft.annotations?.find((a) => a.id === id);
        if (!ann) return;
        ann.x = Math.round(x * 10) / 10;
        ann.y = Math.round(y * 10) / 10;
      });
      set({ doc: next, history: get().commandManager.getHistoryInfo() });
    },

    deleteAnnotation: (id) => {
      const next = get().commandManager.execute('Remover nota de revisão', (draft) => {
        draft.annotations = (draft.annotations ?? []).filter((a) => a.id !== id);
      });
      commitDoc(next, {
        activeAnnotationId: get().activeAnnotationId === id ? null : get().activeAnnotationId
      });
    },

    openBgEditorForUpload: (upload, sourceDataUrl) => {
      set({
        bgEditor: {
          open: true,
          mode: 'insert',
          title: upload.title,
          sourceDataUrl,
          fallbackUpload: upload
        }
      });
    },

    openBgEditorForNode: (nodeId) => {
      const state = get();
      const node = state.doc.nodes[nodeId];
      if (!node || node.type !== 'icon') return;
      const ic = node as IconNode;
      let dataUrl = state.originalRasterDataByAsset[ic.assetId];
      if (!dataUrl) {
        const svg = state.svgAssets[ic.assetId] ?? '';
        const match = /href="(data:image\/[^"]+)"/.exec(svg);
        if (match?.[1]) dataUrl = match[1];
      }
      if (!dataUrl) {
        set({ statusMessage: 'Imagem original indisponível para edição de fundo.' });
        return;
      }
      set({
        bgEditor: {
          open: true,
          mode: 'edit',
          title: ic.name ?? 'Imagem',
          sourceDataUrl: dataUrl,
          nodeId
        }
      });
    },

    closeBgEditor: () => set({ bgEditor: null }),

    keepOriginalFromBgEditor: () => {
      const editor = get().bgEditor;
      set({ bgEditor: null });
      if (!editor?.fallbackUpload) return;
      const upload = editor.fallbackUpload;
      set((s) => ({
        originalRasterDataByAsset: {
          ...s.originalRasterDataByAsset,
          [upload.assetId]: editor.sourceDataUrl
        }
      }));
      get().addUserUpload(upload);
    },

    applyBgEditorResult: (transparentPngDataUrl, width, height, originalDataUrl) => {
      const state = get();
      const editor = state.bgEditor;
      if (!editor) return;
      const newHash = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const newAssetId = `upload_img_${newHash}`;
      const newSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><image href="${transparentPngDataUrl}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/></svg>`;

      set((s) => ({
        bgEditor: null,
        svgAssets: { ...s.svgAssets, [newAssetId]: newSvg },
        extractedColorsByAsset: { ...s.extractedColorsByAsset, [newAssetId]: [] },
        originalRasterDataByAsset: { ...s.originalRasterDataByAsset, [newAssetId]: originalDataUrl }
      }));

      if (editor.mode === 'insert') {
        state.addUserUpload(
          {
            assetId: newAssetId,
            title: editor.title,
            svg: newSvg,
            viewBox: { x: 0, y: 0, width, height },
            extractedColors: [],
            hash: newHash,
            neutralizedThreats: 0
          },
          { originalDataUrl }
        );
        set({ statusMessage: `“${editor.title}” salvo em Meus Uploads e inserido com fundo removido.` });
        return;
      }

      if (editor.nodeId) {
        const next = state.commandManager.execute(`Editar fundo de ${editor.title}`, (draft) => {
          const n = draft.nodes[editor.nodeId!];
          if (n && n.type === 'icon') {
            n.assetId = newAssetId;
            n.sourceViewBox = { x: 0, y: 0, width, height };
          }
          draft.assetsManifest[newAssetId] = {
            assetId: newAssetId,
            hash: newHash,
            title: editor.title,
            source: 'user-upload',
            author: 'Usuário (local)',
            license: 'Upload Local',
            sourceUrl: 'https://local.invalid/upload'
          };
          pruneUnusedAssets(draft);
        });
        commitDoc(next, {
          statusMessage: isEnglishLocale()
            ? `Background of “${editor.title}” updated (original preserved).`
            : `Fundo de “${editor.title}” atualizado (original preservado).`
        });
        state.bumpBitmapVersion();
      }
    },

    restoreOriginalImageForNode: (nodeId) => {
      const state = get();
      const node = state.doc.nodes[nodeId];
      if (!node || node.type !== 'icon') return;
      const ic = node as IconNode;
      const origUrl = state.originalRasterDataByAsset[ic.assetId];
      if (!origUrl) {
        set({
          statusMessage: isEnglishLocale()
            ? 'No original image saved for this element.'
            : 'Nenhuma imagem original salva para este elemento.'
        });
        return;
      }
      const vb = ic.sourceViewBox ?? { x: 0, y: 0, width: ic.width || 200, height: ic.height || 200 };
      const restoredHash = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}_orig`;
      const restoredAssetId = `upload_img_${restoredHash}`;
      const restoredSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb.width} ${vb.height}"><image href="${origUrl}" width="${vb.width}" height="${vb.height}" preserveAspectRatio="xMidYMid meet"/></svg>`;
      set((s) => ({
        svgAssets: { ...s.svgAssets, [restoredAssetId]: restoredSvg },
        extractedColorsByAsset: { ...s.extractedColorsByAsset, [restoredAssetId]: [] },
        originalRasterDataByAsset: { ...s.originalRasterDataByAsset, [restoredAssetId]: origUrl }
      }));
      const next = state.commandManager.execute('Restaurar imagem original', (draft) => {
        const n = draft.nodes[nodeId];
        if (n && n.type === 'icon') {
          n.assetId = restoredAssetId;
          n.sourceViewBox = vb;
        }
        draft.assetsManifest[restoredAssetId] = {
          assetId: restoredAssetId,
          hash: restoredHash,
          title: ic.name ?? 'Imagem',
          source: 'user-upload',
          author: 'Usuário (local)',
          license: 'Upload Local',
          sourceUrl: 'https://local.invalid/upload'
        };
        pruneUnusedAssets(draft);
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale() ? 'Original image restored.' : 'Imagem original restaurada.'
      });
      state.bumpBitmapVersion();
    },

    applyJournalPresetAction: (presetId) => {
      const next = get().commandManager.execute('Aplicar preset editorial', (draft) => {
        applyJournalPreset(draft, presetId);
      });
      commitDoc(next, { statusMessage: `Preset aplicado (${next.document.width} × ${next.document.height} ${next.document.unit}).` });
    },

    applyPanelTemplateAction: (templateId) => {
      const next = get().commandManager.execute('Aplicar layout de painéis', (draft) => {
        applyPanelTemplate(draft, templateId);
      });
      commitDoc(next, { statusMessage: `Layout aplicado: ${next.panels.map((p) => p.label).join(', ')}.` });
    },

    duplicatePanelAction: (panelId) => {
      let clonedCount = 0;
      const next = get().commandManager.execute('Duplicar etapa do painel', (draft) => {
        const res = duplicatePanelStage(draft, panelId);
        if (res) clonedCount = res.clonedNodeIds.length;
      });
      commitDoc(next, {
        statusMessage: `Etapa duplicada (novo painel ${next.panels[next.panels.length - 1]?.label ?? ''}, ${clonedCount} elemento(s) clonado(s)).`
      });
    },

    updatePanel: (panelId, patch) => {
      const next = get().commandManager.execute('Editar painel', (draft) => {
        const p = draft.panels.find((item) => item.id === panelId);
        if (!p) return;
        if (patch.label !== undefined) p.label = patch.label;
        if (patch.backgroundColor !== undefined) p.backgroundColor = patch.backgroundColor;
      });
      commitDoc(next);
    },

    deletePanelAction: (panelId) => {
      const next = get().commandManager.execute('Remover painel', (draft) => {
        draft.panels = renumberPanels(
          draft.panels.filter((p) => p.id !== panelId),
          detectPanelStyle(draft.panels),
          false
        );
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? 'Panel removed and remaining panels renumbered automatically.'
          : 'Painel removido e demais painéis renumerados automaticamente.'
      });
    },

    movePanelOrder: (panelId, dir) => {
      const next = get().commandManager.execute('Reordenar painel', (draft) => {
        const idx = draft.panels.findIndex((p) => p.id === panelId);
        const target = idx + dir;
        if (idx === -1 || target < 0 || target >= draft.panels.length) return;
        const arr = [...draft.panels];
        const [item] = arr.splice(idx, 1);
        arr.splice(target, 0, item!);
        draft.panels = renumberPanels(arr, detectPanelStyle(draft.panels), false);
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? 'Panels reordered and renumbered.'
          : 'Painéis reordenados e renumerados.'
      });
    },

    renumberPanelsAction: (style = 'A') => {
      const next = get().commandManager.execute(`Renumerar painéis (${style})`, (draft) => {
        draft.panels = renumberPanels(draft.panels, style, true);
      });
      commitDoc(next, {
        statusMessage: isEnglishLocale()
          ? `Panels renumbered (${next.panels.map((p) => p.label).join(', ')}).`
          : `Painéis renumerados (${next.panels.map((p) => p.label).join(', ')}).`
      });
    },

    addShape: (kind, x, y) => {
      const doc = get().commandManager.getState();
      const firstPanel = doc.panels[0];
      const baseX = x ?? (firstPanel ? firstPanel.x + 28 : 80);
      const baseY = y ?? (firstPanel ? firstPanel.y + 42 : 80);
      const pos = x === undefined && y === undefined ? findCascadeOffset(doc, baseX, baseY) : { x: Math.round(baseX), y: Math.round(baseY) };
      const px = pos.x;
      const py = pos.y;
      const id = `shape_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const shape: ShapeNode = {
        id,
        name: kind === 'ellipse' ? 'Elipse' : kind === 'roundedRect' ? 'Cartão' : kind === 'polygon' ? 'Triângulo' : 'Retângulo',
        type: 'shape',
        shapeKind: kind,
        parentId: null,
        x: Math.round(px),
        y: Math.round(py),
        width: 96,
        height: 64,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        fill: '#e6f4f2',
        stroke: '#0b6e66',
        strokeWidth: 1.5,
        strokeStyle: 'solid',
        cornerRadius: 8
      };
      const next = get().commandManager.execute(`Adicionar ${shape.name}`, (draft) => {
        draft.nodes[id] = shape;
        draft.nodeOrder.push(id);
      });
      commitDoc(next, { selectedNodeId: id, selectedNodeIds: [id], tool: 'select' });
    },

    autoConnectNodes: (direction) => {
      const state = get();
      const docNow = state.doc;
      const isEn = isEnglishLocale();

      // Prefer selected non-connector nodes (when >=2); otherwise all visible icons/shapes on canvas
      const selValid = state.selectedNodeIds
        .map((id) => docNow.nodes[id])
        .filter((n): n is SceneNode => Boolean(n && n.visible && n.type !== 'connector'));

      let targets: SceneNode[] = selValid;
      if (targets.length < 2) {
        const primary = docNow.nodeOrder
          .map((id) => docNow.nodes[id])
          .filter((n): n is SceneNode => Boolean(n && n.visible && (n.type === 'icon' || n.type === 'shape')));
        targets =
          primary.length >= 2
            ? primary
            : docNow.nodeOrder
                .map((id) => docNow.nodes[id])
                .filter((n): n is SceneNode => Boolean(n && n.visible && n.type !== 'connector'));
      }

      if (targets.length < 2) {
        set({
          statusMessage: isEn
            ? 'Add at least 2 SVGs/elements to auto-connect arrows.'
            : 'Adicione pelo menos 2 SVGs/elementos para conectar setas automaticamente.'
        });
        return 0;
      }

      const cx = (n: SceneNode) => n.x + n.width / 2;
      const cy = (n: SceneNode) => n.y + n.height / 2;
      const ordered = [...targets];

      if (direction === 'horizontal') {
        ordered.sort((a, b) => (cx(a) !== cx(b) ? cx(a) - cx(b) : cy(a) - cy(b)));
      } else if (direction === 'vertical') {
        ordered.sort((a, b) => (cy(a) !== cy(b) ? cy(a) - cy(b) : cx(a) - cx(b)));
      } else if (direction === 'snake') {
        // Cluster into horizontal rows, alternate L→R / R→L per row
        const avgH = ordered.reduce((acc, n) => acc + n.height, 0) / ordered.length;
        const rowTol = Math.max(40, avgH * 0.7);
        const byY = [...ordered].sort((a, b) => cy(a) - cy(b));
        const rows: SceneNode[][] = [];
        for (const n of byY) {
          const lastRow = rows[rows.length - 1];
          if (!lastRow || Math.abs(cy(n) - cy(lastRow[0]!)) > rowTol) {
            rows.push([n]);
          } else {
            lastRow.push(n);
          }
        }
        ordered.length = 0;
        rows.forEach((row, rIdx) => {
          row.sort((a, b) => (rIdx % 2 === 0 ? cx(a) - cx(b) : cx(b) - cx(a)));
          ordered.push(...row);
        });
      } else if (direction === 'circular') {
        const meanX = ordered.reduce((acc, n) => acc + cx(n), 0) / ordered.length;
        const meanY = ordered.reduce((acc, n) => acc + cy(n), 0) / ordered.length;
        ordered.sort((a, b) => Math.atan2(cy(a) - meanY, cx(a) - meanX) - Math.atan2(cy(b) - meanY, cx(b) - meanX));
      }
      // direction === 'order' keeps selection / insertion order as-is

      const pairs: Array<[SceneNode, SceneNode]> = [];
      for (let i = 0; i < ordered.length - 1; i++) {
        pairs.push([ordered[i]!, ordered[i + 1]!]);
      }
      if (direction === 'circular' && ordered.length >= 3) {
        pairs.push([ordered[ordered.length - 1]!, ordered[0]!]);
      }

      // Skip any pair that already has an existing connector between them
      const existingPairs = new Set<string>();
      for (const id of docNow.nodeOrder) {
        const n = docNow.nodes[id];
        if (!n || n.type !== 'connector') continue;
        const sId = n.sourceAnchor.nodeId;
        const tId = n.targetAnchor.nodeId;
        if (sId && tId) existingPairs.add(`${sId}→${tId}`);
      }

      const toCreate = pairs.filter(([a, b]) => !existingPairs.has(`${a.id}→${b.id}`));
      if (toCreate.length === 0) {
        set({
          statusMessage: isEn
            ? 'All selected elements are already connected in this direction.'
            : 'Os elementos já estão conectados nesse sentido.'
        });
        return 0;
      }

      const dirLabel: Record<typeof direction, { pt: string; en: string }> = {
        horizontal: { pt: 'horizontal', en: 'horizontal' },
        vertical: { pt: 'vertical', en: 'vertical' },
        snake: { pt: '2 linhas (serpente)', en: '2 rows (snake)' },
        circular: { pt: 'circular', en: 'circular' },
        order: { pt: 'ordem', en: 'order' }
      };

      const createdIds: string[] = [];
      const next = get().commandManager.execute(
        isEn ? `Auto-connect arrows (${dirLabel[direction].en})` : `Auto-conectar setas (${dirLabel[direction].pt})`,
        (draft) => {
          for (const [srcNode, tgtNode] of toCreate) {
            const pair = chooseBestAnchorPair(srcNode, tgtNode);
            const id = `conn_auto_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
            const conn: ConnectorNode = {
              id,
              type: 'connector',
              name: isEn ? 'Arrow' : 'Seta',
              parentId: null,
              x: Math.min(pair.source.x, pair.target.x),
              y: Math.min(pair.source.y, pair.target.y),
              width: Math.max(12, Math.abs(pair.target.x - pair.source.x)),
              height: Math.max(12, Math.abs(pair.target.y - pair.source.y)),
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
              flipX: false,
              flipY: false,
              visible: true,
              locked: false,
              opacity: 1,
              sourceAnchor: { ...pair.source },
              targetAnchor: { ...pair.target },
              curveStyle: 'straight',
              stroke: '#0f172a',
              strokeWidth: 2,
              strokeStyle: 'solid',
              startMarker: 'none',
              endMarker: 'arrow',
              controlPoints: []
            };
            recomputeConnectorBounds(conn);
            draft.nodes[id] = conn;
            draft.nodeOrder.push(id);
            createdIds.push(id);
          }
        }
      );

      commitDoc(next, {
        statusMessage: isEn
          ? `Connected ${createdIds.length} automatic arrow(s) (${dirLabel[direction].en} · Ctrl+Z undoes).`
          : `${createdIds.length} seta(s) automática(s) criada(s) (${dirLabel[direction].pt} · Ctrl+Z desfaz).`
      });
      return createdIds.length;
    },

    addText: (initialText = 'H_{2}O → Ca^{2+}', x, y) => {
      const doc = get().commandManager.getState();
      const firstPanel = doc.panels[0];
      const baseX = x ?? (firstPanel ? firstPanel.x + 24 : 80);
      const baseY = y ?? (firstPanel ? firstPanel.y + 180 : 120);
      const pos = x === undefined && y === undefined ? findCascadeOffset(doc, baseX, baseY) : { x: Math.round(baseX), y: Math.round(baseY) };
      const px = pos.x;
      const py = pos.y;
      const id = `text_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const textNode: TextNode = {
        id,
        name: 'Texto científico',
        type: 'text',
        parentId: null,
        x: Math.round(px),
        y: Math.round(py),
        width: 150,
        height: 30,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        text: initialText,
        fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
        fontSizePt: 10,
        fontWeight: 'normal',
        fontStyle: 'normal',
        fill: '#0f172a',
        textAlign: 'left',
        lineHeight: 1.25
      };
      const next = get().commandManager.execute('Adicionar texto', (draft) => {
        draft.nodes[id] = textNode;
        draft.nodeOrder.push(id);
      });
      commitDoc(next, { selectedNodeId: id, selectedNodeIds: [id], tool: 'select' });
    },

    addConnector: (curveStyle = 'straight', endMarker = 'arrow') => {
      const doc = get().commandManager.getState();
      const firstPanel = doc.panels[0];
      const sx = firstPanel ? firstPanel.x + 36 : 90;
      const sy = firstPanel ? firstPanel.y + 140 : 140;
      const ex = sx + 110;
      const ey = curveStyle === 'straight' ? sy : sy - 24;
      const id = `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const conn: ConnectorNode = {
        id,
        name: curveStyle === 'bezier' ? 'Seta curva' : curveStyle === 'orthogonal' ? 'Seta ortogonal' : 'Seta reta',
        type: 'connector',
        parentId: null,
        x: Math.min(sx, ex),
        y: Math.min(sy, ey) - 10,
        width: Math.max(20, Math.abs(ex - sx)),
        height: Math.max(20, Math.abs(ey - sy) + 20),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        sourceAnchor: { nodeId: null, side: 'center', relX: 0.5, relY: 0.5, x: sx, y: sy },
        targetAnchor: { nodeId: null, side: 'center', relX: 0.5, relY: 0.5, x: ex, y: ey },
        curveStyle,
        stroke: '#0f172a',
        strokeWidth: 2,
        strokeStyle: 'solid',
        startMarker: 'none',
        endMarker,
        controlPoints: []
      };
      const next = get().commandManager.execute(`Adicionar ${conn.name}`, (draft) => {
        draft.nodes[id] = conn;
        draft.nodeOrder.push(id);
      });
      commitDoc(next, { selectedNodeId: id, selectedNodeIds: [id], tool: 'select' });
    },

    createConnectorBetween: (source, target, curveStyle = 'straight') => {
      // Prevent accidental self-loops (A -> A)
      if (source.nodeId && target.nodeId && source.nodeId === target.nodeId) return;
      // Avoid stacking a duplicate second arrow on top of the exact same anchored connection
      if (source.nodeId && target.nodeId) {
        const curDoc = get().commandManager.getState();
        for (const existingId of curDoc.nodeOrder) {
          const ex = curDoc.nodes[existingId];
          if (!ex || ex.type !== 'connector' || !ex.visible) continue;
          const sameSrc =
            ex.sourceAnchor.nodeId === source.nodeId &&
            ex.sourceAnchor.side === source.side &&
            (ex.sourceAnchor.anchorId ?? '') === (source.anchorId ?? '');
          const sameTgt =
            ex.targetAnchor.nodeId === target.nodeId &&
            ex.targetAnchor.side === target.side &&
            (ex.targetAnchor.anchorId ?? '') === (target.anchorId ?? '');
          if (sameSrc && sameTgt) {
            set({
              selectedNodeId: existingId,
              selectedNodeIds: [existingId],
              tool: 'select',
              statusMessage: isEnglishLocale()
                ? 'Arrow already exists between these points — selected it.'
                : 'Essa seta já existe entre esses pontos — selecionada.'
            });
            return;
          }
        }
      }
      const id = `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const conn: ConnectorNode = {
        id,
        name: source.nodeId || target.nodeId
          ? isEnglishLocale() ? 'Anchored arrow' : 'Seta ancorada'
          : isEnglishLocale() ? 'Arrow' : 'Seta',
        type: 'connector',
        parentId: null,
        x: Math.min(source.x, target.x),
        y: Math.min(source.y, target.y),
        width: Math.max(12, Math.abs(target.x - source.x)),
        height: Math.max(12, Math.abs(target.y - source.y)),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        sourceAnchor: { ...source },
        targetAnchor: { ...target },
        curveStyle,
        stroke: '#0f172a',
        strokeWidth: 2,
        strokeStyle: 'solid',
        startMarker: 'none',
        endMarker: 'arrow',
        controlPoints: []
      };
      recomputeConnectorBounds(conn);
      const next = get().commandManager.execute('Adicionar seta ancorada', (draft) => {
        draft.nodes[id] = conn;
        draft.nodeOrder.push(id);
      });
      commitDoc(next, { selectedNodeId: id, selectedNodeIds: [id], tool: 'select' });
    },

    attachConnectorEndpoint: (connId, end, anchor, commit = true) => {
      if (!commit) {
        const next = get().commandManager.updateTransaction((draft) => {
          const node = draft.nodes[connId];
          if (!node || node.type !== 'connector') return;
          if (end === 'source') node.sourceAnchor = { ...anchor };
          else node.targetAnchor = { ...anchor };
          recomputeConnectorBounds(node);
        });
        set({ doc: next, history: get().commandManager.getHistoryInfo() });
        return;
      }
      const next = get().commandManager.execute(
        end === 'source' ? 'Ancorar origem da seta' : 'Ancorar destino da seta',
        (draft) => {
          const node = draft.nodes[connId];
          if (!node || node.type !== 'connector') return;
          if (end === 'source') node.sourceAnchor = { ...anchor };
          else node.targetAnchor = { ...anchor };
          recomputeConnectorBounds(node);
        }
      );
      commitDoc(next);
    },

    flipConnectorDirection: (connId) => {
      const next = get().commandManager.execute('Inverter direção da seta', (draft) => {
        const node = draft.nodes[connId];
        if (!node || node.type !== 'connector') return;
        const tmp = node.sourceAnchor;
        node.sourceAnchor = node.targetAnchor;
        node.targetAnchor = tmp;
        node.controlPoints = [...node.controlPoints].reverse();
        recomputeConnectorBounds(node);
      });
      commitDoc(next);
    },

    resetConnectorCurve: (connId) => {
      const next = get().commandManager.execute('Redefinir curva da seta', (draft) => {
        const node = draft.nodes[connId];
        if (!node || node.type !== 'connector') return;
        node.controlPoints = [];
      });
      commitDoc(next);
    },

    setConnectorControlPoint: (connId, midpointWorld, commit = true) => {
      const apply = (draft: SceneGraph) => {
        const node = draft.nodes[connId];
        if (!node || node.type !== 'connector') return;
        // For cubic Bézier B(0.5) = 0.125*P0 + 0.375*C1 + 0.375*C2 + 0.125*P3.
        // Place symmetric control handles so the curve passes exactly through `midpointWorld`.
        const sx = node.sourceAnchor.x;
        const sy = node.sourceAnchor.y;
        const ex = node.targetAnchor.x;
        const ey = node.targetAnchor.y;
        const midLineX = (sx + ex) / 2;
        const midLineY = (sy + ey) / 2;
        const offsetX = (midpointWorld.x - midLineX) * (4 / 3);
        const offsetY = (midpointWorld.y - midLineY) * (4 / 3);
        const dx = ex - sx;
        const dy = ey - sy;
        node.controlPoints = [
          { x: Math.round((sx + dx * 0.25 + offsetX) * 10) / 10, y: Math.round((sy + dy * 0.25 + offsetY) * 10) / 10 },
          { x: Math.round((sx + dx * 0.75 + offsetX) * 10) / 10, y: Math.round((sy + dy * 0.75 + offsetY) * 10) / 10 }
        ];
        recomputeConnectorBounds(node);
      };
      if (!commit) {
        const next = get().commandManager.updateTransaction(apply);
        set({ doc: next, history: get().commandManager.getHistoryInfo() });
        return;
      }
      const next = get().commandManager.execute('Ajustar curva Bézier', apply);
      commitDoc(next);
    },

    addPathBrush: (kind, points, closed = false) => {
      if (points.length < 2) return;
      const preset = PATH_BRUSH_DEFAULTS[kind];
      const bounds = computePathBrushBounds(points, Math.max(18, preset.spacing * 1.4));
      const id = `brush_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const node: PathBrushNode = {
        id,
        name: isEnglishLocale() ? preset.labelEn : preset.labelPt,
        type: 'pathBrush',
        brushKind: kind,
        parentId: null,
        ...bounds,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        points: points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
        spacing: preset.spacing,
        stroke: preset.stroke,
        fill: preset.fill,
        closed
      };
      const next = get().commandManager.execute(`Adicionar ${node.name}`, (draft) => {
        draft.nodes[id] = node;
        draft.nodeOrder.push(id);
      });
      commitDoc(next, { selectedNodeId: id, selectedNodeIds: [id], tool: 'select' });
    },

    addDemoPathBrush: (kind) => {
      const doc = get().commandManager.getState();
      const fp = doc.panels[0];
      const x0 = fp ? fp.x + 20 : 60;
      const baseY = fp ? fp.y + Math.min(fp.height - 50, 120) : 140;
      const pos = findCascadeOffset(doc, x0, baseY);
      const y0 = pos.y;
      const w = fp ? Math.max(120, fp.width - 40) : 180;
      const pts: Point2D[] =
        kind === 'membrane'
          ? [
              { x: x0, y: y0 },
              { x: x0 + w * 0.35, y: y0 - 14 },
              { x: x0 + w * 0.7, y: y0 + 14 },
              { x: x0 + w, y: y0 }
            ]
          : [
              { x: x0, y: y0 },
              { x: x0 + w * 0.5, y: y0 - 18 },
              { x: x0 + w, y: y0 }
            ];
      get().addPathBrush(kind, pts, false);
    },

    addScaleBar: () => {
      const doc = get().commandManager.getState();
      const firstPanel = doc.panels[0];
      const id = `scale_${Date.now().toString(36)}`;
      const bar: ScaleBarNode = {
        id,
        name: 'Barra de escala (10 µm)',
        type: 'scaleBar',
        parentId: null,
        x: Math.round((firstPanel ? firstPanel.x + firstPanel.width - 78 : 120)),
        y: Math.round((firstPanel ? firstPanel.y + firstPanel.height - 34 : 180)),
        width: 60,
        height: 22,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        physicalLength: 10,
        unit: 'um',
        label: '10 µm',
        color: '#0f172a',
        thickness: 3
      };
      const next = get().commandManager.execute('Adicionar barra de escala', (draft) => {
        draft.nodes[id] = bar;
        draft.nodeOrder.push(id);
      });
      commitDoc(next, { selectedNodeId: id, selectedNodeIds: [id] });
    },

    updateNode: (nodeId, updater, label = 'Editar elemento') => {
      const next = get().commandManager.execute(label, (draft) => {
        const node = draft.nodes[nodeId];
        if (node) {
          const prevW = node.width;
          const prevH = node.height;
          updater(node);
          if (node.sizeLocked && node.type !== 'connector') {
            node.width = prevW;
            node.height = prevH;
          }
          if (node.type === 'connector') {
            recomputeConnectorBounds(node);
          } else if (node.type === 'pathBrush') {
            if (!node.sizeLocked) {
              const b = computePathBrushBounds(node.points, Math.max(18, node.spacing * 1.4));
              node.x = b.x;
              node.y = b.y;
              node.width = b.width;
              node.height = b.height;
            }
          } else {
            if (node.type === 'text' && !node.sizeLocked) {
              node.height = estimateTextBoxHeight(node);
            }
            syncAnchoredConnectors(draft, new Set([nodeId]));
          }
        }
      });
      commitDoc(next);
    },

    renameNode: (nodeId, name) => {
      const next = get().commandManager.execute('Renomear camada', (draft) => {
        const n = draft.nodes[nodeId];
        if (n) n.name = name;
      });
      commitDoc(next);
    },

    toggleNodeVisibility: (nodeId) => {
      const next = get().commandManager.execute('Alternar visibilidade', (draft) => {
        const n = draft.nodes[nodeId];
        if (n) n.visible = !n.visible;
      });
      commitDoc(next);
    },

    toggleNodeLock: (nodeId) => {
      const next = get().commandManager.execute('Alternar bloqueio', (draft) => {
        const n = draft.nodes[nodeId];
        if (n) n.locked = !n.locked;
      });
      commitDoc(next);
    },

    toggleNodeSizeLock: (nodeId) => {
      const state = get();
      const targetIds = nodeId ? [nodeId] : state.selectedNodeIds;
      const validIds = targetIds.filter((id) => {
        const n = state.doc.nodes[id];
        return Boolean(n && n.type !== 'connector');
      });
      if (validIds.length === 0) return;
      const firstNode = state.doc.nodes[validIds[0]!];
      const nextLocked = !(firstNode && firstNode.sizeLocked);
      const next = state.commandManager.execute(
        nextLocked ? 'Travar tamanho' : 'Destravar tamanho',
        (draft) => {
          for (const id of validIds) {
            const n = draft.nodes[id];
            if (n && n.type !== 'connector') {
              n.sizeLocked = nextLocked;
            }
          }
        }
      );
      const isEn = isEnglishLocale();
      commitDoc(next, {
        statusMessage: nextLocked
          ? isEn
            ? 'Size locked (object can still move without resizing).'
            : 'Tamanho travado (você pode mover sem alterar o tamanho).'
          : isEn
            ? 'Size unlocked.'
            : 'Tamanho destravado.'
      });
    },

    moveNodeOrder: (nodeId, direction) => {
      const next = get().commandManager.execute('Reordenar camada', (draft) => {
        const idx = draft.nodeOrder.indexOf(nodeId);
        if (idx === -1) return;
        const arr = [...draft.nodeOrder];
        arr.splice(idx, 1);
        if (direction === 'front') arr.push(nodeId);
        else if (direction === 'back') arr.unshift(nodeId);
        else if (direction === 'up') arr.splice(Math.min(arr.length, idx + 1), 0, nodeId);
        else arr.splice(Math.max(0, idx - 1), 0, nodeId);
        draft.nodeOrder = arr;
      });
      commitDoc(next);
    },

    reorderLayer: (draggedId, targetId, placeAbove) => {
      if (draggedId === targetId) return;
      const next = get().commandManager.execute('Arrastar camada', (draft) => {
        const fromIdx = draft.nodeOrder.indexOf(draggedId);
        const rawTargetIdx = draft.nodeOrder.indexOf(targetId);
        if (fromIdx === -1 || rawTargetIdx === -1) return;
        const arr = [...draft.nodeOrder];
        arr.splice(fromIdx, 1);
        const targetIdx = arr.indexOf(targetId);
        if (targetIdx === -1) return;
        // Layers UI renders reversed (end of nodeOrder = top layer).
        // placeAbove => higher z-index => after targetIdx.
        const insertAt = placeAbove ? targetIdx + 1 : targetIdx;
        arr.splice(insertAt, 0, draggedId);
        draft.nodeOrder = arr;
      });
      commitDoc(next);
    },

    insertProtocolFlowchart: (opts) => {
      const doc = get().commandManager.getState();
      const boardW = toCssPx(doc.document.width, doc.document.unit);
      const boardH = toCssPx(doc.document.height, doc.document.unit);
      const count = Math.max(1, opts.steps.length);
      const gapX = opts.layout === 'horizontal' && count >= 5 ? 18 : 26;
      const gapY = 26;
      const boxH = opts.showSubtitles ? 54 : 38;
      const maxCols =
        opts.layout === 'vertical'
          ? 1
          : opts.layout === 'horizontal'
          ? count
          : Math.max(2, Math.min(Math.ceil(count / 2), count));
      const usableW = Math.max(240, boardW - 44);
      const idealBoxW =
        opts.layout === 'vertical'
          ? Math.min(240, usableW)
          : Math.max(82, Math.min(138, Math.floor((usableW - gapX * (maxCols - 1)) / maxCols)));
      const rows = Math.ceil(count / maxCols);
      const totalW = maxCols * idealBoxW + (maxCols - 1) * gapX;
      const totalH = rows * boxH + (rows - 1) * gapY;
      const originX = Math.max(16, Math.round((boardW - totalW) / 2));
      const originY = Math.max(18, Math.round((boardH - totalH) / 2));

      const { nodes } = buildProtocolFlowchartNodes({
        steps: opts.steps,
        layout: opts.layout,
        theme: opts.theme,
        numbered: opts.numbered,
        showSubtitles: opts.showSubtitles,
        boxWidth: idealBoxW,
        boxHeight: boxH,
        gapX,
        gapY,
        originX,
        originY,
        maxCols
      });
      if (nodes.length === 0) return;

      let insertedIds: string[] = [];
      const next = get().commandManager.execute('Gerar fluxograma de protocolo', (draft) => {
        insertedIds = appendFlowNodesToDraft(draft, nodes);
      });
      commitDoc(next, {
        selectedNodeId: insertedIds[0] ?? null,
        selectedNodeIds: insertedIds,
        tool: 'select',
        statusMessage: isEnglishLocale()
          ? `Protocol flowchart generated (${opts.steps.length} steps + magnetic arrows).`
          : `Fluxograma gerado (${opts.steps.length} etapas + setas magnéticas editáveis).`
      });
    },

    duplicateSelected: () => {
      const ids = get().selectedNodeIds;
      if (ids.length === 0) return;
      const newIds: string[] = [];
      const next = get().commandManager.execute('Duplicar seleção', (draft) => {
        const uid = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        for (const oldId of ids) {
          const orig = draft.nodes[oldId];
          if (!orig) continue;
          const copy: SceneNode = JSON.parse(JSON.stringify(orig)) as SceneNode;
          const nid = `${orig.type}_${uid}_${newIds.length}`;
          copy.id = nid;
          copy.x += 18;
          copy.y += 18;
          if (copy.type === 'connector') {
            copy.sourceAnchor.nodeId = null;
            copy.sourceAnchor.x += 18;
            copy.sourceAnchor.y += 18;
            copy.targetAnchor.nodeId = null;
            copy.targetAnchor.x += 18;
            copy.targetAnchor.y += 18;
          } else if (copy.type === 'pathBrush') {
            copy.points = copy.points.map((p) => ({ x: p.x + 18, y: p.y + 18 }));
          }
          draft.nodes[nid] = copy;
          draft.nodeOrder.push(nid);
          newIds.push(nid);
        }
      });
      commitDoc(next, { selectedNodeId: newIds[newIds.length - 1] ?? null, selectedNodeIds: newIds });
    },

    alignSelected: (mode) => {
      const ids = get().selectedNodeIds;
      if (ids.length < 2) return;
      const next = get().commandManager.execute('Alinhar elementos', (draft) => {
        alignNodes(draft, ids, mode);
        syncAnchoredConnectors(draft, new Set(ids));
      });
      commitDoc(next);
    },

    distributeSelected: (axis) => {
      const ids = get().selectedNodeIds;
      if (ids.length < 3) return;
      const next = get().commandManager.execute(
        axis === 'horizontal' ? 'Distribuir horizontalmente' : 'Distribuir verticalmente',
        (draft) => {
          distributeNodes(draft, ids, axis);
          syncAnchoredConnectors(draft, new Set(ids));
        }
      );
      commitDoc(next);
    },

    scaleSelected: (rawFactor) => {
      const factor = Math.max(0.25, Math.min(4, rawFactor));
      if (Math.abs(factor - 1) < 1e-4) return 0;
      const ids = get().selectedNodeIds;
      if (ids.length === 0) return 0;

      let scaledCount = 0;
      const next = get().commandManager.execute(
        factor > 1 ? 'Expandir seleção' : 'Diminuir seleção',
        (draft) => {
          const idSet = new Set(ids);
          const targets = ids
            .map((id) => draft.nodes[id])
            .filter(
              (n): n is SceneNode =>
                Boolean(
                  n &&
                    n.visible &&
                    !n.locked &&
                    !n.sizeLocked &&
                    n.type !== 'connector' &&
                    (!n.parentId || !idSet.has(n.parentId))
                )
            );
          if (targets.length === 0) return;

          // Compute shared bounding-box center so spacing & proportions scale together cleanly
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          for (const n of targets) {
            minX = Math.min(minX, n.x);
            minY = Math.min(minY, n.y);
            maxX = Math.max(maxX, n.x + n.width);
            maxY = Math.max(maxY, n.y + n.height);
          }
          const cx = (minX + maxX) / 2;
          const cy = (minY + maxY) / 2;

          const touched = new Set<string>();
          for (const n of targets) {
            n.x = Math.round((cx + (n.x - cx) * factor) * 10) / 10;
            n.y = Math.round((cy + (n.y - cy) * factor) * 10) / 10;
            n.width = Math.max(8, Math.round(n.width * factor * 10) / 10);
            n.height = Math.max(8, Math.round(n.height * factor * 10) / 10);
            if (n.type === 'text') {
              n.fontSizePt = Math.max(3, Math.min(200, Math.round(n.fontSizePt * factor * 10) / 10));
            } else if (n.type === 'shape') {
              n.cornerRadius = Math.max(0, Math.round(n.cornerRadius * factor * 10) / 10);
            } else if (n.type === 'pathBrush') {
              n.points = n.points.map((pt) => ({
                x: Math.round((cx + (pt.x - cx) * factor) * 10) / 10,
                y: Math.round((cy + (pt.y - cy) * factor) * 10) / 10
              }));
              n.spacing = Math.max(2, Math.round(n.spacing * factor * 10) / 10);
            }
            touched.add(n.id);
            scaledCount += 1;
          }

          // Scale free/unanchored connectors & control points when selected alongside the group
          for (const id of ids) {
            const c = draft.nodes[id];
            if (!c || c.type !== 'connector' || !c.visible || c.locked) continue;
            if (!c.sourceAnchor.nodeId) {
              c.sourceAnchor.x = Math.round((cx + (c.sourceAnchor.x - cx) * factor) * 10) / 10;
              c.sourceAnchor.y = Math.round((cy + (c.sourceAnchor.y - cy) * factor) * 10) / 10;
            }
            if (!c.targetAnchor.nodeId) {
              c.targetAnchor.x = Math.round((cx + (c.targetAnchor.x - cx) * factor) * 10) / 10;
              c.targetAnchor.y = Math.round((cy + (c.targetAnchor.y - cy) * factor) * 10) / 10;
            }
            if (
              c.controlPoints.length > 0 &&
              (!c.sourceAnchor.nodeId || idSet.has(c.sourceAnchor.nodeId)) &&
              (!c.targetAnchor.nodeId || idSet.has(c.targetAnchor.nodeId))
            ) {
              c.controlPoints = c.controlPoints.map((pt) => ({
                x: Math.round((cx + (pt.x - cx) * factor) * 10) / 10,
                y: Math.round((cy + (pt.y - cy) * factor) * 10) / 10
              }));
            }
            recomputeConnectorBounds(c);
          }

          // Keep EVERY anchored arrow glued to its updated ports / custom anchors
          syncAnchoredConnectors(draft, touched);
        }
      );

      if (scaledCount > 0) {
        const pct = Math.round((factor - 1) * 100);
        const en = isEnglishLocale();
        commitDoc(next, {
          statusMessage: en
            ? `Scaled ${scaledCount} item(s) (${pct > 0 ? `+${pct}` : pct}% · Ctrl+Z undoes).`
            : `${scaledCount} item(ns) redimensionado(s) (${pct > 0 ? `+${pct}` : pct}% · Ctrl+Z desfaz).`
        });
      }
      return scaledCount;
    },

    groupSelected: () => {
      const ids = get().selectedNodeIds;
      if (ids.length < 2) return;
      let gid: string | null = null;
      const next = get().commandManager.execute('Agrupar elementos', (draft) => {
        gid = groupNodes(draft, ids);
      });
      if (gid) {
        commitDoc(next, { selectedNodeId: gid, selectedNodeIds: [gid], statusMessage: `Grupo criado com ${ids.length} elementos.` });
      }
    },

    ungroupSelected: () => {
      const id = get().selectedNodeId;
      if (!id) return;
      let restored: string[] = [];
      const next = get().commandManager.execute('Desagrupar', (draft) => {
        restored = ungroupNode(draft, id);
      });
      if (restored.length > 0) {
        commitDoc(next, { selectedNodeId: restored[0] ?? null, selectedNodeIds: restored });
      }
    },

    loadCollisionScene: async () => {
      set({ loadingScene: true, mode: 'collision', statusMessage: 'Carregando Cena B (Colisão grad1/.st0 & Recoloração)…' });
      const t0 = performance.now();
      try {
        const res = await fetch(apiUrl('/api/catalog/search?source=adversarial-fixture&limit=10'));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { items: CatalogItem[] };
        const alpha = data.items.find((i) => i.id === 'fixture_conflict_alpha');
        const beta = data.items.find((i) => i.id === 'fixture_conflict_beta');
        if (!alpha || !beta) throw new Error('Fixtures adversariais não encontradas no banco.');

        const [svgA, svgB] = await Promise.all([
          get().fetchNormalizedSvg(alpha),
          get().fetchNormalizedSvg(beta)
        ]);

        const next = createEmptyDocument({
          title: 'Cena B — Colisão SVG & Recoloração',
          unit: 'mm',
          width: 180,
          height: 110,
          dpi: 300,
          backgroundColor: '#ffffff'
        });

        const boardW = toCssPx(180, 'mm');
        const boardH = toCssPx(110, 'mm');
        next.panels = [
          { id: 'panel_a', label: 'A', x: 18, y: 18, width: (boardW - 54) / 2, height: boardH - 36, locked: true, backgroundColor: '#f8fafc' },
          { id: 'panel_b', label: 'B', x: 36 + (boardW - 54) / 2, y: 18, width: (boardW - 54) / 2, height: boardH - 36, locked: true, backgroundColor: '#f8fafc' }
        ];

        next.assetsManifest[alpha.id] = {
          assetId: alpha.id, hash: alpha.hash, title: alpha.titleEn,
          source: alpha.source, author: alpha.author, license: alpha.license,
          sourceUrl: alpha.sourceUrl, shareAlike: alpha.shareAlike
        };
        next.assetsManifest[beta.id] = {
          assetId: beta.id, hash: beta.hash, title: beta.titleEn,
          source: beta.source, author: beta.author, license: beta.license,
          sourceUrl: beta.sourceUrl, shareAlike: beta.shareAlike
        };

        next.nodes['shape_frame'] = {
          id: 'shape_frame', name: 'Fundo Destaque', type: 'shape', shapeKind: 'roundedRect',
          parentId: null, x: 42, y: 64, width: 266, height: 162, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          fill: '#ffffff', stroke: '#cbd5e1', strokeWidth: 1.5, strokeStyle: 'dashed', cornerRadius: 10
        };
        next.nodes['alpha_orig'] = {
          id: 'alpha_orig', name: 'Alfa Original (grad1)', type: 'icon', assetId: alpha.id,
          parentId: null, x: 56, y: 88, width: 112, height: 112, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          sourceViewBox: alpha.viewBox ?? { x: 0, y: 0, width: 120, height: 120 },
          colorOverrides: {}, preserveAspectRatio: 'xMidYMid meet'
        };
        next.nodes['beta_orig'] = {
          id: 'beta_orig', name: 'Beta Original (grad1)', type: 'icon', assetId: beta.id,
          parentId: null, x: 182, y: 88, width: 112, height: 112, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          sourceViewBox: beta.viewBox ?? { x: 0, y: 0, width: 120, height: 120 },
          colorOverrides: {}, preserveAspectRatio: 'xMidYMid meet'
        };
        next.nodes['alpha_recolor'] = {
          id: 'alpha_recolor', name: 'Alfa Recolorido (#dc2626)', type: 'icon', assetId: alpha.id,
          parentId: null, x: 376, y: 88, width: 112, height: 112, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          sourceViewBox: alpha.viewBox ?? { x: 0, y: 0, width: 120, height: 120 },
          colorOverrides: { '#2563eb': '#dc2626', '#93c5fd': '#fecaca', '#1e3a8a': '#7f1d1d' },
          preserveAspectRatio: 'xMidYMid meet'
        };
        next.nodes['beta_recolor'] = {
          id: 'beta_recolor', name: 'Beta Recolorido (#7c3aed)', type: 'icon', assetId: beta.id,
          parentId: null, x: 506, y: 88, width: 112, height: 112, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          sourceViewBox: beta.viewBox ?? { x: 0, y: 0, width: 120, height: 120 },
          colorOverrides: { '#059669': '#7c3aed', '#10b981': '#8b5cf6', '#a7f3d0': '#ddd6fe', '#064e3b': '#4c1d95' },
          preserveAspectRatio: 'xMidYMid meet'
        };
        next.nodes['title_a'] = {
          id: 'title_a', name: 'Legenda A', type: 'text', parentId: null,
          x: 42, y: 248, width: 266, height: 50, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          text: 'Originais com id="grad1" e .st0\nReação: H_{2}O → H^{+} + OH^{-}',
          fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
          fontSizePt: 9, fontWeight: 'normal', fontStyle: 'normal', fill: '#1e293b', textAlign: 'center', lineHeight: 1.35
        };
        next.nodes['title_b'] = {
          id: 'title_b', name: 'Legenda B', type: 'text', parentId: null,
          x: 376, y: 248, width: 252, height: 50, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          text: 'Recoloridos independentemente\nZero colisão no Canvas e no SVG exportado',
          fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
          fontSizePt: 9, fontWeight: 'bold', fontStyle: 'normal', fill: '#0f172a', textAlign: 'center', lineHeight: 1.35
        };
        next.nodes['conn_demo'] = {
          id: 'conn_demo', name: 'Seta A→B', type: 'connector', parentId: null,
          x: 300, y: 120, width: 76, height: 30, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          sourceAnchor: { nodeId: null, side: 'right', relX: 1, relY: 0.5, x: 300, y: 144 },
          targetAnchor: { nodeId: null, side: 'left', relX: 0, relY: 0.5, x: 372, y: 144 },
          curveStyle: 'straight', stroke: '#0b6e66', strokeWidth: 2, strokeStyle: 'solid',
          startMarker: 'none', endMarker: 'arrow', controlPoints: []
        };
        next.nodes['small_note'] = {
          id: 'small_note', name: 'Nota 5.5pt', type: 'text', parentId: null,
          x: 376, y: 334, width: 252, height: 24, rotation: 0, scaleX: 1, scaleY: 1,
          flipX: false, flipY: false, visible: true, locked: false, opacity: 1,
          text: 'Texto 5.5 pt — dispara alerta editorial (< 6 pt)',
          fontFamily: 'Segoe UI, Liberation Sans, Arial, sans-serif',
          fontSizePt: 5.5, fontWeight: 'normal', fontStyle: 'italic', fill: '#64748b', textAlign: 'center', lineHeight: 1.2
        };

        next.nodeOrder = [
          'shape_frame', 'alpha_orig', 'beta_orig', 'alpha_recolor',
          'beta_recolor', 'conn_demo', 'title_a', 'title_b', 'small_note'
        ];

        get().commandManager.reset(next);
        set((s) => ({
          doc: get().commandManager.getState(),
          history: get().commandManager.getHistoryInfo(),
          svgAssets: { ...s.svgAssets, [alpha.id]: svgA, [beta.id]: svgB },
          selectedNodeId: 'alpha_recolor',
          selectedNodeIds: ['alpha_recolor'],
          camera: { x: 40, y: 36, zoom: 1.05 },
          loadingScene: false,
          metrics: { ...s.metrics, lastLoadMs: Math.round(performance.now() - t0) },
          statusMessage: 'Cena B carregada: teste recoloração, setas, texto científico e exportação.'
        }));
      } catch (err) {
        set({ loadingScene: false, statusMessage: `Erro ao carregar Cena B: ${String(err)}` });
      }
    },

    loadBenchmarkScene: async (count = 500) => {
      set({
        loadingScene: true,
        mode: 'benchmark',
        statusMessage: `Carregando ${count} SVGs reais do banco SQLite FTS5…`
      });
      const t0 = performance.now();
      try {
        const res = await fetch(apiUrl(`/api/catalog/search?onlyCached=true&limit=${count}`));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { items: CatalogItem[]; total: number };
        const pool = data.items.filter((it) => it.format === 'svg');
        if (pool.length === 0) throw new Error('Nenhum SVG em cache encontrado no banco.');

        const loadedSvgs: Record<string, string> = { ...get().svgAssets };
        const loadedColors: Record<string, string[]> = { ...get().extractedColorsByAsset };
        const missingIds = pool.filter((it) => !loadedSvgs[it.id]).map((it) => it.id);
        const CHUNK_SIZE = 50;

        for (let i = 0; i < missingIds.length; i += CHUNK_SIZE) {
          const chunkIds = missingIds.slice(i, i + CHUNK_SIZE);
          set({
            statusMessage: `Carregando SVGs normalizados (${Math.min(i + chunkIds.length, missingIds.length)}/${missingIds.length})…`
          });
          const batchRes = await fetch(apiUrl('/api/catalog/assets/batch-svg'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: chunkIds })
          });
          if (!batchRes.ok) throw new Error(`Falha ao carregar lote SVG (HTTP ${batchRes.status})`);
          const batchData = (await batchRes.json()) as { svgs: Record<string, string> };
          for (const id of chunkIds) {
            const raw = batchData.svgs[id];
            if (!raw) continue;
            loadedSvgs[id] = sanitizeSvgClient(raw);
            const meta = pool.find((p) => p.id === id);
            if (meta) loadedColors[id] = meta.extractedColors;
          }
        }

        const usable = pool.filter((it) => Boolean(loadedSvgs[it.id]));
        const cols = 25;
        const cellSize = 68;
        const gap = 16;
        const rows = Math.ceil(count / cols);
        const boardW = cols * (cellSize + gap) + gap;
        const boardH = rows * (cellSize + gap) + gap;

        const next = createEmptyDocument({
          title: `Benchmark — ${count} ícones SVG reais (${usable.length} únicos)`,
          unit: 'px',
          width: boardW,
          height: boardH,
          dpi: 300,
          backgroundColor: '#ffffff'
        });

        for (let i = 0; i < count; i++) {
          const asset = usable[i % usable.length]!;
          const col = i % cols;
          const row = Math.floor(i / cols);
          const nodeId = `bench_${i}`;
          next.nodes[nodeId] = {
            id: nodeId,
            name: `${asset.titleEn} #${i + 1}`,
            type: 'icon',
            assetId: asset.id,
            parentId: null,
            x: gap + col * (cellSize + gap),
            y: gap + row * (cellSize + gap),
            width: cellSize,
            height: cellSize,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            flipX: false,
            flipY: false,
            visible: true,
            locked: false,
            opacity: 1,
            sourceViewBox: asset.viewBox ?? { x: 0, y: 0, width: 100, height: 100 },
            colorOverrides: {},
            preserveAspectRatio: 'xMidYMid meet'
          };
          next.nodeOrder.push(nodeId);
          next.assetsManifest[asset.id] = {
            assetId: asset.id, hash: asset.hash, title: asset.titleEn,
            source: asset.source, author: asset.author, license: asset.license,
            sourceUrl: asset.sourceUrl, shareAlike: asset.shareAlike
          };
        }

        get().commandManager.reset(next);
        const loadMs = Math.round(performance.now() - t0);
        set({
          doc: get().commandManager.getState(),
          history: get().commandManager.getHistoryInfo(),
          svgAssets: loadedSvgs,
          extractedColorsByAsset: loadedColors,
          selectedNodeId: null,
          selectedNodeIds: [],
          camera: { x: 24, y: 24, zoom: 0.42 },
          loadingScene: false,
          metrics: { ...get().metrics, totalNodes: count, lastLoadMs: loadMs },
          statusMessage: `Benchmark carregado: ${count} instâncias (${usable.length} SVGs reais únicos) em ${loadMs} ms.`
        });
      } catch (err) {
        set({ loadingScene: false, statusMessage: `Erro no benchmark: ${String(err)}` });
      }
    },

    beginDrag: (nodeId) => {
      get().commandManager.beginTransaction(`Mover ${nodeId}`);
    },

    dragTo: (nodeId, x, y) => {
      const next = get().commandManager.updateTransaction((draft) => {
        const node = draft.nodes[nodeId];
        if (!node || node.locked) return;
        const dx = Math.round(x * 10) / 10 - node.x;
        const dy = Math.round(y * 10) / 10 - node.y;
        node.x = Math.round(x * 10) / 10;
        node.y = Math.round(y * 10) / 10;
        if (node.type === 'connector') {
          node.sourceAnchor.nodeId = null;
          node.sourceAnchor.x += dx;
          node.sourceAnchor.y += dy;
          node.targetAnchor.nodeId = null;
          node.targetAnchor.x += dx;
          node.targetAnchor.y += dy;
          node.controlPoints = node.controlPoints.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        } else if (node.type === 'pathBrush') {
          node.points = node.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
        }
        const movedIds = new Set<string>([nodeId]);
        // Move children if dragging a group
        if (node.type === 'group') {
          for (const cid of node.childIds) {
            const ch = draft.nodes[cid];
            if (ch && !ch.locked) {
              ch.x += dx;
              ch.y += dy;
              if (ch.type === 'pathBrush') {
                ch.points = ch.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
              }
              movedIds.add(cid);
            }
          }
        }
        syncAnchoredConnectors(draft, movedIds);
      });
      set({ doc: next, history: get().commandManager.getHistoryInfo() });
    },

    dragSelectionBy: (starts, dx, dy) => {
      const next = get().commandManager.updateTransaction((draft) => {
        const movedIds = new Set<string>();
        const rDx = Math.round(dx * 10) / 10;
        const rDy = Math.round(dy * 10) / 10;
        for (const [id, st] of Object.entries(starts)) {
          const node = draft.nodes[id];
          if (!node || node.locked) continue;
          node.x = Math.round((st.x + rDx) * 10) / 10;
          node.y = Math.round((st.y + rDy) * 10) / 10;
          if (node.type === 'connector') {
            node.sourceAnchor.nodeId = null;
            node.targetAnchor.nodeId = null;
            if (st.sx !== undefined) node.sourceAnchor.x = Math.round((st.sx + rDx) * 10) / 10;
            if (st.sy !== undefined) node.sourceAnchor.y = Math.round((st.sy + rDy) * 10) / 10;
            if (st.tx !== undefined) node.targetAnchor.x = Math.round((st.tx + rDx) * 10) / 10;
            if (st.ty !== undefined) node.targetAnchor.y = Math.round((st.ty + rDy) * 10) / 10;
            if (st.cps) node.controlPoints = st.cps.map((p) => ({ x: p.x + rDx, y: p.y + rDy }));
          } else if (node.type === 'pathBrush' && st.points) {
            node.points = st.points.map((p) => ({ x: p.x + rDx, y: p.y + rDy }));
          }
          movedIds.add(id);
          if (node.type === 'group') {
            for (const cid of node.childIds) {
              const ch = draft.nodes[cid];
              const cst = starts[cid];
              if (ch && !ch.locked && !cst) {
                ch.x += rDx;
                ch.y += rDy;
                movedIds.add(cid);
              }
            }
          }
        }
        syncAnchoredConnectors(draft, movedIds);
      });
      set({ doc: next, history: get().commandManager.getHistoryInfo() });
    },

    resizeTo: (nodeId, x, y, width, height) => {
      const next = get().commandManager.updateTransaction((draft) => {
        const node = draft.nodes[nodeId];
        if (!node || node.locked || node.sizeLocked || node.type === 'connector') return;
        node.x = Math.round(x * 10) / 10;
        node.y = Math.round(y * 10) / 10;
        node.width = Math.max(16, Math.round(width * 10) / 10);
        node.height =
          node.type === 'text'
            ? Math.max(estimateTextBoxHeight(node), Math.round(height * 10) / 10)
            : Math.max(12, Math.round(height * 10) / 10);
        syncAnchoredConnectors(draft, new Set([nodeId]));
      });
      set({ doc: next, history: get().commandManager.getHistoryInfo() });
    },

    endDrag: () => {
      const next = get().commandManager.commitTransaction();
      commitDoc(next, { snapGuides: [] });
    },

    scaleSelectionFromSnapshot: (starts, rawFactor, anchorX, anchorY) => {
      const factor = Math.max(0.15, Math.min(6, rawFactor));
      const next = get().commandManager.updateTransaction((draft) => {
        const touched = new Set<string>();
        for (const [id, st] of Object.entries(starts)) {
          const n = draft.nodes[id];
          if (!n || !n.visible || n.locked) continue;
          if (n.type === 'connector') {
            if (st.freeSrc && st.sx !== undefined && st.sy !== undefined) {
              n.sourceAnchor.x = Math.round((anchorX + (st.sx - anchorX) * factor) * 10) / 10;
              n.sourceAnchor.y = Math.round((anchorY + (st.sy - anchorY) * factor) * 10) / 10;
            }
            if (st.freeTgt && st.tx !== undefined && st.ty !== undefined) {
              n.targetAnchor.x = Math.round((anchorX + (st.tx - anchorX) * factor) * 10) / 10;
              n.targetAnchor.y = Math.round((anchorY + (st.ty - anchorY) * factor) * 10) / 10;
            }
            if (st.scaleCtrl && st.cps && st.cps.length > 0) {
              n.controlPoints = st.cps.map((pt) => ({
                x: Math.round((anchorX + (pt.x - anchorX) * factor) * 10) / 10,
                y: Math.round((anchorY + (pt.y - anchorY) * factor) * 10) / 10
              }));
            }
            recomputeConnectorBounds(n);
            continue;
          }
          if (n.sizeLocked) continue;
          n.x = Math.round((anchorX + (st.x - anchorX) * factor) * 10) / 10;
          n.y = Math.round((anchorY + (st.y - anchorY) * factor) * 10) / 10;
          n.width = Math.max(8, Math.round(st.width * factor * 10) / 10);
          n.height = Math.max(8, Math.round(st.height * factor * 10) / 10);
          if (n.type === 'text' && st.fontSizePt !== undefined) {
            n.fontSizePt = Math.max(3, Math.min(200, Math.round(st.fontSizePt * factor * 10) / 10));
          } else if (n.type === 'shape' && st.cornerRadius !== undefined) {
            n.cornerRadius = Math.max(0, Math.round(st.cornerRadius * factor * 10) / 10);
          } else if (n.type === 'pathBrush' && st.points) {
            n.points = st.points.map((pt) => ({
              x: Math.round((anchorX + (pt.x - anchorX) * factor) * 10) / 10,
              y: Math.round((anchorY + (pt.y - anchorY) * factor) * 10) / 10
            }));
            if (st.spacing !== undefined) n.spacing = Math.max(2, Math.round(st.spacing * factor * 10) / 10);
          }
          touched.add(id);
        }
        if (touched.size > 0) {
          syncAnchoredConnectors(draft, touched);
        }
      });
      set({ doc: next, history: get().commandManager.getHistoryInfo() });
    },

    insertNodeIntoConnector: (connId, nodeId) => {
      let ok = false;
      const updated = get().commandManager.updateTransaction((draft) => {
        ok = splitConnectorWithNode(draft, connId, nodeId);
      });
      const committed = get().commandManager.commitTransaction();
      if (ok) {
        commitDoc(committed, {
          snapGuides: [],
          statusMessage: 'Elemento inserido no fluxo (Ctrl+Z desfaz em 1 passo).'
        });
      } else {
        commitDoc(updated, { snapGuides: [] });
      }
      return ok;
    },

    unlinkNodeConnectors: (nodeId) => {
      let mode: 'reconnected' | 'detached' | 'none' = 'none';
      const next = get().commandManager.execute('Desvincular setas do elemento', (draft) => {
        mode = bypassAndUnlinkNode(draft, nodeId);
      });
      if (mode === 'none') return 'none';
      const en = isEnglishLocale();
      commitDoc(next, {
        statusMessage:
          mode === 'reconnected'
            ? en
              ? 'Unlinked from flow (A → C reconnected · Ctrl+Z undoes).'
              : 'Desvinculado do fluxo (A → C reconectado · Ctrl+Z desfaz).'
            : en
              ? 'Unlinked from flow (Ctrl+Z undoes).'
              : 'Desvinculado do fluxo (Ctrl+Z desfaz).'
      });
      return mode;
    },

    setIconColorOverride: (nodeId, originalHex, replacementHex) => {
      const next = get().commandManager.execute('Recolorir ícone', (draft) => {
        const node = draft.nodes[nodeId];
        if (node && node.type === 'icon') {
          node.colorOverrides[originalHex] = replacementHex;
        }
      });
      commitDoc(next);
    },

    setIconColorOverridesBatch: (nodeId, overrides) => {
      const next = get().commandManager.execute('Aplicar paleta acessível', (draft) => {
        const node = draft.nodes[nodeId];
        if (node && node.type === 'icon') {
          node.colorOverrides = { ...node.colorOverrides, ...overrides };
        }
      });
      commitDoc(next);
    },

    resetIconColors: (nodeId) => {
      const next = get().commandManager.execute('Restaurar cores', (draft) => {
        const node = draft.nodes[nodeId];
        if (node && node.type === 'icon') node.colorOverrides = {};
      });
      commitDoc(next);
    },

    updateTextFontSizePt: (nodeId, fontSizePt) => {
      const next = get().commandManager.execute('Ajustar fonte', (draft) => {
        const node = draft.nodes[nodeId];
        if (node && node.type === 'text') {
          node.fontSizePt = Math.max(2, Math.min(96, Math.round(fontSizePt * 2) / 2));
          if (!node.sizeLocked) {
            node.height = estimateTextBoxHeight(node);
            syncAnchoredConnectors(draft, new Set([nodeId]));
          }
        }
      });
      commitDoc(next);
    },

    deleteSelected: () => {
      const ids = get().selectedNodeIds;
      if (ids.length === 0) return;
      const next = get().commandManager.execute('Excluir elemento(s)', (draft) => {
        detachDeletedNodeAnchors(draft, new Set(ids));
        for (const id of ids) {
          delete draft.nodes[id];
        }
        draft.nodeOrder = draft.nodeOrder.filter((id) => !ids.includes(id));
        pruneUnusedAssets(draft);
      });
      commitDoc(next, { selectedNodeId: null, selectedNodeIds: [] });
    },

    undo: () => {
      const next = get().commandManager.undo();
      commitDoc(next);
    },

    redo: () => {
      const next = get().commandManager.redo();
      commitDoc(next);
    }
  };
});
