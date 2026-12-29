import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useI18n } from './i18n.js';

export type ThemeMode = 'light' | 'dark';

const THEME_STORAGE_KEY = 'scirender-theme-v1';

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => {},
  toggleTheme: () => {}
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(loadInitialTheme);

  useEffect(() => {
    const root = document.documentElement;
    // Prevent staggered transition-colors flash (e.g., dark-on-dark catalog cards for 200ms)
    root.classList.add('sf-no-transitions');
    root.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0b1120' : '#0b6e66');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    const id1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        root.classList.remove('sf-no-transitions');
      });
    });
    return () => {
      cancelAnimationFrame(id1);
      root.classList.remove('sf-no-transitions');
    };
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { locale } = useI18n();
  const isDark = theme === 'dark';
  const label = isDark
    ? locale === 'en' ? 'Switch to light mode' : 'Mudar para modo claro'
    : locale === 'en' ? 'Switch to night mode' : 'Mudar para modo noturno';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className="sf-focus sf-theme-toggle flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-teal-400 hover:bg-slate-50 hover:text-teal-700"
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
      ) : (
        <Moon className="h-3.5 w-3.5" aria-hidden="true" />
      )}
    </button>
  );
}
