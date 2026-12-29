import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

export type Locale = 'pt-BR' | 'en';

const STORAGE_KEY = 'scirender-lang-v1';

const DICT = {
  // Common
  'common.local': { 'pt-BR': 'Local', en: 'Local' },
  'common.saving': { 'pt-BR': 'Salvando…', en: 'Saving…' },
  'common.localError': { 'pt-BR': 'Erro local', en: 'Local error' },
  'common.clear': { 'pt-BR': 'Limpar', en: 'Clear' },
  'common.done': { 'pt-BR': 'Concluir', en: 'Done' },
  'common.cancel': { 'pt-BR': 'Cancelar', en: 'Cancel' },
  'common.close': { 'pt-BR': 'Fechar', en: 'Close' },
  'common.copy': { 'pt-BR': 'Copiar', en: 'Copy' },
  'common.copied': { 'pt-BR': 'Copiado', en: 'Copied' },
  'common.all': { 'pt-BR': 'Todas', en: 'All' },
  'common.none': { 'pt-BR': 'Nenhuma', en: 'None' },
  'common.only': { 'pt-BR': 'só', en: 'only' },

  // Landing
  'landing.nav.features': { 'pt-BR': 'Recursos', en: 'Features' },
  'landing.nav.sources': { 'pt-BR': 'Fontes', en: 'Sources' },
  'landing.nav.openEditor': { 'pt-BR': 'Abrir Editor', en: 'Open Editor' },
  'landing.badge': { 'pt-BR': 'Acesso imediato · Sem login obrigatório', en: 'Instant access · No login required' },
  'landing.hero.title': {
    'pt-BR': 'Ilustrações científicas com qualidade editorial, direto no navegador',
    en: 'Publication-ready scientific illustrations, right in your browser'
  },
  'landing.hero.cta': { 'pt-BR': 'Começar a criar grátis', en: 'Start creating for free' },
  'landing.hero.secondary': { 'pt-BR': 'Ver recursos', en: 'Explore features' },
  'landing.footer.tagline': {
    'pt-BR': 'SciRender — Plataforma Web de Ilustração Científica (MVP Fase 1)',
    en: 'SciRender — Scientific Illustration Web Platform (MVP Phase 1)'
  },
  'landing.footer.openDirect': { 'pt-BR': 'Abrir editor diretamente →', en: 'Open editor directly →' },

  // Top bar
  'topbar.backHome': { 'pt-BR': 'Voltar para a página inicial', en: 'Back to home' },
  'topbar.export': { 'pt-BR': 'Exportar', en: 'Export' },
  'topbar.newFigure': { 'pt-BR': 'Nova figura em branco (A, B, C)', en: 'New blank figure (A, B, C)' },
  'topbar.openProject': { 'pt-BR': 'Abrir projeto (.scifig)', en: 'Open project (.scifig)' },
  'topbar.swapPanels': {
    'pt-BR': 'Mover / inverter lados dos painéis (Biblioteca ↔ Inspetor)',
    en: 'Swap sidebar positions (Library ↔ Inspector)'
  },
  'topbar.toggleLibrary': { 'pt-BR': 'Mostrar/encolher painel Biblioteca', en: 'Toggle Library sidebar' },
  'topbar.toggleInspector': { 'pt-BR': 'Mostrar/encolher painel Inspetor', en: 'Toggle Inspector sidebar' },
  'drop.title': { 'pt-BR': 'Solte sua imagem ou projeto aqui', en: 'Drop your image or project here' },
  'drop.subtitle': {
    'pt-BR': 'PNG, JPG, WebP, SVG (sanitizado) ou .scifig',
    en: 'PNG, JPG, WebP, SVG (sanitized), or .scifig'
  },

  // Left Sidebar
  'sidebar.tab.library': { 'pt-BR': 'Biblioteca', en: 'Library' },
  'sidebar.tab.panels': { 'pt-BR': 'Painéis', en: 'Panels' },
  'sidebar.tab.layers': { 'pt-BR': 'Camadas', en: 'Layers' },
  'sidebar.sub.catalog': { 'pt-BR': 'Catálogo', en: 'Catalog' },
  'sidebar.sub.uploads': { 'pt-BR': 'Meus Uploads', en: 'My Uploads' },
  'sidebar.uploadBtn': { 'pt-BR': 'Upload SVG/PNG', en: 'Upload SVG/PNG' },
  'sidebar.sourcesCount': { 'pt-BR': 'fontes', en: 'sources' },
  'sidebar.searchPlaceholder': {
    'pt-BR': 'Buscar PT/EN (ex.: célula, DNA)…',
    en: 'Search PT/EN (e.g., cell, DNA)…'
  },
  'sidebar.allCategories': { 'pt-BR': 'Todas as áreas / categorias', en: 'All areas / categories' },
  'sidebar.categoriesSelected': { 'pt-BR': 'categoria(s) selecionada(s)', en: 'category(ies) selected' },
  'sidebar.clearSelection': { 'pt-BR': 'Limpar seleção', en: 'Clear selection' },
  'sidebar.allSources': { 'pt-BR': 'Todas as fontes', en: 'All sources' },
  'sidebar.sourcesActive': { 'pt-BR': 'ativas', en: 'active' },
  'sidebar.noShareAlike': {
    'pt-BR': 'Sem ShareAlike (somente CC0 / CC-BY / MIT)',
    en: 'No ShareAlike (CC0 / CC-BY / MIT only)'
  },
  'sidebar.sourcesDisabled': { 'pt-BR': 'fonte(s) desativada(s)', en: 'source(s) disabled' },
  'sidebar.reactivate': { 'pt-BR': 'Reativar', en: 'Re-enable' },
  'sidebar.reactivateAll': { 'pt-BR': 'Reativar todas', en: 'Re-enable all' },
  'sidebar.searching': { 'pt-BR': 'Buscando no banco…', en: 'Searching catalog…' },
  'sidebar.clickToInsert': { 'pt-BR': 'Clique p/ inserir', en: 'Click to insert' },
  'sidebar.ofItems': { 'pt-BR': 'de', en: 'of' },
  'sidebar.items': { 'pt-BR': 'item(ns)', en: 'item(s)' },
  'sidebar.loadMore': { 'pt-BR': 'Carregar mais', en: 'Load more' },
  'sidebar.remaining': { 'pt-BR': 'faltam', en: 'remaining' },
  'sidebar.noIconsTitle': { 'pt-BR': 'Nenhum ícone encontrado', en: 'No icons found' },
  'sidebar.noIconsHint': { 'pt-BR': 'Tente outro termo ou troque a fonte.', en: 'Try another term or source.' },
  'sidebar.emptyUploadsTitle': { 'pt-BR': 'Nenhum upload salvo ainda', en: 'No saved uploads yet' },
  'sidebar.addSourceByUrl': { 'pt-BR': '+ Adicionar fonte por link', en: '+ Add source by URL' },
  'sidebar.add': { 'pt-BR': 'Adicionar', en: 'Add' },
  'sidebar.adding': { 'pt-BR': 'Importando…', en: 'Importing…' },
  'sidebar.journalPresets': { 'pt-BR': 'Presets de periódicos', en: 'Journal presets' },
  'sidebar.panelLayouts': { 'pt-BR': 'Layouts multiparte', en: 'Multi-panel layouts' },
  'sidebar.activePanels': { 'pt-BR': 'Painéis ativos', en: 'Active panels' },
  'sidebar.duplicateStage': { 'pt-BR': 'Duplicar etapa', en: 'Duplicate stage' },
  'sidebar.emptyLayers': {
    'pt-BR': 'A figura ainda está vazia. Insira ícones, formas, textos ou setas.',
    en: 'The figure is empty. Insert icons, shapes, text, or arrows.'
  },

  // Inspector
  'inspector.artboard': { 'pt-BR': 'Prancheta', en: 'Artboard' },
  'inspector.properties': { 'pt-BR': 'Propriedades', en: 'Properties' },
  'inspector.selection': { 'pt-BR': 'Seleção', en: 'Selection' },
  'inspector.removeBg': { 'pt-BR': 'Remover / editar fundo', en: 'Remove / edit background' },
  'inspector.iconColors': { 'pt-BR': 'Cores do ícone', en: 'Icon colors' },
  'inspector.restore': { 'pt-BR': 'Restaurar', en: 'Restore' },

  // Export Modal
  'export.title': { 'pt-BR': 'Exportar figura', en: 'Export figure' },
  'export.transparent': {
    'pt-BR': 'Fundo transparente (para sobrepor em slides ou pôsteres)',
    en: 'Transparent background (for slides or posters)'
  },
  'export.svgTitle': { 'pt-BR': 'SVG Vetorial', en: 'Vector SVG' },
  'export.svgDesc': {
    'pt-BR': 'IDs isolados, editável no Inkscape/Illustrator',
    en: 'Isolated IDs, editable in Inkscape/Illustrator'
  },
  'export.pdfTitle': { 'pt-BR': 'PDF Vetorial (sRGB)', en: 'Vector PDF (sRGB)' },
  'export.pdfDesc': { 'pt-BR': 'Página física exata', en: 'Exact physical page' },
  'export.pngTitle': { 'pt-BR': 'PNG em Alta Resolução', en: 'High-Resolution PNG' },
  'export.realOutput': { 'pt-BR': 'Saída real:', en: 'Actual output:' },
  'export.downloadPng': { 'pt-BR': 'Baixar PNG', en: 'Download PNG' },
  'export.generating': { 'pt-BR': 'Gerando…', en: 'Rendering…' },
  'export.saveScifig': { 'pt-BR': 'Salvar projeto editável (.scifig)', en: 'Save editable project (.scifig)' },
  'export.creditsTitle': { 'pt-BR': 'Créditos e citações', en: 'Credits & citations' },
  'export.citationFormat': { 'pt-BR': 'Formato de citação', en: 'Citation format' },

  // Background Remover
  'bg.title': { 'pt-BR': 'Remover e editar fundo', en: 'Remove & edit background' },
  'bg.subtitleLocal': { 'pt-BR': 'Processado 100% no seu navegador', en: 'Processed 100% in your browser' },
  'bg.transparent': { 'pt-BR': 'transparente', en: 'transparent' },
  'bg.processing': { 'pt-BR': 'Processando imagem…', en: 'Processing image…' },
  'bg.hint.restore': {
    'pt-BR': 'Arraste sobre a imagem para restaurar áreas apagadas por engano.',
    en: 'Drag over the image to restore accidentally erased areas.'
  },
  'bg.hint.erase': {
    'pt-BR': 'Arraste sobre a imagem para apagar restos de fundo.',
    en: 'Drag over the image to erase leftover background.'
  },
  'bg.hint.wand': {
    'pt-BR': 'Clique em uma ilha de fundo restante (ex.: dentro de anéis) para apagá-la.',
    en: 'Click a trapped background island (e.g., inside rings) to erase it.'
  },
  'bg.hint.eyedropper': {
    'pt-BR': 'Clique na imagem para selecionar a cor do fundo a remover.',
    en: 'Click anywhere on the image to pick the background color to remove.'
  },
  'bg.autoTitle': { 'pt-BR': 'Remoção automática', en: 'Automatic removal' },
  'bg.color': { 'pt-BR': 'Cor', en: 'Color' },
  'bg.flood': { 'pt-BR': 'Borda (Flood Fill)', en: 'Edge (Flood Fill)' },
  'bg.global': { 'pt-BR': 'Cor global', en: 'Global color' },
  'bg.tolerance': { 'pt-BR': 'Tolerância', en: 'Tolerance' },
  'bg.feather': { 'pt-BR': 'Suavização de borda', en: 'Edge feathering' },
  'bg.manualTitle': { 'pt-BR': 'Corrigir manualmente', en: 'Manual refine' },
  'bg.restore': { 'pt-BR': 'Restaurar', en: 'Restore' },
  'bg.erase': { 'pt-BR': 'Apagar', en: 'Erase' },
  'bg.wand': { 'pt-BR': 'Varinha', en: 'Magic wand' },
  'bg.eyedropper': { 'pt-BR': 'Conta-gotas', en: 'Eyedropper' },
  'bg.brushSize': { 'pt-BR': 'Tamanho do pincel', en: 'Brush size' },
  'bg.undo': { 'pt-BR': 'Desfazer', en: 'Undo' },
  'bg.original': { 'pt-BR': 'Original', en: 'Original' },
  'bg.keepOriginal': { 'pt-BR': 'Inserir sem remover fundo', en: 'Insert without removing background' },
  'bg.applyInsert': { 'pt-BR': 'Aplicar e inserir na prancheta', en: 'Apply & insert onto canvas' },
  'bg.applyEdit': { 'pt-BR': 'Aplicar alterações', en: 'Apply changes' },
  'bg.checker': { 'pt-BR': 'Xadrez', en: 'Grid' },
  'bg.white': { 'pt-BR': 'Branco', en: 'White' },
  'bg.dark': { 'pt-BR': 'Escuro', en: 'Dark' },

  // Inspector extra
  'inspector.align': { 'pt-BR': 'Alinhar elementos', en: 'Align elements' },
  'inspector.group': { 'pt-BR': 'Agrupar (Ctrl+G)', en: 'Group (Ctrl+G)' },
  'inspector.ungroup': { 'pt-BR': 'Desagrupar', en: 'Ungroup' },
  'inspector.width': { 'pt-BR': 'Largura', en: 'Width' },
  'inspector.height': { 'pt-BR': 'Altura', en: 'Height' },
  'inspector.unit': { 'pt-BR': 'Unidade', en: 'Unit' },
  'inspector.bgColor': { 'pt-BR': 'Fundo da prancheta', en: 'Artboard background' },
  'inspector.rulers': { 'pt-BR': 'Réguas físicas (mm/cm)', en: 'Physical rulers (mm/cm)' },
  'inspector.grid': { 'pt-BR': 'Grade de apoio', en: 'Support grid' },
  'inspector.snapping': { 'pt-BR': 'Guias magnéticas (snapping)', en: 'Smart snapping guides' },
  'inspector.posSize': { 'pt-BR': 'Posição e tamanho (mm)', en: 'Position & size (mm)' },
  'inspector.selectHint': {
    'pt-BR': 'Shift+clique p/ selecionar vários · Ctrl+D duplicar',
    en: 'Shift+click multi-select · Ctrl+D duplicate'
  },

  // Export extra
  'export.elements': { 'pt-BR': 'elemento(s)', en: 'element(s)' },
  'export.saWarningPrefix': { 'pt-BR': 'Atenção: esta figura contém', en: 'Warning: this figure contains' },
  'export.saWarningSuffix': {
    'pt-BR': 'item(ns) CC-BY-SA (ShareAlike). Verifique a política da revista antes da submissão.',
    en: 'CC-BY-SA (ShareAlike) item(s). Check the journal policy before submission.'
  }
} as const;

