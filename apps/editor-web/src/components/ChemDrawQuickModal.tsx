import { useEffect, useState } from 'react';
import {
  Atom,
  ExternalLink,
  FlaskConical,
  Loader2,
  Plus,
  Search,
  X
} from 'lucide-react';
import type { CatalogItem } from '@scifig/editor-core';
import { apiUrl } from '../lib/api.js';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface ChemDrawQuickModalProps {
  open: boolean;
  onClose: () => void;
}

interface ChemblResult {
  chemblId: string;
  name: string;
  formula: string;
  mw: string;
  svgUrl: string;
  sourceUrl: string;
}

const POPULAR_MOLECULES: ReadonlyArray<{ query: string; labelPt: string; labelEn: string }> = [
  { query: 'caffeine', labelPt: 'Cafeína', labelEn: 'Caffeine' },
  { query: 'aspirin', labelPt: 'Aspirina', labelEn: 'Aspirin' },
  { query: 'glucose', labelPt: 'Glicose', labelEn: 'Glucose' },
  { query: 'adenosine triphosphate', labelPt: 'ATP', labelEn: 'ATP' },
  { query: 'dopamine', labelPt: 'Dopamina', labelEn: 'Dopamine' },
  { query: 'ibuprofen', labelPt: 'Ibuprofeno', labelEn: 'Ibuprofen' },
  { query: 'serotonin', labelPt: 'Serotonina', labelEn: 'Serotonin' },
  { query: 'acetonitrile', labelPt: 'Acetonitrila', labelEn: 'Acetonitrile' },
  { query: 'dmso', labelPt: 'DMSO', labelEn: 'DMSO' },
  { query: 'ethanol', labelPt: 'Etanol', labelEn: 'Ethanol' }
];

function formatSubscriptFormula(formula: string): string {
  const subs = '₀₁₂₃₄₅₆₇₈₉';
  return formula.replace(/\d/g, (d) => subs[Number(d)] ?? d);
}

