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

interface FeaturedTemplateCard {
  id: string;
  namePt: string;
  nameEn: string;
  descPt: string;
  descEn: string;
}

/**
 * Lightweight static metadata + build-time SVG thumbnails (/templates/*.svg)
 * so the landing page never bundles `SCIENTIFIC_TEMPLATES` or `@scifig/editor-core`.
 */
const FEATURED_TEMPLATES: readonly FeaturedTemplateCard[] = [
  {
    id: 'signaling-pathway',
    namePt: 'Via de Sinalização Celular',
    nameEn: 'Cell Signaling Pathway',
    descPt: 'Membrana lipídica, receptor RTK, cascata Ras/MAPK, inibidor ⊣, núcleo e DNA.',
    descEn: 'Lipid bilayer, RTK receptor, Ras/MAPK cascade, ⊣ inhibitor, nucleus & DNA.'
  },
  {
    id: 'hplc-workflow',
    namePt: 'Fluxo Analítico HPLC-UV',
    nameEn: 'HPLC-UV Analytical Workflow',
    descPt: 'Preparo de amostra, bomba/injetor/coluna C18/UV e cromatograma com picos.',
    descEn: 'Sample prep, pump/injector/C18 column/UV detector and chromatogram.'
  },
  {
    id: 'western-blot',
    namePt: 'Fluxo Western Blot (ECL)',
    nameEn: 'Western Blot Workflow (ECL)',
    descPt: 'Eletroforese SDS-PAGE, transferência para membrana PVDF e quimioluminescência.',
    descEn: 'SDS-PAGE electrophoresis, PVDF membrane transfer & ECL imaging.'
  },
  {
    id: 'graphical-abstract',
    namePt: 'Graphical Abstract (16:9)',
    nameEn: 'Graphical Abstract (16:9)',
    descPt: 'Resumo gráfico panorâmico em 3 colunas (Hipótese → Método → Conclusão).',
    descEn: 'Wide 3-column summary (Hypothesis → Method → Main finding).'
  }
];

interface LandingPageProps {
  onOpenEditor: (templateId?: string) => void;
}