export type I18nKey = keyof typeof DICT;

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (key: I18nKey) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const LUSOPHONE_TIMEZONES = new Set([
  'America/Sao_Paulo',
  'America/Fortaleza',
  'America/Recife',
  'America/Bahia',
  'America/Belem',
  'America/Manaus',
  'America/Cuiaba',
  'America/Campo_Grande',
  'America/Porto_Velho',
  'America/Rio_Branco',
  'America/Boa_Vista',
  'America/Maceio',
  'America/Araguaina',
  'America/Santarem',
  'America/Eirunepe',
  'America/Noronha',
  'Europe/Lisbon',
  'Atlantic/Azores',
  'Atlantic/Madeira',
  'Atlantic/Cape_Verde',
  'Africa/Luanda',
  'Africa/Maputo',
  'Africa/Bissau',
  'Africa/Sao_Tome',
  'Asia/Dili',
  'Asia/Macau'
]);

export function detectLocaleFromEnvironment(opts: {
  search?: string;
  saved?: string | null;
  languages?: readonly string[];
  timeZone?: string;
}): Locale {
  // 1. Explicit URL parameter (?lang=pt or ?lang=en)
  if (opts.search) {
    try {
      const param = new URLSearchParams(opts.search).get('lang')?.toLowerCase();
      if (param === 'en' || param?.startsWith('en-')) return 'en';
      if (param === 'pt' || param?.startsWith('pt-')) return 'pt-BR';
    } catch {
      // ignore malformed search
    }
  }

  // 2. Saved manual choice by user
  if (opts.saved === 'en' || opts.saved === 'pt-BR') return opts.saved;

  // 3. Browser language list (instant, zero flicker, works offline)
  const langs = opts.languages ?? [];
  if (langs.length > 0) {
    const primary = (langs[0] ?? '').toLowerCase();
    if (primary.startsWith('pt')) return 'pt-BR';
    if (primary.length >= 2) return 'en';
  }

  // 4. Local timezone region heuristic (no IP tracking / no permission prompt)
  if (opts.timeZone && LUSOPHONE_TIMEZONES.has(opts.timeZone)) {
    return 'pt-BR';
  }

  // 5. International default
  return 'en';
}

