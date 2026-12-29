import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, HardDriveDownload, RotateCcw } from 'lucide-react';
import { buildFullLocalBackup } from '../lib/local-db.js';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error'
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('SciRender ErrorBoundary:', error, info);
  }

  private handleExportBackup = async () => {
    try {
      const payload = await buildFullLocalBackup();
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scirender-recovery-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Ignore secondary failure during recovery
    }
  };

  override render() {
    if (!this.state.hasError) return this.props.children;

    const isEn = typeof document !== 'undefined' && document.documentElement.lang === 'en';
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#eef2f5] p-6 text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
          <div className="flex items-center gap-2.5 text-amber-700">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h1 className="text-base font-semibold text-slate-950">
              {isEn ? 'Something went wrong in SciRender' : 'Algo inesperado aconteceu no SciRender'}
            </h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            {isEn
              ? 'Your saved projects and uploads remain stored locally in this browser (IndexedDB). Reload the page or export a safety backup below.'
              : 'Seus projetos e uploads salvos continuam guardados localmente neste navegador (IndexedDB). Recarregue a página ou baixe um backup de segurança abaixo.'}
          </p>
          <pre className="mt-3 max-h-24 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] text-slate-700">
            {this.state.message}
          </pre>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 py-2 text-xs font-medium text-white hover:bg-[#085952]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? 'Reload Studio' : 'Recarregar Estúdio'}
            </button>
            <button
              type="button"
              onClick={() => void this.handleExportBackup()}
              className="sf-focus flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-teal-400 hover:text-teal-800"
            >
              <HardDriveDownload className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? 'Backup JSON' : 'Backup JSON'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
