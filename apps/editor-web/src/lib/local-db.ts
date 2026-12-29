import { validateSceneGraph, type SceneGraph, type ViewBox } from '@scifig/editor-core';
import { sanitizeSvgClient } from './sanitize-svg.js';

function sanitizeSvgMap(raw: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string' && v.length > 0 && v.length <= 4 * 1024 * 1024) {
      out[k] = sanitizeSvgClient(v);
    }
  }
  return out;
}

const DB_NAME = 'scifig-local-v1';
const DB_VERSION = 4;
const STORE_WORKSPACE = 'workspace';
const STORE_SVG_CACHE = 'svg-cache';
const STORE_USER_UPLOADS = 'user-uploads';
const STORE_PROJECTS = 'projects';
const STORE_USER_TEMPLATES = 'user-templates';
const CURRENT_DOC_KEY = 'current-document';

export interface SavedUserTemplateRecord {
  id: string;
  title: string;
  category: string;
  doc: SceneGraph;
  svgAssets: Record<string, string>;
  panelCount: number;
  nodeCount: number;
  createdAt: string;
}

export interface SavedProjectRecord {
  id: string;
  title: string;
  doc: SceneGraph;
  svgAssets: Record<string, string>;
  panelCount: number;
  nodeCount: number;
  updatedAt: string;
}

export interface SavedUserUploadRecord {
  assetId: string;
  title: string;
  svg: string;
  viewBox: ViewBox;
  extractedColors: string[];
  hash: string;
  kind: 'svg' | 'image';
  originalDataUrl?: string;
  /** Optional user favorite flag persisted in IndexedDB. */
  favorite?: boolean;
  createdAt: string;
}

export interface SavedWorkspacePayload {
  doc: SceneGraph;
  userSvgAssets: Record<string, string>;
  originalRasterDataByAsset?: Record<string, string>;
  savedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_WORKSPACE)) {
        db.createObjectStore(STORE_WORKSPACE);
      }
      if (!db.objectStoreNames.contains(STORE_SVG_CACHE)) {
        db.createObjectStore(STORE_SVG_CACHE);
      }
      if (!db.objectStoreNames.contains(STORE_USER_UPLOADS)) {
        db.createObjectStore(STORE_USER_UPLOADS, { keyPath: 'assetId' });
      }
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_USER_TEMPLATES)) {
        db.createObjectStore(STORE_USER_TEMPLATES, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao abrir IndexedDB.'));
  });
}

export async function saveWorkspaceLocal(
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>>,
  originalRasterDataByAsset?: Readonly<Record<string, string>>
): Promise<string> {
  const db = await openDb();
  const savedAt = new Date().toISOString();
  // Persist SVGs (and original raster bytes for 1-click restore) referenced by active nodes
  const referenced: Record<string, string> = {};
  const referencedOriginals: Record<string, string> = {};
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (node && node.type === 'icon') {
      if (svgAssets[node.assetId]) {
        referenced[node.assetId] = svgAssets[node.assetId]!;
      }
      if (originalRasterDataByAsset && originalRasterDataByAsset[node.assetId]) {
        referencedOriginals[node.assetId] = originalRasterDataByAsset[node.assetId]!;
      }
    }
  }
  const payload: SavedWorkspacePayload = {
    doc,
    userSvgAssets: referenced,
    originalRasterDataByAsset: referencedOriginals,
    savedAt
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACE, 'readwrite');
    tx.objectStore(STORE_WORKSPACE).put(payload, CURRENT_DOC_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar no IndexedDB.'));
  });
  db.close();
  return savedAt;
}

export async function loadWorkspaceLocal(): Promise<SavedWorkspacePayload | null> {
  const db = await openDb();
  const raw = await new Promise<unknown>((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACE, 'readonly');
    const req = tx.objectStore(STORE_WORKSPACE).get(CURRENT_DOC_KEY);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao ler IndexedDB.'));
  });
  db.close();

  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<SavedWorkspacePayload>;
  if (!candidate.doc) return null;
  try {
    const validDoc = validateSceneGraph(candidate.doc);
    return {
      doc: validDoc,
      userSvgAssets: candidate.userSvgAssets ?? {},
      originalRasterDataByAsset: candidate.originalRasterDataByAsset ?? {},
      savedAt: typeof candidate.savedAt === 'string' ? candidate.savedAt : new Date().toISOString()
    };
  } catch {
    return null;
  }
}

