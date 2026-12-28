import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileCode2,
  Layers,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { SciRenderLogo, SciRenderWordmark } from '../components/SciRenderLogo.js';
import { LanguageToggle, useI18n } from '../lib/i18n.js';
import { ThemeToggle } from '../lib/theme.js';

interface LandingPageProps {
  onOpenEditor: () => void;
}

export function LandingPage({ onOpenEditor }: LandingPageProps) {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  return (
    <div className="sf-scroll h-screen w-screen overflow-y-auto bg-[#f7f9fb] text-slate-900">
      {/* Navigation */}
      <header className="sticky top-0 z-10 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <SciRenderLogo size={34} />
            <SciRenderWordmark size="md" />
          </div>

          <nav className="flex items-center gap-5 text-sm text-slate-600" aria-label="Navegação principal">
            <a href="#recursos" className="sf-focus rounded hover:text-slate-900">
              {t('landing.nav.features')}
            </a>
            <a href="#fontes" className="sf-focus rounded hover:text-slate-900">
              {t('landing.nav.sources')}
            </a>
            <ThemeToggle />
            <LanguageToggle />
            <button
              type="button"
              onClick={onOpenEditor}
              className="sf-focus flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#085952]"
            >
              <span>{t('landing.nav.openEditor')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <main>
        <section className="mx-auto max-w-6xl px-6 pt-16 pb-14 lg:pt-24">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <h1 className="text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-slate-950 sm:text-5xl text-balance">
                {en
                  ? 'Publication-ready scientific figures, right in your browser.'
                  : 'Figuras científicas prontas para publicação, direto no navegador.'}
              </h1>
              <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-slate-600 sm:text-lg">
                {en
                  ? 'Build A, B, and C panels in real millimeters, search over 20,000 icons from audited open sources with automatic citations, and export to vector SVG, 300/600 DPI PNG, or PDF — no install, no login required.'
                  : 'Monte painéis A, B e C em milímetros reais, busque mais de 20.000 ícones de acervos abertos auditados com citações automáticas e exporte em SVG vetorial, PNG 300/600 DPI ou PDF — sem instalar nada e sem criar conta para testar.'}
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenEditor}
                  className="sf-focus flex items-center gap-2 rounded-xl bg-[#0b6e66] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(11,110,102,0.22)] transition-colors hover:bg-[#085952]"
                >
                  <span>{en ? 'Create figure now' : 'Criar figura agora'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="text-xs text-slate-500">
                  {en
                    ? 'Automatic local browser save (IndexedDB) + .scifig project file.'
                    : 'Salvamento automático local no navegador (IndexedDB) + arquivo .scifig.'}
                </span>
              </div>
            </div>

            {/* Clean Architectural Figure Preview */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
                <div className="mb-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-medium text-slate-800">{en ? 'Figure 1 — 180 × 105 mm' : 'Figura 1 — 180 × 105 mm'}</span>
                  <span className="tabular-nums">300 DPI · sRGB</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { label: 'A', sub: en ? 'Baseline' : 'Estágio basal', color: '#0b6e66', bg: '#e6f4f2' },
                    { label: 'B', sub: en ? 'Stimulus' : 'Estímulo', color: '#1d4ed8', bg: '#eff6ff' },
                    { label: 'C', sub: en ? 'Response' : 'Resposta', color: '#6d28d9', bg: '#f5f3ff' }
                  ].map((p) => (
                    <div
                      key={p.label}
                      className="flex h-36 flex-col justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5"
                    >
                      <span className="text-xs font-bold text-slate-900">{p.label}</span>
                      <div
                        className="mx-auto flex h-14 w-14 items-center justify-center rounded-full"
                        style={{ background: p.bg, border: `1.5px solid ${p.color}` }}
                        aria-hidden="true"
                      >
                        <div className="h-5 w-5 rounded-full" style={{ background: p.color, opacity: 0.75 }} />
                      </div>
                      <span className="text-center text-[10px] text-slate-600">{p.sub}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[10px] text-slate-500">
                  <span className="flex items-center gap-1 text-teal-800">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Automatic citations & credits' : 'Créditos gerados automaticamente'}
                  </span>
                  <span>SVG · PNG · PDF</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="recursos" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
              {en
                ? 'Built for the real pace of papers, theses, and presentations'
                : 'Feito para o ritmo real de artigos, teses e apresentações'}
            </h2>
            <div className="mt-8 grid gap-8 md:grid-cols-3">
              <div>
                <Layers className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  {en ? 'Panels A, B, C with Duplicate Stage' : 'Painéis A, B e C com Duplicar Etapa'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {en
                    ? 'Journal presets (85 mm, 180 mm, A4, 16:9). Clone an entire panel preserving relative coordinates to build experimental sequences in seconds.'
                    : 'Presets de periódicos (85 mm, 180 mm, A4, 16:9). Clone um painel inteiro preservando coordenadas relativas para montar sequências experimentais em segundos.'}
                </p>
              </div>
              <div>
                <Sparkles className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  {en ? 'Scientific typography & arrows' : 'Tipografia e setas científicas'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {en
                    ? 'Subscript (H₂O), superscript (Ca²⁺), Greek symbols, straight, orthogonal, and Bézier arrows with activation and inhibition (⊣) tips.'
                    : 'Subscrito (H₂O), sobrescrito (Ca²⁺), símbolos gregos, setas retas, ortogonais e curvas Bézier com pontas de ativação e inibição (⊣).'}
                </p>
              </div>
              <div>
                <FileCode2 className="h-5 w-5 text-teal-700" aria-hidden="true" />
                <h3 className="mt-3 text-base font-semibold text-slate-900">
                  {en ? 'Faithful editorial export' : 'Exportação editorial fiel'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {en
                    ? 'Generate clean SVG with isolated non-colliding IDs, 150/300/600 DPI PNG (optional transparency), and exact-size vector PDF.'
                    : 'Gere SVG limpo com IDs isolados sem colisões, PNG em 150/300/600 DPI (com fundo transparente opcional) e PDF vetorial nas medidas físicas exatas.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Federated Open Sources */}
        <section id="fontes" className="border-t border-slate-200 bg-[#f7f9fb] py-16">
          <div className="mx-auto max-w-6xl px-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
                  {en
                    ? 'Federated, sanitized library with automatic citations'
                    : 'Acervo federado, sanitizado e com créditos automáticos'}
                </h2>
                <p className="mt-2 max-w-[62ch] text-sm text-slate-600">
                  {en
                    ? 'Every icon carries verifiable source and license metadata. All SVGs are sanitized and normalized before rendering on canvas.'
                    : 'Nenhum ícone entra na figura sem origem e licença rastreáveis. Todos os SVGs são normalizados e sanitizados antes de aparecer no canvas.'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-medium text-teal-800">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>{en ? 'Protected against SVG scripts & ID collisions' : 'Proteção contra scripts e colisões SVG'}</span>
              </div>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { name: 'PhyloPic v2', license: 'CC0 / CC-BY', note: en ? '9,355 organism silhouettes' : '9.355 silhuetas de organismos' },
                { name: 'EMBL-EBI ChEMBL', license: 'CC-BY-SA 3.0', note: en ? '3,550+ 2D molecules & live lookup' : '3.550+ moléculas 2D + busca ao vivo' },
                { name: 'Reactome Icon Lib', license: 'CC-BY 4.0', note: en ? '2,571 pathway & cell symbols' : '2.571 símbolos de vias celulares' },
                { name: 'Bioicons', license: 'CC0 / CC-BY / MIT', note: en ? '1,430 open science SVG icons' : '1.430 ícones SVG indexados' },
                { name: 'Servier SMART', license: 'CC-BY 4.0', note: en ? '1,374 medical & anatomy vectors' : '1.374 vetores médicos' },
                { name: 'Health Icons', license: 'CC0 1.0', note: en ? '775 clinical & reproductive icons' : '775 ícones clínicos e reprodutivos' },
                { name: 'SciDraw (Zenodo)', license: 'CC-BY 4.0 + DOI', note: en ? '672 illustrations with Zenodo DOI' : '672 ilustrações com DOI Zenodo' },
                { name: 'Lab, SBOL & GHS', license: 'CC-BY / CC0 / MIT', note: en ? 'HPLC, glassware, genetics & safety' : 'HPLC, vidrarias, genética e segurança' }
              ].map((src) => (
                <div
                  key={src.name}
                  className="rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Database className="h-4 w-4 text-teal-700" aria-hidden="true" />
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {src.license}
                    </span>
                  </div>
                  <div className="mt-2.5 text-sm font-semibold text-slate-900">{src.name}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{src.note}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>{t('landing.footer.tagline')}</span>
          <button
            type="button"
            onClick={onOpenEditor}
            className="sf-focus rounded font-medium text-teal-700 hover:underline"
          >
            {t('landing.footer.openDirect')}
          </button>
        </div>
      </footer>
    </div>
  );
}
