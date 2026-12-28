import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from './lib/i18n.js';
import { ThemeProvider } from './lib/theme.js';
import { LandingPage } from './pages/LandingPage.js';
import './index.css';

// True code splitting: landing page loads lightweight without downloading Konva or the editor
const EditorApp = lazy(() =>
  import('./App.js').then((m) => ({ default: m.App }))
);

function Router() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
  };

  if (path.startsWith('/editor')) {
    return (
      <Suspense
        fallback={
          <div className="flex h-screen w-screen items-center justify-center bg-[#eef2f5] text-sm text-slate-600">
            Loading SciRender Studio…
          </div>
        }
      >
        <EditorApp onBackToLanding={() => navigate('/')} />
      </Suspense>
    );
  }

  return <LandingPage onOpenEditor={() => navigate('/editor')} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <ThemeProvider>
        <Router />
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>
);