export async function cacheSvgLocal(assetId: string, svgMarkup: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SVG_CACHE, 'readwrite');
    tx.objectStore(STORE_SVG_CACHE).put(svgMarkup, assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao cachear SVG no IndexedDB.'));
  });
  db.close();
}

export async function getCachedSvgLocal(assetId: string): Promise<string | null> {
  const db = await openDb();
  const raw = await new Promise<unknown>((resolve, reject) => {
    const tx = db.transaction(STORE_SVG_CACHE, 'readonly');
    const req = tx.objectStore(STORE_SVG_CACHE).get(assetId);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Falha ao ler cache SVG do IndexedDB.'));
  });
  db.close();
  return typeof raw === 'string' ? raw : null;
}

export async function clearWorkspaceLocal(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACE, 'readwrite');
    tx.objectStore(STORE_WORKSPACE).delete(CURRENT_DOC_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveUserUploadLocal(record: SavedUserUploadRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_USER_UPLOADS, 'readwrite');
    tx.objectStore(STORE_USER_UPLOADS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar upload no IndexedDB.'));
  });
  db.close();
}

export async function listUserUploadsLocal(): Promise<SavedUserUploadRecord[]> {
  const db = await openDb();
  const rows = await new Promise<SavedUserUploadRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_USER_UPLOADS, 'readonly');
    const req = tx.objectStore(STORE_USER_UPLOADS).getAll();
    req.onsuccess = () => resolve((req.result as SavedUserUploadRecord[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Falha ao listar uploads do IndexedDB.'));
  });
  db.close();
  return rows.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export async function deleteUserUploadLocal(assetId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_USER_UPLOADS, 'readwrite');
    tx.objectStore(STORE_USER_UPLOADS).delete(assetId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover upload do IndexedDB.'));
  });
  db.close();
}

export async function saveProjectLocal(
  id: string,
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>>
): Promise<SavedProjectRecord> {
  const referenced: Record<string, string> = {};
  for (const nodeId of doc.nodeOrder) {
    const node = doc.nodes[nodeId];
    if (node && node.type === 'icon' && svgAssets[node.assetId]) {
      referenced[node.assetId] = svgAssets[node.assetId]!;
    }
  }
  const record: SavedProjectRecord = {
    id,
    title: doc.document.title || 'Sem título',
    doc,
    svgAssets: referenced,
    panelCount: doc.panels.length,
    nodeCount: doc.nodeOrder.length,
    updatedAt: new Date().toISOString()
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar projeto no IndexedDB.'));
  });
  db.close();
  return record;
}

export async function listProjectsLocal(): Promise<SavedProjectRecord[]> {
  const db = await openDb();
  const rows = await new Promise<SavedProjectRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const req = tx.objectStore(STORE_PROJECTS).getAll();
    req.onsuccess = () => resolve((req.result as SavedProjectRecord[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Falha ao listar projetos do IndexedDB.'));
  });
  db.close();
  return rows.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));
}

export async function deleteProjectLocal(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_PROJECTS, 'readwrite');
    tx.objectStore(STORE_PROJECTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover projeto do IndexedDB.'));
  });
  db.close();
}

