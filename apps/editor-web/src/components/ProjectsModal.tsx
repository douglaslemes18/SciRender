import { useRef, useState } from 'react';
import {
  CopyPlus,
  Download,
  FolderOpen,
  FolderPlus,
  HardDriveDownload,
  HardDriveUpload,
  Save,
  Trash2,
  X
} from 'lucide-react';
import { downloadScifigFile } from '../export/exporters.js';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import {
  buildFullLocalBackup,
  restoreFullLocalBackup,
  saveProjectLocal,
  type FullLocalBackupPayload
} from '../lib/local-db.js';
import { useEditorStore } from '../store/editor-store.js';

interface ProjectsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ProjectsModal({ open, onClose }: ProjectsModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';

  const doc = useEditorStore((s) => s.doc);
  const savedProjects = useEditorStore((s) => s.savedProjects);
  const activeProjectId = useEditorStore((s) => s.activeProjectId);
  const saveCurrentAsProject = useEditorStore((s) => s.saveCurrentAsProject);
  const openSavedProject = useEditorStore((s) => s.openSavedProject);
  const deleteSavedProject = useEditorStore((s) => s.deleteSavedProject);
  const resetNewDocument = useEditorStore((s) => s.resetNewDocument);
  const hydrateWorkspace = useEditorStore((s) => s.hydrateWorkspace);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [newName, setNewName] = useState('');
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useModalA11y(open, onClose);

  if (!open) return null;

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCurrentAsProject(newName.trim() || doc.document.title);
    setNewName('');
  };

  const handleExportBackup = async () => {
    try {
      const payload = await buildFullLocalBackup();
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `scirender-backup-${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupMsg(
        en
          ? `Backup exported (${payload.projects.length} project(s), ${payload.userUploads.length} upload(s), ${(payload.userTemplates ?? []).length} template(s)).`
          : `Backup exportado (${payload.projects.length} projeto(s), ${payload.userUploads.length} upload(s), ${(payload.userTemplates ?? []).length} template(s)).`
      );
    } catch (err) {
      setBackupMsg(en ? `Backup error: ${String(err)}` : `Erro no backup: ${String(err)}`);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setBackupMsg(en ? 'Backup file exceeds 50 MB limit.' : 'O arquivo de backup excede o limite de 50 MB.');
      return;
    }
    try {
      const parsed = JSON.parse(await file.text()) as FullLocalBackupPayload;
      const res = await restoreFullLocalBackup(parsed);
      await hydrateWorkspace();
      const msg = en
        ? `Backup restored (${res.projectsImported} project(s), ${res.uploadsImported} upload(s), ${res.templatesImported} template(s)).`
        : `Backup restaurado (${res.projectsImported} projeto(s), ${res.uploadsImported} upload(s), ${res.templatesImported} template(s)).`;
      setBackupMsg(msg);
      setStatus(msg);
    } catch (err) {
      setBackupMsg(en ? `Invalid backup: ${String(err)}` : `Backup inválido: ${String(err)}`);
    }
  };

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
        aria-labelledby="projects-dialog-title"
        tabIndex={-1}
        className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.22)]"
      >
        <div className="sf-modal-header">
          <div className="min-w-0">
            <h2 id="projects-dialog-title" className="truncate text-[14px] font-semibold text-slate-950 sm:text-base">
              {en ? 'My Projects (Local)' : 'Meus Projetos (Local)'}
            </h2>
            <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">
              {en
                ? 'Saved automatically in this browser (IndexedDB). No account needed.'
                : 'Salvos neste navegador (IndexedDB). Sem login obrigatório.'}
            </p>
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

        <div className="sf-scroll flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          {/* Save current project form */}
          <form onSubmit={(e) => void handleSaveNew(e)} className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold text-teal-950">
                {en ? 'Save current figure' : 'Salvar figura atual'}
              </span>
              {activeProjectId && (
                <button
                  type="button"
                  onClick={() => void saveCurrentAsProject()}
                  className="sf-focus flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[10px] font-medium text-teal-800 ring-1 ring-teal-200 hover:bg-teal-50"
                >
                  <Save className="h-3 w-3" aria-hidden="true" />
                  {en ? 'Update active' : 'Atualizar ativo'}
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={doc.document.title || (en ? 'Project name…' : 'Nome do projeto…')}
                className="sf-focus min-w-0 flex-1 rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400"
              />
              <button
                type="submit"
                className="sf-focus flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#085952]"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {en ? 'Save as new' : 'Salvar novo'}
              </button>
            </div>
          </form>

          {/* Saved projects list */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>{en ? `Saved (${savedProjects.length})` : `Salvos (${savedProjects.length})`}</span>
              <button
                type="button"
                onClick={() => {
                  void resetNewDocument();
                  onClose();
                }}
                className="sf-focus text-[11px] font-medium text-teal-700 hover:underline"
              >
                {en ? '+ New blank figure' : '+ Nova figura em branco'}
              </button>
            </div>

            {savedProjects.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                {en
                  ? 'No saved projects yet. Click "Save as new" above to keep this figure here.'
                  : 'Nenhum projeto salvo ainda. Clique em “Salvar novo” acima para guardar esta figura aqui.'}
              </div>
            ) : (
              <div className="space-y-2">
                {savedProjects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  const formattedDate = new Date(proj.updatedAt).toLocaleString(locale, {
                    day: '2-digit',
                    month: '2-digit',
                    year: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                  });
                  return (
                    <div
                      key={proj.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                        isActive ? 'border-teal-400 bg-teal-50/40' : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-slate-900">{proj.title}</span>
                          {isActive && (
                            <span className="shrink-0 rounded-full bg-teal-100 px-1.5 py-0.5 text-[9px] font-semibold text-teal-800">
                              {en ? 'Open' : 'Aberto'}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500 tabular-nums">
                          {proj.doc.document.width}×{proj.doc.document.height} {proj.doc.document.unit} · {proj.panelCount}{' '}
                          {en ? 'panel(s)' : 'painel(is)'} · {proj.nodeCount} {en ? 'item(s)' : 'item(ns)'} · {formattedDate}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            openSavedProject(proj);
                            onClose();
                          }}
                          className="sf-focus flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50"
                        >
                          <FolderOpen className="h-3 w-3" aria-hidden="true" />
                          {en ? 'Open' : 'Abrir'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const newId = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
                            const copyDoc = {
                              ...JSON.parse(JSON.stringify(proj.doc)),
                              document: {
                                ...proj.doc.document,
                                title: `${proj.title} (${en ? 'copy' : 'cópia'})`
                              }
                            };
                            await saveProjectLocal(newId, copyDoc, proj.svgAssets);
                            await hydrateWorkspace();
                          }}
                          title={en ? 'Duplicate project' : 'Duplicar projeto'}
                          className="sf-focus rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-teal-700"
                        >
                          <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadScifigFile(proj.doc, proj.title)}
                          title={en ? 'Download .scifig backup' : 'Baixar cópia .scifig'}
                          className="sf-focus rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {confirmDeleteId === proj.id ? (
                          <div className="flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-1.5 py-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                void deleteSavedProject(proj.id);
                                setConfirmDeleteId(null);
                              }}
                              className="sf-focus rounded px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                            >
                              {en ? 'Confirm' : 'Excluir'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="sf-focus rounded px-1 py-0.5 text-[10px] text-slate-600 hover:bg-white"
                            >
                              {en ? 'No' : 'Não'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(proj.id)}
                            aria-label={en ? `Delete ${proj.title}` : `Excluir ${proj.title}`}
                            className="sf-focus rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Local Full Backup Footer */}
        <div className="shrink-0 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportBackup(e)}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] text-slate-500">
              {backupMsg ?? (en ? 'Full local backup (projects + uploads).' : 'Backup completo local (projetos + uploads).')}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="sf-focus flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
              >
                <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
                {en ? 'Export backup' : 'Exportar backup'}
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="sf-focus flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
              >
                <HardDriveUpload className="h-3.5 w-3.5" aria-hidden="true" />
                {en ? 'Import backup' : 'Importar backup'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