function loadInitialLocale(): Locale {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const languages =
    typeof navigator !== 'undefined'
      ? navigator.languages?.length
        ? navigator.languages
        : navigator.language
        ? [navigator.language]
        : []
      : [];
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // ignore
  }
  return detectLocaleFromEnvironment({ search, saved, languages, timeZone });
}

export function getCurrentLocale(): Locale {
  if (typeof document !== 'undefined' && document.documentElement.dataset.langSynced === '1') {
    const lang = document.documentElement.lang;
    if (lang === 'en' || lang === 'pt-BR') return lang;
  }
  return loadInitialLocale();
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(loadInitialLocale);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dataset.langSynced = '1';
    const isEditor = window.location.pathname.startsWith('/editor');
    if (isEditor) {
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
  }, [locale]);

  const t = useCallback((key: I18nKey) => DICT[key][locale], [locale]);

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: 'pt-BR',
      setLocale: () => {},
      t: (key) => DICT[key]['pt-BR']
    };
  }
  return ctx;
}

export function LanguageToggle({ variant = 'compact' }: { variant?: 'compact' | 'full' } = {}) {
  const { locale, setLocale } = useI18n();
  const isFull = variant === 'full';
  return (
    <div
      role="group"
      aria-label="Language / Idioma"
      className={`flex shrink-0 items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 font-semibold ${
        isFull ? 'gap-0.5 text-[11px]' : 'text-[10px]'
      }`}
    >
      <button
        type="button"
        onClick={() => setLocale('pt-BR')}
        aria-pressed={locale === 'pt-BR'}
        className={`sf-focus rounded transition-colors whitespace-nowrap ${
          isFull ? 'px-2.5 py-1.5 min-h-[34px]' : 'px-1.5 py-0.5'
        } ${
          locale === 'pt-BR'
            ? 'bg-teal-700 text-white shadow-xs'
            : 'text-slate-600 hover:bg-white hover:text-slate-900'
        }`}
      >
        {isFull ? 'Português' : 'PT'}
      </button>
      <button
        type="button"
        onClick={() => setLocale('en')}
        aria-pressed={locale === 'en'}
        className={`sf-focus rounded transition-colors whitespace-nowrap ${
          isFull ? 'px-2.5 py-1.5 min-h-[34px]' : 'px-1.5 py-0.5'
        } ${
          locale === 'en'
            ? 'bg-teal-700 text-white shadow-xs'
            : 'text-slate-600 hover:bg-white hover:text-slate-900'
        }`}
      >
        {isFull ? 'English' : 'EN'}
      </button>
    </div>
  );
}