export async function saveUserTemplateLocal(
  title: string,
  doc: SceneGraph,
  svgAssets: Readonly<Record<string, string>>,
  category = 'Meus Templates'
): Promise<SavedUserTemplateRecord> {
  const referenced: Record<string, string> = {};
  for (const nodeId of doc.nodeOrder) {
    const node = doc.nodes[nodeId];
    if (node && node.type === 'icon' && svgAssets[node.assetId]) {
      referenced[node.assetId] = svgAssets[node.assetId]!;
    }
  }
  const cleanDoc: SceneGraph = {
    ...JSON.parse(JSON.stringify(doc)) as SceneGraph,
    annotations: []
  };
  const record: SavedUserTemplateRecord = {
    id: `tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    title: title.trim() || doc.document.title || 'Template',
    category,
    doc: cleanDoc,
    svgAssets: referenced,
    panelCount: cleanDoc.panels.length,
    nodeCount: cleanDoc.nodeOrder.length,
    createdAt: new Date().toISOString()
  };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_USER_TEMPLATES, 'readwrite');
    tx.objectStore(STORE_USER_TEMPLATES).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao salvar template no IndexedDB.'));
  });
  db.close();
  return record;
}

export async function listUserTemplatesLocal(): Promise<SavedUserTemplateRecord[]> {
  const db = await openDb();
  const rows = await new Promise<SavedUserTemplateRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_USER_TEMPLATES, 'readonly');
    const req = tx.objectStore(STORE_USER_TEMPLATES).getAll();
    req.onsuccess = () => resolve((req.result as SavedUserTemplateRecord[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Falha ao listar templates do IndexedDB.'));
  });
  db.close();
  return rows.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

export async function deleteUserTemplateLocal(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_USER_TEMPLATES, 'readwrite');
    tx.objectStore(STORE_USER_TEMPLATES).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao remover template do IndexedDB.'));
  });
  db.close();
}

export interface FullLocalBackupPayload {
  format: 'scirender-local-backup-v1';
  exportedAt: string;
  projects: SavedProjectRecord[];
  userUploads: SavedUserUploadRecord[];
  userTemplates?: SavedUserTemplateRecord[];
  workspace: SavedWorkspacePayload | null;
}

export async function buildFullLocalBackup(): Promise<FullLocalBackupPayload> {
  const [projects, userUploads, userTemplates, workspace] = await Promise.all([
    listProjectsLocal(),
    listUserUploadsLocal(),
    listUserTemplatesLocal(),
    loadWorkspaceLocal()
  ]);
  return {
    format: 'scirender-local-backup-v1',
    exportedAt: new Date().toISOString(),
    projects,
    userUploads,
    userTemplates,
    workspace
  };
}

export async function restoreFullLocalBackup(
  payload: FullLocalBackupPayload
): Promise<{ projectsImported: number; uploadsImported: number; templatesImported: number }> {
  if (!payload || payload.format !== 'scirender-local-backup-v1') {
    throw new Error('Formato de backup inválido.');
  }
  const db = await openDb();
  let projectsImported = 0;
  let uploadsImported = 0;
  let templatesImported = 0;

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(
      [STORE_PROJECTS, STORE_USER_UPLOADS, STORE_USER_TEMPLATES, STORE_WORKSPACE],
      'readwrite'
    );
    const projStore = tx.objectStore(STORE_PROJECTS);
    const upStore = tx.objectStore(STORE_USER_UPLOADS);
    const tplStore = tx.objectStore(STORE_USER_TEMPLATES);
    const wsStore = tx.objectStore(STORE_WORKSPACE);

    if (Array.isArray(payload.projects)) {
      for (const proj of payload.projects) {
        if (!proj?.id || !proj?.doc) continue;
        try {
          validateSceneGraph(proj.doc);
          projStore.put({ ...proj, svgAssets: sanitizeSvgMap(proj.svgAssets) });
          projectsImported += 1;
        } catch {
          // Skip invalid project record
        }
      }
    }
    if (Array.isArray(payload.userUploads)) {
      for (const up of payload.userUploads) {
        if (!up?.assetId || typeof up.svg !== 'string' || !up.svg) continue;
        upStore.put({ ...up, svg: sanitizeSvgClient(up.svg) });
        uploadsImported += 1;
      }
    }
    if (Array.isArray(payload.userTemplates)) {
      for (const tpl of payload.userTemplates) {
        if (!tpl?.id || !tpl?.doc) continue;
        try {
          validateSceneGraph(tpl.doc);
          tplStore.put({ ...tpl, svgAssets: sanitizeSvgMap(tpl.svgAssets) });
          templatesImported += 1;
        } catch {
          // Skip invalid template record
        }
      }
    }
    if (payload.workspace?.doc) {
      try {
        validateSceneGraph(payload.workspace.doc);
        wsStore.put(
          {
            ...payload.workspace,
            userSvgAssets: sanitizeSvgMap(payload.workspace.userSvgAssets)
          },
          CURRENT_DOC_KEY
        );
      } catch {
        // Skip invalid workspace
      }
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Falha ao restaurar backup no IndexedDB.'));
  });
  db.close();
  return { projectsImported, uploadsImported, templatesImported };
}
