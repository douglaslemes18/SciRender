import { create } from 'zustand';
import {
  alignNodes,
  applyJournalPreset,
  applyPanelTemplate,
  CommandManager,
  computePathBrushBounds,
  createEmptyDocument,
  detachDeletedNodeAnchors,
  duplicatePanelStage,
  groupNodes,
  parseScientificRuns,
  PATH_BRUSH_DEFAULTS,
  pruneUnusedAssets,
  ptToCssPx,
  recomputeConnectorBounds,
  syncAnchoredConnectors,
  toCssPx,
  ungroupNode,
  type AlignMode,
  type Annotation,
  type CameraState,
  type CatalogItem,
  type ConnectorAnchor,
  type ConnectorNode,
  type CvdMode,
  type HistoryInfo,
  type IconNode,
  type PanelTemplateId,
  type PathBrushKind,
  type PathBrushNode,
  type PhysicalUnit,
  type Point2D,
  type ScaleBarNode,
  type SceneGraph,
  type SceneNode,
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
import { sanitizeSvgClient } from '../lib/sanitize-svg.js';
import { loadStaticSources, searchStaticCatalog } from '../lib/static-catalog.js';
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
  const avgCharW = fontSizePx * (node.fontWeight === 'bold' ? 0.58 : 0.54);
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

function isEnglishLocale(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('scirender-lang-v1') === 'en';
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
  camera: CameraState;
  mode: ScenePresetMode;
  enableCache: boolean;
  enableCulling: boolean;
  showRulers: boolean;
  snapEnabled: boolean;
  snapGuides: SnapGuide[];
  tool: EditorTool;
  activeBrushKind: PathBrushKind;
  cvdMode: CvdMode;
  catalogItems: CatalogItem[];
  catalogTotal: number;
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
  setActiveBrushKind: (kind: PathBrushKind) => void;
  setCvdMode: (mode: CvdMode) => void;
  selectNode: (id: string | null, additive?: boolean) => void;
  setActiveEndpoint: (ep: { connId: string; end: 'source' | 'target' } | null) => void;
  nudgeSelection: (dx: number, dy: number) => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  setSnapGuides: (guides: SnapGuide[]) => void;
  setEnableCache: (enabled: boolean) => void;
  setEnableCulling: (enabled: boolean) => void;
  setShowRulers: (show: boolean) => void;
  setSnapEnabled: (enabled: boolean) => void;
  updateMetrics: (partial: Partial<PerfMetrics>) => void;
  bumpBitmapVersion: () => void;
  setStatus: (msg: string | null) => void;

  hydrateWorkspace: () => Promise<void>;
  scheduleAutoSave: () => void;
  flushAutoSave: () => Promise<void>;
  resetNewDocument: () => Promise<void>;
  loadScifigDocument: (doc: SceneGraph) => void;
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
  loadingMoreCatalog: boolean;
  fetchNormalizedSvg: (asset: CatalogItem) => Promise<string>;
  addIconToCanvas: (asset: CatalogItem, dropX?: number, dropY?: number) => Promise<void>;
  addUserUpload: (upload: ProcessedUserUpload, opts?: { originalDataUrl?: string; skipSaveLibrary?: boolean }) => void;
  insertSavedUserUpload: (record: SavedUserUploadRecord) => void;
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
  closeBgEditor: () => void;
  keepOriginalFromBgEditor: () => void;
  applyBgEditorResult: (transparentPngDataUrl: string, width: number, height: number, originalDataUrl: string) => void;

  applyJournalPresetAction: (presetId: string) => void;
  applyPanelTemplateAction: (templateId: PanelTemplateId) => void;
  duplicatePanelAction: (panelId: string) => void;
  deletePanelAction: (panelId: string) => void;

  addShape: (kind: ShapeKind, x?: number, y?: number) => void;
  addText: (initialText?: string, x?: number, y?: number) => void;
  addConnector: (curveStyle?: ConnectorNode['curveStyle'], endMarker?: ConnectorNode['endMarker']) => void;
  createConnectorBetween: (source: ConnectorAnchor, target: ConnectorAnchor, curveStyle?: ConnectorNode['curveStyle']) => void;
  attachConnectorEndpoint: (connId: string, end: 'source' | 'target', anchor: ConnectorAnchor, commit?: boolean) => void;
  addPathBrush: (kind: PathBrushKind, points: Point2D[], closed?: boolean) => void;
  addDemoPathBrush: (kind: PathBrushKind) => void;
  addScaleBar: () => void;

  updateNode: (nodeId: string, updater: (draftNode: SceneNode) => void, label?: string) => void;
  renameNode: (nodeId: string, name: string) => void;
  toggleNodeVisibility: (nodeId: string) => void;
  toggleNodeLock: (nodeId: string) => void;
  moveNodeOrder: (nodeId: string, direction: 'up' | 'down' | 'front' | 'back') => void;
  duplicateSelected: () => void;
  alignSelected: (mode: AlignMode) => void;
  groupSelected: () => void;
  ungroupSelected: () => void;

  loadCollisionScene: () => Promise<void>;
  loadBenchmarkScene: (count?: number) => Promise<void>;

  beginDrag: (nodeId: string) => void;
  dragTo: (nodeId: string, x: number, y: number) => void;
  resizeTo: (nodeId: string, x: number, y: number, width: number, height: number) => void;
  endDrag: () => void;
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
    camera: { x: 64, y: 44, zoom: 1 },
    mode: 'workspace',
    enableCache: true,
    enableCulling: true,
    showRulers: true,
    snapEnabled: true,
    snapGuides: [],
    tool: 'select',
    activeBrushKind: 'membrane',
    cvdMode: 'none',
    catalogItems: [],
    catalogTotal: 0,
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
    setCvdMode: (cvdMode) => set({ cvdMode }),
    setSnapGuides: (snapGuides) => set({ snapGuides }),
    setEnableCache: (enableCache) => set({ enableCache }),
    setEnableCulling: (enableCulling) => set({ enableCulling }),
    setShowRulers: (showRulers) => set({ showRulers }),
    setSnapEnabled: (snapEnabled) => set({ snapEnabled }),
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
      const { doc, svgAssets, activeProjectId } = get();
      try {
        const [savedAt] = await Promise.all([
          saveWorkspaceLocal(doc, svgAssets),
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
          get().commandManager.reset(saved.doc);
          const isEn = typeof localStorage !== 'undefined' && localStorage.getItem('scirender-lang-v1') === 'en';
          set((s) => ({
            doc: get().commandManager.getState(),
            history: get().commandManager.getHistoryInfo(),
            svgAssets: { ...s.svgAssets, ...saved.userSvgAssets },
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

    loadScifigDocument: (nextDoc) => {
      get().commandManager.reset(nextDoc);
      set({
        doc: get().commandManager.getState(),
        history: get().commandManager.getHistoryInfo(),
        selectedNodeId: null,
        selectedNodeIds: [],
        mode: 'workspace',
        camera: { x: 64, y: 44, zoom: 1 },
        statusMessage: `Arquivo "${nextDoc.document.title}.scifig" aberto com sucesso.`
      });
      get().scheduleAutoSave();
      // Fetch any catalog assets missing locally
      for (const id of nextDoc.nodeOrder) {
        const node = nextDoc.nodes[id];
        if (node && node.type === 'icon' && !get().svgAssets[node.assetId] && !node.assetId.startsWith('upload_')) {
          void fetch(apiUrl(`/api/catalog/assets/${encodeURIComponent(node.assetId)}/svg`))
            .then((r) => (r.ok ? r.text() : null))
            .then((txt) => {
              if (!txt) return;
              const clean = sanitizeSvgClient(txt);
              set((s) => ({ svgAssets: { ...s.svgAssets, [node.assetId]: clean } }));
              void cacheSvgLocal(node.assetId, clean);
            })
            .catch(() => {});
        }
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

      const res = await fetch(apiUrl(asset.svgUrl));
      if (!res.ok) throw new Error(`Falha ao buscar SVG (HTTP ${res.status})`);
      const sanitized = sanitizeSvgClient(await res.text());
      void cacheSvgLocal(asset.id, sanitized).catch(() => {});

      let colors = asset.extractedColors;
      if (colors.length === 0) {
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

    addIconToCanvas: async (asset, dropX, dropY) => {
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

        const next = get().commandManager.execute(`Adicionar ${asset.titleEn}`, (draft) => {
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
        });

        commitDoc(next, {
          selectedNodeId: id,
          selectedNodeIds: [id],
          statusMessage: `“${asset.titleEn}” inserido (${asset.license}).`
        });
      } catch (err) {
        set({ statusMessage: `Erro ao inserir ícone: ${String(err)}` });
      }
    },

    addUserUpload: (upload, opts) => {
      const doc = get().commandManager.getState();
      const firstPanel = doc.panels[0];
      const boardW = toCssPx(doc.document.width, doc.document.unit);
      const boardH = toCssPx(doc.document.height, doc.document.unit);
      const aspect = upload.viewBox.height > 0 ? upload.viewBox.width / upload.viewBox.height : 1;
      const baseSize = 110;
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
        const record: SavedUserUploadRecord = {
          assetId: upload.assetId,
          title: upload.title,
          svg: upload.svg,
          viewBox: upload.viewBox,
          extractedColors: upload.extractedColors,
          hash: upload.hash,
          kind: upload.assetId.startsWith('upload_img_') ? 'image' : 'svg',
          originalDataUrl: opts?.originalDataUrl,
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
        });
        commitDoc(next, {
          statusMessage: `Fundo de “${editor.title}” atualizado.`
        });
        state.bumpBitmapVersion();
      }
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

    deletePanelAction: (panelId) => {
      const next = get().commandManager.execute('Remover painel', (draft) => {
        draft.panels = draft.panels.filter((p) => p.id !== panelId);
      });
      commitDoc(next);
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
          updater(node);
          if (node.type === 'connector') {
            recomputeConnectorBounds(node);
          } else if (node.type === 'pathBrush') {
            const b = computePathBrushBounds(node.points, Math.max(18, node.spacing * 1.4));
            node.x = b.x;
            node.y = b.y;
            node.width = b.width;
            node.height = b.height;
          } else {
            if (node.type === 'text') {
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
          const trusted = batchRes.headers.get('X-SciFig-Sanitized') === '1';
          const batchData = (await batchRes.json()) as { svgs: Record<string, string> };
          for (const id of chunkIds) {
            const raw = batchData.svgs[id];
            if (!raw) continue;
            loadedSvgs[id] =
              trusted && !/<script\b|<foreignObject\b|\bon[a-z]+\s*=/i.test(raw)
                ? raw
                : sanitizeSvgClient(raw);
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

    resizeTo: (nodeId, x, y, width, height) => {
      const next = get().commandManager.updateTransaction((draft) => {
        const node = draft.nodes[nodeId];
        if (!node || node.locked || node.type === 'connector') return;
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
          node.height = estimateTextBoxHeight(node);
          syncAnchoredConnectors(draft, new Set([nodeId]));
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
