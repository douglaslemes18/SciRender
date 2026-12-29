import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileCode2,
  Layers,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
  X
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

/** Evaluates CSS cubic-bezier(x1, y1, x2, y2) at normalized time x ∈ [0, 1]. */
function evalCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  const tClamp = Math.max(0, Math.min(1, x));
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleDX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;

  let t = tClamp;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - tClamp;
    const dx = sampleDX(t);
    if (Math.abs(err) < 1e-5 || Math.abs(dx) < 1e-6) break;
    t -= err / dx;
  }
  t = Math.max(0, Math.min(1, t));
  return sampleY(t);
}

interface LandingPageProps {
  onOpenEditor: (templateId?: string) => void;
}

export function LandingPage({ onOpenEditor }: LandingPageProps) {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const [videoModalOpen, setVideoModalOpen] = useState(false);
  const [heroAnimKey, setHeroAnimKey] = useState(0);
  const [heroForceAnim, setHeroForceAnim] = useState(true);
  const arrow1Ref = useRef<SVGPathElement | null>(null);
  const arrow2Ref = useRef<SVGPathElement | null>(null);
  const mask2Ref = useRef<SVGPathElement | null>(null);
  const tip1Ref = useRef<SVGGElement | null>(null);
  const tip2Ref = useRef<SVGGElement | null>(null);
  const cursorRef = useRef<HTMLDivElement | null>(null);

  // Gentle auto-loop (6.2s build + 3.6s pause) when motion is allowed and tab is visible
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced && !heroForceAnim) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setHeroAnimKey((k) => k + 1);
      }
    }, 9800);
    return () => window.clearInterval(timer);
  }, [heroForceAnim]);

  // Lock BOTH the pointing-finger cursor AND the 2 slow curved arrows to the exact same rAF tick
  useEffect(() => {
    const cursorEl = cursorRef.current;
    const p1 = arrow1Ref.current;
    const p2 = arrow2Ref.current;
    const m2 = mask2Ref.current;
    const t1 = tip1Ref.current;
    const t2 = tip2Ref.current;
    if (!cursorEl) return;

    const len1 = p1 ? p1.getTotalLength() : 1;
    const len2 = p2 ? p2.getTotalLength() : 1;

    const setTip = (
      tipEl: SVGGElement | null,
      pathEl: SVGPathElement | null,
      len: number,
      dist: number,
      opacity: number
    ) => {
      if (!tipEl || !pathEl) return;
      const d = Math.max(0, Math.min(len, dist));
      const pt = pathEl.getPointAtLength(d);
      const a = pathEl.getPointAtLength(Math.max(0, d - 1.2));
      const b = pathEl.getPointAtLength(Math.min(len, d + 1.2));
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      tipEl.setAttribute('transform', `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}) rotate(${angle.toFixed(2)})`);
      tipEl.style.opacity = String(opacity);
    };

    const setArrowProgress = (
      strokeEl: SVGPathElement | null,
      len: number,
      eased: number,
      opacity: number
    ) => {
      if (!strokeEl) return;
      strokeEl.style.strokeDasharray = `${len}`;
      strokeEl.style.strokeDashoffset = `${len * (1 - eased)}`;
      strokeEl.style.opacity = String(opacity);
    };

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced && !heroForceAnim) {
      cursorEl.style.opacity = '0';
      setArrowProgress(p1, len1, 1, 1);
      setArrowProgress(m2, len2, 1, 1);
      setTip(t1, p1, len1, len1, 1);
      setTip(t2, p2, len2, len2, 1);
      return;
    }

    const startTime = performance.now();
    let rafId = 0;

    const placeCursor = (svgX: number, svgY: number, opacity: number, scale: number) => {
      cursorEl.style.left = `${(svgX / 460) * 100}%`;
      cursorEl.style.top = `${(svgY / 220) * 100}%`;
      cursorEl.style.opacity = String(opacity);
      cursorEl.style.transform = `translate(-9px, -2px) scale(${scale.toFixed(3)})`;
    };

    // Initial state: both arrows & cursor hidden at start of each replay
    placeCursor(100, 163, 0, 1);
    setArrowProgress(p1, len1, 0, 0);
    setArrowProgress(m2, len2, 0, 0);
    setTip(t1, p1, len1, 0, 0);
    setTip(t2, p2, len2, 0, 0);

    const tick = (now: number) => {
      const elapsed = (now - startTime) / 1000;

      // ── Arrow 1: Ras–GTP → Raf (cursor speed kept identical: 1.45s → 2.80s) ──
      if (elapsed < 1.25) {
        setArrowProgress(p1, len1, 0, 0);
        setTip(t1, p1, len1, 0, 0);
      } else if (elapsed < 1.45) {
        const u = (elapsed - 1.25) / 0.2;
        setArrowProgress(p1, len1, 0, 0);
        setTip(t1, p1, len1, 0, 0);
        placeCursor(100, 163, u, 1.12 - 0.16 * u);
      } else if (elapsed <= 2.80) {
        const raw = (elapsed - 1.45) / 1.35;
        const eased = evalCubicBezier(raw, 0.4, 0, 0.2, 1);
        const dist = eased * len1;
        setArrowProgress(p1, len1, eased, 1);
        setTip(t1, p1, len1, dist, Math.min(1, raw * 8));
        if (p1) {
          const pt = p1.getPointAtLength(dist);
          placeCursor(pt.x, pt.y, 1, 0.94);
        }
      } else {
        setArrowProgress(p1, len1, 1, 1);
        setTip(t1, p1, len1, len1, 1);
        if (elapsed <= 3.02) {
          const u = (elapsed - 2.80) / 0.22;
          placeCursor(191, 62, Math.max(0, 1 - u), 0.94 + 0.12 * u);
        }
      }

      // ── Arrow 2: ERK1/2 → Nucleus (cursor speed kept identical: 4.40s → 5.65s) ──
      if (elapsed < 4.20) {
        setArrowProgress(m2, len2, 0, 0);
        setTip(t2, p2, len2, 0, 0);
      } else if (elapsed < 4.40) {
        const u = (elapsed - 4.20) / 0.2;
        setArrowProgress(m2, len2, 0, 0);
        setTip(t2, p2, len2, 0, 0);
        placeCursor(266, 166, u, 1.12 - 0.16 * u);
      } else if (elapsed <= 5.65) {
        const raw = (elapsed - 4.40) / 1.25;
        const eased = evalCubicBezier(raw, 0.35, 0, 0.2, 1);
        const dist = eased * len2;
        setArrowProgress(m2, len2, eased, 1);
        setTip(t2, p2, len2, dist, Math.min(1, raw * 8));
        if (p2) {
          const pt = p2.getPointAtLength(dist);
          placeCursor(pt.x, pt.y, 1, 0.94);
        }
      } else {
        setArrowProgress(m2, len2, 1, 1);
        setTip(t2, p2, len2, len2, 1);
        if (elapsed <= 5.87) {
          const u = (elapsed - 5.65) / 0.22;
          placeCursor(326, 128, Math.max(0, 1 - u), 0.94 + 0.12 * u);
        }
      }

      // Cursor strictly hidden outside the 2 drag windows
      if (elapsed < 1.25 || (elapsed > 3.02 && elapsed < 4.20) || elapsed > 5.87) {
        cursorEl.style.opacity = '0';
      }

      if (elapsed < 6.0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        cursorEl.style.opacity = '0';
        setArrowProgress(p1, len1, 1, 1);
        setArrowProgress(m2, len2, 1, 1);
        setTip(t1, p1, len1, len1, 1);
        setTip(t2, p2, len2, len2, 1);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [heroAnimKey, heroForceAnim]);

  const step = (delaySec: number, durSec = 0.42): CSSProperties =>
    ({ '--t': `${delaySec}s`, '--d': `${durSec}s` }) as CSSProperties;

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

            {/* Publication-grade Scientific Mechanism Preview (gentle 5s item-by-item assembly) */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
                <div className="mb-3 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-medium text-slate-800">
                    {en ? 'Figure 1 — RTK / MAPK Pathway (180 × 105 mm)' : 'Figura 1 — Via RTK / MAPK (180 × 105 mm)'}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums">300 DPI · sRGB</span>
                    <button
                      type="button"
                      onClick={() => {
                        setHeroForceAnim(true);
                        setHeroAnimKey((k) => k + 1);
                      }}
                      title={en ? 'Replay animation (5s)' : 'Repetir animação (5s)'}
                      aria-label={en ? 'Replay diagram animation' : 'Repetir animação do diagrama'}
                      className="sf-focus inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-teal-400 hover:bg-teal-50 hover:text-teal-700"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Crisp inline scientific mechanism SVG — assembles smoothly over 6.2s */}
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-[#f8fafc] p-1">
                  <svg
                    key={heroAnimKey}
                    data-force-animate={heroForceAnim ? 'true' : undefined}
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
                      <mask id="lp-mask-dashed-erk">
                        <path
                          ref={mask2Ref}
                          d="M 266 166 C 296 166, 294 128, 326 128"
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="12"
                          strokeLinecap="butt"
                          style={{ opacity: 0 }}
                        />
                      </mask>
                      <clipPath id="lp-clip-mrna">
                        <rect x="355" y="132" width="60" height="26" className="sf-hero-wipe-x" style={step(5.85, 0.34)} />
                      </clipPath>
                    </defs>

                    {/* 0.00s - 0.48s: Subtle panel frames A / B / C */}
                    <g className="sf-hero-fade" style={step(0.0, 0.45)}>
                      <rect x="6" y="6" width="142" height="208" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
                      <text x="15" y="22" fontSize="11" fontWeight="700" fill="#0f172a">A</text>
                      <text x="77" y="22" fontSize="8" fontWeight="600" fill="#64748b" textAnchor="middle">
                        {en ? 'Receptor Activation' : 'Ativação do Receptor'}
                      </text>
                    </g>
                    <g className="sf-hero-fade" style={step(0.14, 0.45)}>
                      <rect x="156" y="6" width="148" height="208" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
                      <text x="165" y="22" fontSize="11" fontWeight="700" fill="#0f172a">B</text>
                      <text x="230" y="22" fontSize="8" fontWeight="600" fill="#64748b" textAnchor="middle">
                        {en ? 'MAPK Cascade' : 'Cascata MAPK'}
                      </text>
                    </g>
                    <g className="sf-hero-fade" style={step(0.28, 0.45)}>
                      <rect x="312" y="6" width="142" height="208" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
                      <text x="321" y="22" fontSize="11" fontWeight="700" fill="#0f172a">C</text>
                      <text x="383" y="22" fontSize="8" fontWeight="600" fill="#64748b" textAnchor="middle">
                        {en ? 'Gene Transcription' : 'Transcrição Gênica'}
                      </text>
                    </g>

                    {/* 0.30s - 0.85s: Phospholipid Bilayer rippling in column-by-column */}
                    <g>
                      {[16, 26, 36, 46, 98, 108, 118, 128, 138].map((x, idx) => (
                        <g
                          key={x}
                          className="sf-hero-item"
                          style={step(0.28 + idx * 0.045, 0.44)}
                        >
                          <line x1={x - 1.5} y1="78" x2={x - 1.5} y2="91" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <line x1={x + 1.5} y1="78" x2={x + 1.5} y2="91" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <circle cx={x} cy="75" r="3.6" fill="#99f6e4" stroke="#0f766e" strokeWidth="1" />
                          <line x1={x - 1.5} y1="108" x2={x - 1.5} y2="95" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <line x1={x + 1.5} y1="108" x2={x + 1.5} y2="95" stroke="#0f766e" strokeWidth="0.9" opacity="0.65" />
                          <circle cx={x} cy="111" r="3.6" fill="#99f6e4" stroke="#0f766e" strokeWidth="1" />
                        </g>
                      ))}
                    </g>

                    {/* 0.58s: Transmembrane RTK Dimer blooms into membrane */}
                    <g className="sf-hero-bloom" style={step(0.58, 0.56)}>
                      <rect x="57" y="70" width="12" height="58" rx="6" fill="#0f766e" stroke="#064e4b" strokeWidth="1.1" />
                      <rect x="75" y="70" width="12" height="58" rx="6" fill="#0d9488" stroke="#064e4b" strokeWidth="1.1" />
                    </g>

                    {/* 0.80s: EGF Ligand drops gently from above + floats subtly when settled */}
                    <g className="sf-hero-drop" style={step(0.80, 0.58)}>
                      <g className="sf-hero-alive" style={step(5.0, 3.4)}>
                        <circle cx="72" cy="48" r="10" fill="#fef3c7" stroke="#d97706" strokeWidth="1.6" />
                        <text x="72" y="51" fontSize="6.5" fontWeight="700" fill="#92400e" textAnchor="middle">EGF</text>
                      </g>
                    </g>

                    {/* Quick EGF → RTK arrow */}
                    <line
                      x1="72"
                      y1="60"
                      x2="72"
                      y2="69"
                      stroke="#d97706"
                      strokeWidth="1.4"
                      pathLength={1}
                      markerEnd="url(#lp-arrow-teal)"
                      className="sf-hero-draw"
                      style={step(0.92, 0.22)}
                    />

                    {/* Phosphorylation tags (P) */}
                    <g className="sf-hero-bloom" style={step(1.04, 0.34)}>
                      <circle cx="54" cy="124" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" className="sf-hero-pulse" style={step(6.2, 2.6)} />
                      <text x="54" y="126.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>
                      <circle cx="90" cy="124" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" className="sf-hero-pulse" style={step(6.4, 2.6)} />
                      <text x="90" y="126.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>
                    </g>

                    {/* Quick RTK → Ras-GTP arrow */}
                    <line
                      x1="72"
                      y1="129"
                      x2="72"
                      y2="147"
                      stroke="#0f766e"
                      strokeWidth="1.5"
                      pathLength={1}
                      markerEnd="url(#lp-arrow-teal)"
                      className="sf-hero-draw"
                      style={step(1.12, 0.24)}
                    />

                    {/* Cytosolic Ras-GTP + scale bar */}
                    <g className="sf-hero-item" style={step(1.20, 0.36)}>
                      <rect x="44" y="150" width="56" height="26" rx="9" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1.4" />
                      <text x="72" y="165.5" fontSize="7.6" fontWeight="700" fill="#075985" textAnchor="middle">Ras–GTP</text>
                    </g>
                    <g className="sf-hero-fade" style={step(1.28, 0.30)}>
                      <rect x="18" y="196" width="32" height="2.5" fill="#0f172a" rx="1" />
                      <text x="34" y="192" fontSize="6" fontWeight="700" fill="#334155" textAnchor="middle">20 nm</text>
                    </g>

                    {/* SLOW PULL #1: Curved arrow Ras-GTP → Raf (synced 1:1 with cursor via rAF) */}
                    <path
                      ref={arrow1Ref}
                      d="M 100 163 C 138 163, 148 62, 191 62"
                      fill="none"
                      stroke="#1e3a8a"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      style={{ opacity: 0 }}
                    />
                    <g ref={tip1Ref} style={{ opacity: 0 }}>
                      <path d="M -5.5 -3.6 L 2.5 0 L -5.5 3.6 z" fill="#1e3a8a" />
                    </g>

                    {/* Raf */}
                    <g className="sf-hero-item" style={step(2.68, 0.36)}>
                      <rect x="194" y="48" width="72" height="28" rx="8" fill="#dbeafe" stroke="#1d4ed8" strokeWidth="1.4" />
                      <text x="230" y="64.5" fontSize="8" fontWeight="700" fill="#1e3a8a" textAnchor="middle">Raf</text>
                    </g>

                    {/* Quick Raf → MEK1/2 arrow */}
                    <line
                      x1="230"
                      y1="76"
                      x2="230"
                      y2="97"
                      stroke="#1e3a8a"
                      strokeWidth="1.5"
                      pathLength={1}
                      markerEnd="url(#lp-arrow)"
                      className="sf-hero-draw"
                      style={step(3.00, 0.24)}
                    />

                    {/* MEK1/2 + P */}
                    <g className="sf-hero-item" style={step(3.18, 0.34)}>
                      <rect x="194" y="100" width="72" height="28" rx="8" fill="#e0e7ff" stroke="#4338ca" strokeWidth="1.4" />
                      <text x="230" y="116.5" fontSize="8" fontWeight="700" fill="#312e81" textAnchor="middle">MEK1/2</text>
                      <circle cx="268" cy="100" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" />
                      <text x="268" y="102.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>
                    </g>

                    {/* Drug inhibitor + quick T-bar */}
                    <g className="sf-hero-slide-l" style={step(3.45, 0.34)}>
                      <rect x="163" y="128" width="24" height="16" rx="4" fill="#fee2e2" stroke="#dc2626" strokeWidth="1.2" />
                      <text x="175" y="138.2" fontSize="5.6" fontWeight="700" fill="#991b1b" textAnchor="middle">Inib.</text>
                    </g>
                    <g className="sf-hero-fade" style={step(3.62, 0.20)}>
                      <path
                        d="M 175 128 L 175 114 L 191 114"
                        fill="none"
                        stroke="#dc2626"
                        strokeWidth="1.3"
                        pathLength={1}
                        className="sf-hero-draw"
                        style={step(3.60, 0.24)}
                      />
                      <line
                        x1="191"
                        y1="108"
                        x2="191"
                        y2="120"
                        stroke="#dc2626"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        className="sf-hero-fade"
                        style={step(3.80, 0.14)}
                      />
                    </g>

                    {/* Quick MEK1/2 → ERK1/2 arrow */}
                    <line
                      x1="230"
                      y1="128"
                      x2="230"
                      y2="149"
                      stroke="#1e3a8a"
                      strokeWidth="1.5"
                      pathLength={1}
                      markerEnd="url(#lp-arrow)"
                      className="sf-hero-draw"
                      style={step(3.86, 0.24)}
                    />

                    {/* ERK1/2 + P */}
                    <g className="sf-hero-item" style={step(4.02, 0.34)}>
                      <rect x="194" y="152" width="72" height="28" rx="8" fill="#ede9fe" stroke="#6d28d9" strokeWidth="1.4" />
                      <text x="230" y="168.5" fontSize="8" fontWeight="700" fill="#4c1d95" textAnchor="middle">ERK1/2</text>
                      <circle cx="268" cy="152" r="6" fill="#fef08a" stroke="#ca8a04" strokeWidth="1.1" />
                      <text x="268" y="154.5" fontSize="6.2" fontWeight="700" fill="#854d0e" textAnchor="middle">P</text>
                    </g>

                    {/* SLOW PULL #2: Dashed arrow ERK1/2 → Nucleus (synced 1:1 with cursor via rAF mask) */}
                    <g mask="url(#lp-mask-dashed-erk)">
                      <path
                        ref={arrow2Ref}
                        d="M 266 166 C 296 166, 294 128, 326 128"
                        fill="none"
                        stroke="#6d28d9"
                        strokeWidth="1.5"
                        strokeDasharray="3.5 2.5"
                      />
                    </g>
                    <g ref={tip2Ref} style={{ opacity: 0 }}>
                      <path d="M -5.5 -3.6 L 2.5 0 L -5.5 3.6 z" fill="#6d28d9" />
                    </g>

                    {/* Dashed Nucleus */}
                    <g className="sf-hero-bloom" style={step(5.48, 0.42)}>
                      <ellipse cx="383" cy="126" rx="58" ry="66" fill="#f5f3ff" stroke="#7c3aed" strokeWidth="1.6" strokeDasharray="5 3" />
                      <text x="383" y="79" fontSize="7.4" fontWeight="700" fill="#5b21b6" textAnchor="middle">
                        {en ? 'Nucleus' : 'Núcleo'}
                      </text>
                    </g>

                    {/* Double helix DNA strands */}
                    <g strokeLinecap="round">
                      {[344, 353, 362, 371, 380, 389, 398, 407, 416].map((x, i) => {
                        const y1 = 114 + Math.sin(i * 0.85) * 11;
                        const y2 = 114 - Math.sin(i * 0.85) * 11;
                        const colors = ['#0f766e', '#d97706', '#1d4ed8', '#be123c'];
                        return (
                          <line
                            key={x}
                            x1={x}
                            y1={y1}
                            x2={x}
                            y2={y2}
                            stroke={colors[i % colors.length]}
                            strokeWidth="1.7"
                            opacity="0.85"
                            className="sf-hero-item"
                            style={step(5.60 + i * 0.025, 0.28)}
                          />
                        );
                      })}
                      <path d="M 339 114 Q 353 96, 368 114 T 398 114 T 425 114" fill="none" stroke="#1d4ed8" strokeWidth="2.1" pathLength={1} className="sf-hero-draw" style={step(5.62, 0.34)} />
                      <path d="M 339 114 Q 353 132, 368 114 T 398 114 T 425 114" fill="none" stroke="#0284c7" strokeWidth="2.1" pathLength={1} className="sf-hero-draw" style={step(5.68, 0.34)} />
                    </g>

                    {/* mRNA wave + Target genes */}
                    <g clipPath="url(#lp-clip-mrna)">
                      <path d="M 358 145 Q 372 136, 384 145 T 410 145" fill="none" stroke="#0f766e" strokeWidth="1.9" strokeLinecap="round" />
                    </g>
                    <g className="sf-hero-item" style={step(5.88, 0.32)}>
                      <text x="383" y="164" fontSize="7.2" fontWeight="700" fill="#0f766e" textAnchor="middle" className="sf-hero-pulse" style={step(6.2, 2.4)}>
                        mRNA ↑
                      </text>
                      <text x="383" y="176" fontSize="6.5" fontWeight="600" fill="#4c1d95" textAnchor="middle">
                        {en ? 'Target genes' : 'Genes-alvo'}
                      </text>
                    </g>

                    <text x="230" y="202" fontSize="6.8" fill="#64748b" textAnchor="middle" className="sf-hero-fade" style={step(4.55, 0.45)}>
                      {en ? 'Editable vector elements · Magnetic arrows · Path brushes' : 'Vetores editáveis · Setas magnéticas · Pincéis paramétricos'}
                    </text>

                  </svg>

                  {/* Crisp HTML pointing-finger cursor overlay — ONLY shown while pulling the 2 slow curved arrows */}
                  <div
                    ref={cursorRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute z-10 select-none"
                    style={{
                      left: '21.7%',
                      top: '74%',
                      opacity: 0,
                      transformOrigin: '9px 2px',
                      willChange: 'left, top, opacity, transform'
                    }}
                  >
                    <span
                      className="absolute -top-2.5 left-0.5 block h-6 w-6 rounded-full border-2 border-[#0b6e66] bg-[#14b8a6]/25 shadow-sm"
                    />
                    <svg
                      width="28"
                      height="32"
                      viewBox="0 0 22 26"
                      className="relative block"
                      style={{ filter: 'drop-shadow(0 2px 4px rgba(15, 23, 42, 0.42))' }}
                    >
                      <path
                        d="M7.5 1.5C7.5 0.67 8.17 0 9 0C9.83 0 10.5 0.67 10.5 1.5V8.5H11.5C12.33 8.5 13 9.17 13 10V10.5H14C14.83 10.5 15.5 11.17 15.5 12V12.5H16.2C17.03 12.5 17.7 13.17 17.7 14V17.5C17.7 20.54 15.24 23 12.2 23H9.5C6.9 23 4.8 21.15 4.2 18.6L2.4 13.5C2.05 12.55 2.55 11.5 3.5 11.15C4.45 10.8 5.5 11.3 5.85 12.25L7.5 16V1.5Z"
                        fill="#ffffff"
                        stroke="#0f172a"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      <line x1="10.5" y1="8.5" x2="10.5" y2="14.5" stroke="#0f172a" strokeWidth="1.15" strokeLinecap="round" />
                      <line x1="13" y1="10.5" x2="13" y2="14.5" stroke="#0f172a" strokeWidth="1.15" strokeLinecap="round" />
                      <line x1="15.5" y1="12.5" x2="15.5" y2="15" stroke="#0f172a" strokeWidth="1.15" strokeLinecap="round" />
                    </svg>
                  </div>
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

        {/* Interactive Product Demo Video (muted lightweight WebM + optional narrated 1080p modal) */}
        <section id="demo" className="border-t border-slate-200 bg-slate-50/70 py-14">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-950">
                  {en ? 'See SciRender in action (30s)' : 'Veja o SciRender em ação (30s)'}
                </h2>
                <p className="mt-1.5 max-w-[60ch] text-sm text-slate-600">
                  {en
                    ? 'Smart connector splitting, one-click auto-connect, local AI text-to-figure, and full mobile studio.'
                    : 'Inserção automática em setas, auto-conexão em 1 clique, IA local texto → figura e estúdio mobile completo.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVideoModalOpen(true)}
                className="sf-focus inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-teal-200 bg-white px-4 py-2 text-xs font-semibold text-teal-800 shadow-xs transition-colors hover:border-teal-400 hover:bg-teal-50"
              >
                <Volume2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>{en ? 'Watch with sound & captions' : 'Assistir com som e legenda'}</span>
              </button>
            </div>

            <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.08)]">
              <video
                src="/media/scirender-preview.webm"
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-label={en ? 'SciRender 30-second product demo' : 'Demonstração de 30 segundos do SciRender'}
                className="block aspect-video w-full rounded-xl bg-slate-100 object-cover"
              />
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

      {/* Optional 1080p Narrated Video Modal with WebVTT captions */}
      {videoModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={en ? 'SciRender narrated demo video' : 'Vídeo demonstrativo narrado do SciRender'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
          onClick={() => setVideoModalOpen(false)}
        >
          <div
            className="relative w-full max-w-4xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-200">
              <span className="font-semibold">
                {en ? 'SciRender — 1080p Narrated Tour (EN)' : 'SciRender — Tour Narrado 1080p (EN)'}
              </span>
              <button
                type="button"
                onClick={() => setVideoModalOpen(false)}
                aria-label={en ? 'Close video' : 'Fechar vídeo'}
                className="sf-focus flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <video
              src="/media/scirender-promo-narrado.mp4"
              controls
              autoPlay
              playsInline
              className="block aspect-video w-full bg-black"
            >
              <track
                kind="captions"
                src="/media/scirender-promo-narrado.vtt"
                srcLang="en"
                label="English"
                default
              />
            </video>
          </div>
        </div>
      )}
    </div>
  );
}