export function LandingPage({ onOpenEditor }: LandingPageProps) {
  const { locale, t } = useI18n();
  const en = locale === 'en';

  return (
    <div className="sf-scroll h-screen w-screen overflow-x-hidden overflow-y-auto bg-[#f7f9fb] text-slate-900">
      <a
        href="#main-content"
        className="sf-focus sr-only fixed top-2 left-2 z-50 rounded-lg bg-[#0b6e66] px-3 py-2 text-xs font-semibold text-white focus:not-sr-only"
      >
        {en ? 'Skip to main content' : 'Pular para o conteúdo principal'}
      </a>

      {/* Navigation (strictly fits 390px mobile without horizontal overflow) */}
      <header className="sticky top-0 z-10 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2">
            <SciRenderLogo size={32} />
            <SciRenderWordmark size="md" />
          </div>

          <nav
            className="flex shrink-0 items-center gap-2 text-sm text-slate-600 sm:gap-4"
            aria-label={en ? 'Main navigation' : 'Navegação principal'}
          >
            <a href="#templates" className="sf-focus hidden whitespace-nowrap rounded hover:text-slate-900 md:inline-flex">
              Templates
            </a>
            <a href="#recursos" className="sf-focus hidden whitespace-nowrap rounded hover:text-slate-900 md:inline-flex">
              {t('landing.nav.features')}
            </a>
            <a href="#fontes" className="sf-focus hidden whitespace-nowrap rounded hover:text-slate-900 lg:inline-flex">
              {t('landing.nav.sources')}
            </a>
            <ThemeToggle />
            <LanguageToggle />
            <button
              type="button"
              onClick={() => onOpenEditor()}
              className="sf-focus flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b6e66] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#085952] sm:px-4 sm:text-sm"
            >
              <span className="hidden sm:inline">{t('landing.nav.openEditor')}</span>
              <span className="sm:hidden">{en ? 'Editor' : 'Abrir'}</span>
              <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
            </button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <main id="main-content">
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-12 sm:px-6 lg:pt-20 lg:pb-16">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <h1 className="text-3xl font-semibold leading-[1.1] tracking-[-0.03em] text-slate-950 sm:text-5xl text-balance">
                {en
                  ? 'Publication-ready scientific figures, right in your browser.'
                  : 'Figuras científicas prontas para publicação, direto no navegador.'}
              </h1>
              <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-slate-600 sm:text-lg">
                {en
                  ? 'Build A, B, and C panels in real millimeters, search over 20,000 icons from audited open sources with automatic citations, and export to vector SVG, 300/600 DPI PNG, TIFF, EPS, or PDF — no install, no login required.'
                  : 'Monte painéis A, B e C em milímetros reais, busque mais de 20.000 ícones de acervos abertos auditados com citações automáticas e exporte em SVG vetorial, PNG 300/600 DPI, TIFF, EPS ou PDF — sem instalar nada e sem criar conta.'}
              </p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenEditor()}
                  className="sf-focus flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#0b6e66] px-6 py-3 text-sm font-semibold text-white shadow-[0_6px_18px_rgba(11,110,102,0.22)] transition-colors hover:bg-[#085952]"
                >
                  <span>{en ? 'Create figure now' : 'Criar figura agora'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <a
                  href="#templates"
                  className="sf-focus flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:border-teal-400 hover:bg-teal-50/50 hover:text-teal-800"
                >
                  <span>{en ? 'Browse templates' : 'Ver templates prontos'}</span>
                </a>
              </div>

              {/* Zero-friction trust hairline (facts only, no decorative KPI boxes) */}
              <ul className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200/90 pt-4 text-xs font-medium text-slate-600">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
                  <span>{en ? '100% free & MIT open source' : '100% gratuito e open source (MIT)'}</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
                  <span>{en ? 'No watermark or login' : 'Sem marca d’água e sem login'}</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
                  <span>{en ? '15 citation styles (ABNT/APA/Nature)' : '15 estilos de citação (ABNT/APA/Nature)'}</span>
                </li>
              </ul>
            </div>

            {/* Publication-grade Scientific Mechanism Preview (RTK / MAPK → Nucleus) */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
                <div className="mb-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="font-medium text-slate-800">
                    {en ? 'Figure 1 — RTK / MAPK Pathway (180 × 105 mm)' : 'Figura 1 — Via RTK / MAPK (180 × 105 mm)'}
                  </span>
                  <span className="tabular-nums">300 DPI · sRGB</span>
                </div>

                {/* Crisp inline scientific mechanism SVG */}
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#f8fafc] p-1">
                  <svg
                    viewBox="0 0 460 220"
                    className="block h-auto w-full"
                    role="img"
                    aria-label={
                      en
                        ? 'Scientific signaling mechanism showing ligand binding RTK receptor on lipid bilayer, Ras-MAPK phosphorylation cascade with inhibitor, and nuclear DNA transcription'
                        : 'Mecanismo científico mostrando ligante no receptor RTK na bicamada lipídica, cascata de fosforilação Ras-MAPK com inibidor e transcrição de DNA no núcleo'
                    }
                  >
                    <defs>
                      <marker id="lp-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#1e3a8a" />
                      </marker>
                      <marker id="lp-arrow-teal" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0f766e" />
                      </marker>
                      <marker id="lp-arrow-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#6d28d9" />
                      </marker>
                    </defs>

                    {/* Subtle panel frames A / B / C */}
                    <rect x="6" y="6" width="142" height="208" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
                    <rect x="156" y="6" width="148" height="208" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
                    <rect x="312" y="6" width="142" height="208" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />

                    {/* Panel labels */}
                    <text x="15" y="22" fontSize="11" fontWeight="700" fill="#0f172a">A</text>
                    <text x="165" y="22" fontSize="11" fontWeight="700" fill="#0f172a">B</text>
                    <text x="321" y="22" fontSize="11" fontWeight="700" fill="#0f172a">C</text>

                    <text x="77" y="22" fontSize="8" fontWeight="600" fill="#64748b" textAnchor="middle">
                      {en ? 'Receptor Activation' : 'Ativação do Receptor'}
                    </text>
                    <text x="230" y="22" fontSize="8" fontWeight="600" fill="#64748b" textAnchor="middle">
                      {en ? 'MAPK Cascade' : 'Cascata MAPK'}
                    </text>
                    <text x="383" y="22" fontSize="8" fontWeight="600" fill="#64748b" textAnchor="middle">
                      {en ? 'Gene Transcription' : 'Transcrição Gênica'}
                    </text>

                    {/* Panel A: Phospholipid Bilayer + Ligand + RTK Dimer */}
                    <g opacity="0.95">
                      {[16, 26, 36, 46, 98, 108, 118, 128, 138].map((x) => (
                        <g key={x}>
                          <line x1={x - 1.5} y1="78" x2={x - 1.5} y2="91" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <line x1={x + 1.5} y1="78" x2={x + 1.5} y2="91" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <circle cx={x} cy="75" r="3.6" fill="#99f6e4" stroke="#0f766e" strokeWidth="1" />
                          <line x1={x - 1.5} y1="108" x2={x - 1.5} y2="95" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <line x1={x + 1.5} y1="108" x2={x + 1.5} y2="95" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <circle cx={x} cy="111" r="3.6" fill="#99f6e4" stroke="#0f766e" strokeWidth="1" />
                        </g>
                      ))}
                    </g>

                    {/* Ligand */}
                    <circle cx="72" cy="48" r="10" fill="#fef3c7" stroke="#d97706" strokeWidth="1.6" />
                    <text x="72" y="51" fontSize="6.5" fontWeight="700" fill="#92400e" textAnchor="middle">EGF</text>
                    <line x1="72" y1="60" x2="72" y2="69" stroke="#d97706" strokeWidth="1.4" markerEnd="url(#lp-arrow-teal)" />

                    {/* Transmembrane RTK Dimer */}
                    <rect x="57" y="70" width="12" height="58" rx="6" fill="#0f766e" stroke="#064e4b" strokeWidth="1.1" />
                    <rect x="75" y="70" width="12" height="58" rx="6" fill="#0d9488" stroke="#064e4b" strokeWidth="1.1" />
                    {/* Phosphorylation tags (P) */}
                    <circle cx="54" cy="124" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" />
                    <text x="54" y="126.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>
                    <circle cx="90" cy="124" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" />
                    <text x="90" y="126.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>

                    {/* Cytosolic Ras-GTP */}
                    <rect x="44" y="150" width="56" height="26" rx="9" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.4" />
                    <text x="72" y="165.5" fontSize="7.6" fontWeight="700" fill="#075985" textAnchor="middle">Ras–GTP</text>
                    <line x1="72" y1="129" x2="72" y2="147" stroke="#0f766e" strokeWidth="1.5" markerEnd="url(#lp-arrow-teal)" />

                    {/* Scale bar in Panel A */}
                    <rect x="18" y="196" width="32" height="2.5" fill="#0f172a" rx="1" />
                    <text x="34" y="192" fontSize="6" fontWeight="700" fill="#334155" textAnchor="middle">20 nm</text>

                    {/* Panel B: Kinase Cascade + Inhibitor T-bar */}
                    <rect x="194" y="48" width="72" height="28" rx="8" fill="#dbeafe" stroke="#1d4ed8" strokeWidth="1.4" />
                    <text x="230" y="64.5" fontSize="8" fontWeight="700" fill="#1e3a8a" textAnchor="middle">Raf</text>

                    <rect x="194" y="100" width="72" height="28" rx="8" fill="#e0e7ff" stroke="#4338ca" strokeWidth="1.4" />
                    <text x="230" y="116.5" fontSize="8" fontWeight="700" fill="#312e81" textAnchor="middle">MEK1/2</text>

                    <rect x="194" y="152" width="72" height="28" rx="8" fill="#ede9fe" stroke="#6d28d9" strokeWidth="1.4" />
                    <text x="230" y="168.5" fontSize="8" fontWeight="700" fill="#4c1d95" textAnchor="middle">ERK1/2</text>

                    {/* Phosphorylation P badges */}
                    <circle cx="268" cy="100" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" />
                    <text x="268" y="102.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>
                    <circle cx="268" cy="152" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" />
                    <text x="268" y="154.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>

                    {/* Cascade arrows */}
                    <path d="M 100 163 C 138 163, 148 62, 191 62" fill="none" stroke="#1e3a8a" strokeWidth="1.5" markerEnd="url(#lp-arrow)" />
                    <line x1="230" y1="76" x2="230" y2="97" stroke="#1e3a8a" strokeWidth="1.5" markerEnd="url(#lp-arrow)" />
                    <line x1="230" y1="128" x2="230" y2="149" stroke="#1e3a8a" strokeWidth="1.5" markerEnd="url(#lp-arrow)" />

                    {/* Red drug inhibitor with T-bar */}
                    <rect x="163" y="128" width="24" height="16" rx="4" fill="#fee2e2" stroke="#dc2626" strokeWidth="1.2" />
                    <text x="175" y="138.2" fontSize="5.6" fontWeight="700" fill="#991b1b" textAnchor="middle">Inib.</text>
                    <line x1="175" y1="128" x2="175" y2="114" stroke="#dc2626" strokeWidth="1.3" />
                    <line x1="175" y1="114" x2="191" y2="114" stroke="#dc2626" strokeWidth="1.3" />
                    <line x1="191" y1="108" x2="191" y2="120" stroke="#dc2626" strokeWidth="1.8" strokeLinecap="round" />

                    {/* Arrow from ERK to Nucleus */}
                    <path d="M 266 166 C 296 166, 294 128, 326 128" fill="none" stroke="#6d28d9" strokeWidth="1.5" strokeDasharray="3.5 2.5" markerEnd="url(#lp-arrow-purple)" />

                    {/* Panel C: Dashed Nucleus + DNA Double Helix + mRNA */}
                    <ellipse cx="383" cy="126" rx="58" ry="66" fill="#f5f3ff" stroke="#7c3aed" strokeWidth="1.6" strokeDasharray="5 3" />
                    <text x="383" y="79" fontSize="7.4" fontWeight="700" fill="#5b21b6" textAnchor="middle">
                      {en ? 'Nucleus' : 'Núcleo'}
                    </text>

                    {/* Double helix DNA strands */}
                    <g strokeLinecap="round">
                      {[344, 353, 362, 371, 380, 389, 398, 407, 416].map((x, i) => {
                        const y1 = 114 + Math.sin(i * 0.85) * 11;
                        const y2 = 114 - Math.sin(i * 0.85) * 11;
                        const colors = ['#0f766e', '#d97706', '#1d4ed8', '#be123c'];
                        return (
                          <line key={x} x1={x} y1={y1} x2={x} y2={y2} stroke={colors[i % colors.length]} strokeWidth="1.7" opacity="0.85" />
                        );
                      })}
                      <path d="M 339 114 Q 353 96, 368 114 T 398 114 T 425 114" fill="none" stroke="#1d4ed8" strokeWidth="2.1" />
                      <path d="M 339 114 Q 353 132, 368 114 T 398 114 T 425 114" fill="none" stroke="#0284c7" strokeWidth="2.1" />
                    </g>

                    {/* mRNA output */}
                    <path d="M 358 145 Q 372 136, 384 145 T 410 145" fill="none" stroke="#0f766e" strokeWidth="1.9" strokeLinecap="round" />
                    <text x="383" y="164" fontSize="7.2" fontWeight="700" fill="#0f766e" textAnchor="middle">
                      mRNA ↑
                    </text>
                    <text x="383" y="176" fontSize="6.5" fontWeight="600" fill="#4c1d95" textAnchor="middle">
                      {en ? 'Target genes' : 'Genes-alvo'}
                    </text>

                    <text x="230" y="202" fontSize="6.8" fill="#64748b" textAnchor="middle">
                      {en ? 'Editable vector elements · Magnetic arrows · Path brushes' : 'Vetores editáveis · Setas magnéticas · Pincéis paramétricos'}
                    </text>
                  </svg>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[10px] text-slate-500">
                  <span className="flex items-center gap-1 text-teal-800">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {en ? 'Automatic citations & credits' : 'Créditos gerados automaticamente'}
                  </span>
                  <span>SVG · PNG · TIFF · EPS · PDF</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Template Quick-Start Strip (Conversion driver: 1 click straight into editable figure) */}
        <section id="templates" className="border-t border-slate-200 bg-white py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
                  {en ? 'Start from an editable scientific template' : 'Comece direto de um template editável'}
                </h2>
                <p className="mt-1.5 max-w-[60ch] text-sm text-slate-600">
                  {en
                    ? 'Click any layout below to open it right in SciRender Studio — 12 ready scientific templates included.'
                    : 'Clique em qualquer modelo abaixo para abrir direto no editor — 12 templates científicos prontos.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenEditor()}
                className="sf-focus inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg text-xs font-semibold text-teal-700 hover:underline"
              >
                <span>{en ? 'Start from blank figure' : 'Começar do zero'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURED_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onOpenEditor(tpl.id)}
                  className="sf-focus group flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition-[border-color,box-shadow] hover:border-teal-500 hover:bg-white hover:shadow-[0_10px_24px_rgba(11,110,102,0.10)]"
                >
                  <div className="h-32 w-full overflow-hidden rounded-lg border border-slate-200/90 bg-white p-1 transition-colors group-hover:border-teal-200">
                    <img
                      src={`/templates/${tpl.id}.svg`}
                      alt={en ? tpl.nameEn : tpl.namePt}
                      width={240}
                      height={140}
                      loading="lazy"
                      className="block h-full w-full object-contain"
                    />
                  </div>
                  <div className="mt-3 text-sm font-semibold text-slate-900">
                    {en ? tpl.nameEn : tpl.namePt}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-slate-600">
                    {en ? tpl.descEn : tpl.descPt}
                  </div>
                  <span className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700">
                    {en ? 'Open in editor' : 'Editar este template'}
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="recursos" className="border-t border-slate-200 bg-[#f7f9fb] py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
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
        <section id="fontes" className="border-t border-slate-200 bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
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

        {/* Visible FAQ matching JSON-LD FAQPage schema */}
        <section id="faq" className="border-t border-slate-200 bg-[#f7f9fb] py-14">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
              {en ? 'Frequently asked questions' : 'Perguntas frequentes'}
            </h2>
            <div className="mt-6 space-y-3">
              {(en
                ? [
                    {
                      q: 'Is SciRender really free?',
                      a: 'Yes. SciRender is 100% free and open source (MIT license), with no watermark and no export limits.'
                    },
                    {
                      q: 'Is SciRender a BioRender alternative?',
                      a: 'Yes. It offers real-millimeter A/B/C panels, 20,000+ open icons and chemical molecules, magnetic arrows, parametric DNA/membrane/vessel brushes, and editorial SVG, PNG 600 DPI, TIFF, EPS, and PDF exports.'
                    },
                    {
                      q: 'Do I need to create an account or log in?',
                      a: 'No. Everything runs local-first in your browser (IndexedDB), keeping your projects and uploads private on your device.'
                    },
                    {
                      q: 'Can I use SciRender figures in scientific papers?',
                      a: 'Yes. Every icon tracks its source, author, and license, and SciRender generates ready citations in 15 styles (ABNT, APA 7, Vancouver, Nature, ACS, IEEE, BibTeX, RIS, and more).'
                    }
                  ]
                : [
                    {
                      q: 'O SciRender é realmente gratuito?',
                      a: 'Sim. O SciRender é 100% gratuito e de código aberto (licença MIT), sem marca d’água e sem limite de exportações.'
                    },
                    {
                      q: 'O SciRender é uma alternativa ao BioRender?',
                      a: 'Sim. Oferece painéis A/B/C em milímetros reais, mais de 20.000 ícones e moléculas de 12 fontes abertas, setas magnéticas, pincéis paramétricos de DNA/membrana/vasos e exportação SVG, PNG 600 DPI, TIFF, EPS e PDF.'
                    },
                    {
                      q: 'Preciso criar conta ou fazer login?',
                      a: 'Não. Tudo funciona em modo local-first no seu navegador (IndexedDB), mantendo projetos e uploads privados no seu dispositivo.'
                    },
                    {
                      q: 'Posso usar as figuras criadas em artigos científicos?',
                      a: 'Sim. Cada ícone mantém origem, autor e licença rastreáveis, com geração automática de citações em 15 padrões (ABNT, APA 7, Vancouver, Nature, ACS, IEEE, BibTeX, RIS e outros).'
                    }
                  ]
              ).map((item) => (
                <details
                  key={item.q}
                  className="group rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 open:bg-white"
                >
                  <summary className="sf-focus cursor-pointer text-sm font-semibold text-slate-900">
                    {item.q}
                  </summary>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <span>{t('landing.footer.tagline')}</span>
          <div className="flex items-center gap-4">
            <a
              href="https://github.com/douglaslemes18/SciRender"
              target="_blank"
              rel="noopener noreferrer"
              className="sf-focus rounded hover:text-slate-900"
            >
              GitHub (MIT)
            </a>
            <button
              type="button"
              onClick={() => onOpenEditor()}
              className="sf-focus rounded font-medium text-teal-700 hover:underline"
            >
              {t('landing.footer.openDirect')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