export function ChemDrawQuickModal({ open, onClose }: ChemDrawQuickModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);

  const addIconToCanvas = useEditorStore((s) => s.addIconToCanvas);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [query, setQuery] = useState('caffeine');
  const [results, setResults] = useState<ChemblResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insertingId, setInsertingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setError(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `https://www.ebi.ac.uk/chembl/api/data/molecule/search.json?q=${encodeURIComponent(term)}&limit=12`,
          { signal: AbortSignal.timeout(9000) }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as {
          molecules?: Array<{
            molecule_chembl_id?: string;
            pref_name?: string | null;
            molecule_properties?: { full_molformula?: string | null; full_mwt?: string | null } | null;
          }>;
        };
        const mapped: ChemblResult[] = [];
        const seen = new Set<string>();
        for (const m of data.molecules ?? []) {
          const cid = m.molecule_chembl_id;
          if (!cid || seen.has(cid)) continue;
          seen.add(cid);
          const rawName = (m.pref_name ?? cid).trim();
          const title = rawName.charAt(0).toUpperCase() + rawName.slice(1).toLowerCase();
          mapped.push({
            chemblId: cid,
            name: title,
            formula: m.molecule_properties?.full_molformula ?? '',
            mw: m.molecule_properties?.full_mwt ? `${Number(m.molecule_properties.full_mwt).toFixed(2)} Da` : '',
            svgUrl: `https://www.ebi.ac.uk/chembl/api/data/image/${cid}.svg`,
            sourceUrl: `https://www.ebi.ac.uk/chembl/compound_report_card/${cid}/`
          });
        }
        if (!cancelled) {
          setResults(mapped);
          if (mapped.length === 0) {
            setError(en ? 'No molecules found in ChEMBL for this query.' : 'Nenhuma molécula encontrada no ChEMBL para este termo.');
          }
        }
      } catch {
        // Fallback to local catalog molecules if offline/CORS-blocked
        try {
          const localRes = await fetch(
            apiUrl(`/api/catalog/search?q=${encodeURIComponent(term)}&source=chembl&limit=12`)
          );
          if (localRes.ok && !cancelled) {
            const localData = (await localRes.json()) as { items?: CatalogItem[] };
            const fallback: ChemblResult[] = (localData.items ?? []).map((it) => ({
              chemblId: it.id.replace(/^chembl_(?:live_)?/i, '').toUpperCase(),
              name: en ? it.titleEn : it.titlePt,
              formula: '',
              mw: '',
              svgUrl: apiUrl(it.svgUrl),
              sourceUrl: it.sourceUrl
            }));
            setResults(fallback);
            if (fallback.length === 0) {
              setError(en ? 'Offline fallback found no local molecules.' : 'Sem conexão com ChEMBL e nenhuma molécula local encontrada.');
            }
          }
        } catch {
          if (!cancelled) {
            setError(en ? 'Could not reach public ChEMBL API.' : 'Não foi possível acessar a API pública do ChEMBL.');
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 260);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, en]);

  if (!open) return null;

  const handleInsert = async (mol: ChemblResult) => {
    setInsertingId(mol.chemblId);
    try {
      const label = mol.formula ? `${mol.name} (${formatSubscriptFormula(mol.formula)})` : mol.name;
      const proxyPath = mol.svgUrl.startsWith('https://www.ebi.ac.uk/')
        ? `/api/catalog/proxy-svg?url=${encodeURIComponent(mol.svgUrl)}`
        : mol.svgUrl;
      const item: CatalogItem = {
        id: `chembl_quick_${mol.chemblId.toLowerCase()}`,
        hash: `chembl_${mol.chemblId.toLowerCase()}`,
        titleEn: label,
        titlePt: label,
        tagsEn: [mol.name.toLowerCase(), mol.chemblId.toLowerCase(), 'molecule', 'chembl', '2d'],
        tagsPt: [mol.name.toLowerCase(), mol.chemblId.toLowerCase(), 'molecula', 'quimica', '2d'],
        categoryPath: ['Moléculas Químicas', 'ChEMBL'],
        source: 'chembl',
        author: 'EMBL-EBI ChEMBL',
        license: 'CC-BY-SA-3.0',
        sourceUrl: mol.sourceUrl,
        shareAlike: true,
        extractedColors: [],
        viewBox: { x: 0, y: 0, width: 300, height: 300 },
        format: 'svg',
        thumbnailUrl: proxyPath,
        svgUrl: proxyPath
      };
      await addIconToCanvas(item);
      setStatus(
        en
          ? `2D structure “${mol.name}” (${mol.chemblId}) inserted with CC-BY-SA-3.0 credits.`
          : `Estrutura 2D “${mol.name}” (${mol.chemblId}) inserida com crédito CC-BY-SA-3.0 automático.`
      );
      onClose();
    } catch (err) {
      setStatus(en ? `Failed to insert molecule: ${String(err)}` : `Falha ao inserir molécula: ${String(err)}`);
    } finally {
      setInsertingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-[2px] sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="chemdraw-quick-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_64px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="sf-modal-header">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700 ring-1 ring-teal-200/80">
              <Atom className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="chemdraw-quick-title" className="truncate text-[13px] font-semibold text-slate-900 sm:text-sm">
                {en ? 'ChemRender-lite — Live 2D Molecules (ChEMBL)' : 'ChemRender-lite — Moléculas 2D (ChEMBL Gratuito)'}
              </h2>
              <p className="hidden text-[11px] text-slate-500 sm:block">
                {en
                  ? 'Free public EMBL-EBI ChEMBL database (no API key). Pure vector SVG + formula + automatic CC-BY-SA-3.0 credits.'
                  : 'API pública gratuita EMBL-EBI ChEMBL (sem chave). SVG vetorial puro + fórmula + créditos CC-BY-SA-3.0 automáticos.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Popular Chips */}
        <div className="shrink-0 space-y-2 border-b border-slate-100 bg-slate-50/70 px-3.5 py-2 sm:px-5 sm:py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={en ? 'Search by drug/molecule name or ChEMBL ID (e.g. paracetamol, CHEMBL113)…' : 'Busque fármaco, solvente, reagente ou ChEMBL ID (ex.: paracetamol, caffeine)…'}
              className="sf-focus w-full rounded-xl border border-slate-200 bg-white py-2 pr-9 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-600 sm:py-2.5"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={en ? 'Clear search' : 'Limpar busca'}
                className="sf-focus absolute top-1/2 right-2.5 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="sf-scroll-touch flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible" style={{ scrollbarWidth: 'none' }}>
            <span className="mr-0.5 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {en ? 'Quick:' : 'Populares:'}
            </span>
            {POPULAR_MOLECULES.map((m) => {
              const active = query.trim().toLowerCase() === m.query;
              return (
                <button
                  key={m.query}
                  type="button"
                  onClick={() => setQuery(m.query)}
                  className={`sf-focus shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-700 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-800'
                  }`}
                >
                  {en ? m.labelEn : m.labelPt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Grid */}
        <div className="sf-scroll flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" aria-hidden="true" />
              <span>{en ? 'Querying EMBL-EBI ChEMBL…' : 'Consultando EMBL-EBI ChEMBL…'}</span>
            </div>
          ) : error && results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-12 text-center">
              <FlaskConical className="mx-auto mb-2 h-6 w-6 text-slate-400" aria-hidden="true" />
              <p className="text-xs font-medium text-slate-600">{error}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((mol) => {
                const imgSrc = mol.svgUrl.startsWith('https://www.ebi.ac.uk/')
                  ? apiUrl(`/api/catalog/proxy-svg?url=${encodeURIComponent(mol.svgUrl)}`)
                  : mol.svgUrl;
                const busy = insertingId === mol.chemblId;
                return (
                  <div
                    key={mol.chemblId}
                    className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition-colors hover:border-teal-500 hover:shadow-[0_6px_18px_rgba(11,110,102,0.10)]"
                  >
                    <div className="sf-paper-preview flex h-36 items-center justify-center bg-white p-3">
                      <img
                        src={imgSrc}
                        alt={mol.name}
                        loading="lazy"
                        className="max-h-28 max-w-full object-contain transition-transform duration-150 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-1.5 border-t border-slate-100 bg-slate-50/70 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-slate-900">{mol.name}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                            {mol.formula && (
                              <span className="font-mono font-medium text-slate-700">
                                {formatSubscriptFormula(mol.formula)}
                              </span>
                            )}
                            {mol.mw && <span className="tabular-nums">· {mol.mw}</span>}
                          </div>
                        </div>
                        <a
                          href={mol.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          title={en ? 'View on ChEMBL' : 'Abrir ficha no ChEMBL'}
                          className="sf-focus shrink-0 rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-teal-700"
                        >
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </div>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-800 ring-1 ring-amber-200/70">
                          {mol.chemblId} · CC-BY-SA
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleInsert(mol)}
                          className="sf-focus inline-flex h-7 items-center gap-1 rounded-lg bg-[#0b6e66] px-2.5 text-[10px] font-semibold text-white hover:bg-[#085952] disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Plus className="h-3 w-3" aria-hidden="true" />
                          )}
                          {en ? 'Insert' : 'Inserir'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
