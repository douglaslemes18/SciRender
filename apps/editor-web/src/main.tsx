import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { I18nProvider, useI18n } from './lib/i18n.js';
import { ThemeProvider } from './lib/theme.js';
import { LandingPage } from './pages/LandingPage.js';
import './index.css';

// True code splitting: landing page loads lightweight without downloading Konva or the editor
const EditorApp = lazy(() =>
  import('./App.js').then((m) => ({ default: m.App }))
);

function Router() {
  const { locale } = useI18n();
  const [loc, setLoc] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash
  }));

  useEffect(() => {
    const onPop = () =>
      setLoc({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash
      });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const hasShareTarget =
    new URLSearchParams(loc.search).has('share') || loc.hash.startsWith('#fig=');
  const isEditorRoute = loc.pathname.startsWith('/editor') || hasShareTarget;

  useEffect(() => {
    if (isEditorRoute) {
      document.title =
        locale === 'en'
          ? 'SciRender Studio — Scientific Illustration Editor'
          : 'SciRender Studio — Editor de Ilustração Científica';
    } else {
      document.title =
        locale === 'en'
          ? 'SciRender — Free BioRender Alternative | Scientific Illustration Studio'
          : 'SciRender — Alternativa Gratuita ao BioRender | Estúdio de Ilustração Científica';
    }
  }, [isEditorRoute, locale]);

  const navigate = (nextUrl: string) => {
    window.history.pushState({}, '', nextUrl);
    const parsed = new URL(nextUrl, window.location.origin);
    setLoc({ pathname: parsed.pathname, search: parsed.search, hash: parsed.hash });
  };

  if (isEditorRoute) {
    const params = new URLSearchParams(loc.search);
    const initialTemplateId = params.get('template');
    return (
      <Suspense
        fallback={
          <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#eef2f5] text-sm text-slate-600">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" aria-hidden="true" />
            <span>{locale === 'en' ? 'Loading SciRender Studio…' : 'Carregando SciRender Studio…'}</span>
          </div>
        }
      >
        <EditorApp
          initialTemplateId={initialTemplateId}
          onBackToLanding={() => navigate('/')}
        />
      </Suspense>
    );
  }

  return (
    <LandingPage
      onOpenEditor={(templateId?: string) =>
        navigate(templateId ? `/editor?template=${encodeURIComponent(templateId)}` : '/editor')
      }
    />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <I18nProvider>
        <ThemeProvider>
          <Router />
        </ThemeProvider>
      </I18nProvider>
    </ErrorBoundary>
  </StrictMode>
);
