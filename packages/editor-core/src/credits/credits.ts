import type { AssetManifestEntry, SceneGraph } from '../schema/scene-graph.js';

export interface CreditEntry extends AssetManifestEntry {
  usageCount: number;
}

export interface CreditsReport {
  entries: CreditEntry[];
  warnings: string[];
  plainText: string;
  markdown: string;
}

export type CitationStyle =
  | 'legend-pt'
  | 'legend-en'
  | 'abnt'
  | 'apa'
  | 'vancouver'
  | 'nature'
  | 'acs'
  | 'ieee'
  | 'chicago'
  | 'harvard'
  | 'mla'
  | 'bibtex'
  | 'ris'
  | 'markdown'
  | 'plain';

export interface CitationStyleOption {
  id: CitationStyle;
  label: string;
  group: 'Legenda pronta' | 'Normas acadêmicas' | 'Gerenciadores & Texto';
  fileExt?: 'bib' | 'ris' | 'md' | 'txt';
}

export const CITATION_STYLES: readonly CitationStyleOption[] = [
  { id: 'legend-pt', label: 'Legenda de figura (PT)', group: 'Legenda pronta', fileExt: 'txt' },
  { id: 'legend-en', label: 'Figure legend (EN)', group: 'Legenda pronta', fileExt: 'txt' },
  { id: 'abnt', label: 'ABNT (NBR 6023)', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'apa', label: 'APA 7ª ed.', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'vancouver', label: 'Vancouver (ICMJE)', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'nature', label: 'Nature / Springer', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'acs', label: 'ACS (Química)', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'ieee', label: 'IEEE', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'chicago', label: 'Chicago (Autor-Data)', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'harvard', label: 'Harvard', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'mla', label: 'MLA 9ª ed.', group: 'Normas acadêmicas', fileExt: 'txt' },
  { id: 'bibtex', label: 'BibTeX (.bib)', group: 'Gerenciadores & Texto', fileExt: 'bib' },
  { id: 'ris', label: 'RIS — Zotero/Mendeley (.ris)', group: 'Gerenciadores & Texto', fileExt: 'ris' },
  { id: 'markdown', label: 'Markdown', group: 'Gerenciadores & Texto', fileExt: 'md' },
  { id: 'plain', label: 'Texto simples', group: 'Gerenciadores & Texto', fileExt: 'txt' }
];

interface SourceDisplayMeta {
  displayName: string;
  url: string;
  license?: string;
}

const SOURCE_META: Readonly<Record<string, SourceDisplayMeta>> = {
  bioicons: { displayName: 'Bioicons', url: 'https://bioicons.com/' },
  servier: { displayName: 'Servier Medical Art (SMART)', url: 'https://smart.servier.com/', license: 'CC-BY-4.0' },
  scidraw: { displayName: 'SciDraw', url: 'https://www.scidraw.io/', license: 'CC-BY-4.0' },
  reactome: { displayName: 'Reactome Icon Library', url: 'https://reactome.org/icon-lib', license: 'CC-BY-4.0' },
  phylopic: { displayName: 'PhyloPic', url: 'https://www.phylopic.org/' },
  chembl: { displayName: 'EMBL-EBI ChEMBL', url: 'https://www.ebi.ac.uk/chembl/', license: 'CC-BY-SA-3.0' },
  'lab-equipment': { displayName: 'KYU49 / Wikimedia Commons (Analítica & Lab)', url: 'https://github.com/KYU49/SvgCollectionOfLabEquipment' },
  labicons: { displayName: 'LabIcons (Center for Proteomics and Metabolomics)', url: 'https://github.com/Center-for-Proteomics-and-Metabolomics/LabIcons', license: 'CC-BY-4.0' },
  'wikimedia-sci': { displayName: 'Wikimedia Commons / DBCLS TogoTV / LabEqx', url: 'https://commons.wikimedia.org/' },
  healthicons: { displayName: 'Health Icons', url: 'https://healthicons.org/', license: 'CC0-1.0' },
  'colony-care': { displayName: 'Colony-Care Lab Icons', url: 'https://github.com/Colony-Care/lab-icons', license: 'CC-BY-4.0' },
  sbol: { displayName: 'SBOL Visual', url: 'https://sbolstandard.org/visual/', license: 'CC0-1.0' },
  'ghs-safety': { displayName: 'GHS / ADR Hazard Pictograms', url: 'https://github.com/karlnorling/ghs-hazard-pictograms', license: 'MIT' },
  scisvg: { displayName: 'SciSVG', url: 'https://saveenasolanki.github.io/SciSVG/', license: 'MIT' },
  'user-upload': { displayName: 'Upload Local', url: 'https://local.invalid/upload' }
};

function sanitizeBibKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28) || 'asset';
}

function escapeBib(text: string): string {
  return text.replace(/[{}\\]/g, '');
}

const PT_MONTHS = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatAccessDates(date: Date) {
  const d = date.getDate();
  const m = date.getMonth();
  const y = date.getFullYear();
  return {
    year: y,
    abnt: `${d} ${PT_MONTHS[m] ?? 'jan.'} ${y}`,
    enFull: `${EN_MONTHS[m] ?? 'Jan'} ${d}, ${y}`,
    iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  };
}

/**
 * Formats a `CreditsReport` into any supported publication/citation format.
 */
export function formatCreditsByStyle(
  report: CreditsReport,
  style: CitationStyle,
  now: Date = new Date()
): string {
  if (style === 'plain') return report.plainText;
  if (style === 'markdown') return report.markdown;

  const entries = report.entries.filter((e) => e.source !== 'user-upload');
  if (entries.length === 0) {
    if (style === 'legend-pt') return 'Figura criada com SciRender.';
    if (style === 'legend-en') return 'Figure created with SciRender.';
    return 'Nenhum ícone de banco externo na figura.';
  }

  const dt = formatAccessDates(now);

  // Ready-to-use concise legend sentence grouping by source + licenses + DOIs
  if (style === 'legend-pt' || style === 'legend-en') {
    const bySource = new Map<string, { name: string; licenses: Set<string>; dois: Set<string> }>();
    for (const e of entries) {
      const meta = SOURCE_META[e.source];
      const name = meta?.displayName ?? e.source;
      const cur = bySource.get(e.source) ?? { name, licenses: new Set(), dois: new Set() };
      cur.licenses.add(e.license);
      if (e.citationDoi) cur.dois.add(e.citationDoi);
      bySource.set(e.source, cur);
    }
    const parts = Array.from(bySource.values()).map((s) => {
      const lics = Array.from(s.licenses).join('/');
      const doiText = s.dois.size > 0 ? `; DOI: ${Array.from(s.dois).slice(0, 3).join(', ')}` : '';
      return `${s.name} (${lics}${doiText})`;
    });
    const joined = parts.length > 1
      ? `${parts.slice(0, -1).join(', ')}${style === 'legend-pt' ? ' e ' : ', and '}${parts[parts.length - 1]}`
      : parts[0]!;
    return style === 'legend-pt'
      ? `Figura criada no SciRender utilizando ícones de ${joined}.`
      : `Figure created with SciRender using icons from ${joined}.`;
  }

  if (style === 'abnt') {
    return entries
      .map((e) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const doi = e.citationDoi ? ` DOI: https://doi.org/${e.citationDoi}.` : '';
        return `${e.author.toUpperCase()}. ${e.title}. [${src}]. Licença ${e.license}.${doi} Disponível em: <${e.sourceUrl}>. Acesso em: ${dt.abnt}.`;
      })
      .join('\n\n');
  }

  if (style === 'apa') {
    return entries
      .map((e) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const ref = e.citationDoi ? `https://doi.org/${e.citationDoi}` : e.sourceUrl;
        return `${e.author}. (n.d.). ${e.title} [Scientific vector illustration, ${e.license}]. ${src}. ${ref}`;
      })
      .join('\n\n');
  }

  if (style === 'vancouver') {
    return entries
      .map((e, i) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const doi = e.citationDoi ? ` doi:${e.citationDoi}.` : '';
        return `${i + 1}. ${e.author}. ${e.title} [Internet]. ${src}; [cited ${dt.year} ${EN_MONTHS[now.getMonth()]} ${now.getDate()}]. License: ${e.license}.${doi} Available from: ${e.sourceUrl}`;
      })
      .join('\n');
  }

  if (style === 'nature') {
    return entries
      .map((e, i) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const doi = e.citationDoi ? ` https://doi.org/${e.citationDoi}` : ` ${e.sourceUrl}`;
        return `${i + 1}. ${e.author}. ${e.title}. ${src} (${e.license}).${doi}`;
      })
      .join('\n');
  }

  if (style === 'acs') {
    return entries
      .map((e, i) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const doi = e.citationDoi ? ` DOI: ${e.citationDoi}.` : '';
        return `(${i + 1}) ${e.author}. ${e.title}; ${src} (${e.license}).${doi} ${e.sourceUrl} (accessed ${dt.enFull}).`;
      })
      .join('\n');
  }

  if (style === 'ieee') {
    return entries
      .map((e, i) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const doi = e.citationDoi ? ` doi: ${e.citationDoi}.` : '';
        return `[${i + 1}] ${e.author}, "${e.title}," ${src} (${e.license}). [Online]. Available: ${e.sourceUrl}.${doi} [Accessed: ${dt.enFull}].`;
      })
      .join('\n');
  }

  if (style === 'chicago') {
    return entries
      .map((e) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const ref = e.citationDoi ? `https://doi.org/${e.citationDoi}` : e.sourceUrl;
        return `${e.author}. n.d. "${e.title}." ${src}. License ${e.license}. Accessed ${dt.enFull}. ${ref}.`;
      })
      .join('\n\n');
  }

  if (style === 'harvard') {
    return entries
      .map((e) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const ref = e.citationDoi ? `doi:${e.citationDoi}` : `Available at: ${e.sourceUrl}`;
        return `${e.author} (n.d.) '${e.title}', ${src}, ${e.license}. ${ref} (Accessed: ${dt.enFull}).`;
      })
      .join('\n\n');
  }

  if (style === 'mla') {
    return entries
      .map((e) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const ref = e.citationDoi ? `https://doi.org/${e.citationDoi}` : e.sourceUrl;
        return `${e.author}. "${e.title}." ${src}, ${e.license}, ${ref}. Accessed ${dt.enFull}.`;
      })
      .join('\n\n');
  }

  if (style === 'bibtex') {
    return entries
      .map((e, i) => {
        const src = SOURCE_META[e.source]?.displayName ?? e.source;
        const key = `${sanitizeBibKey(e.source)}_${sanitizeBibKey(e.title).slice(0, 14)}_${i + 1}`;
        const doiLine = e.citationDoi ? `,\n  doi = {${escapeBib(e.citationDoi)}}` : '';
        return `@misc{${key},\n  author = {${escapeBib(e.author)}},\n  title = {${escapeBib(e.title)}},\n  howpublished = {${escapeBib(src)}},\n  note = {License: ${escapeBib(e.license)}; accessed ${dt.iso}},\n  url = {${e.sourceUrl}}${doiLine}\n}`;
      })
      .join('\n\n');
  }

  // RIS format (Zotero / Mendeley / EndNote)
  return entries
    .map((e) => {
      const src = SOURCE_META[e.source]?.displayName ?? e.source;
      const doiLine = e.citationDoi ? `\nDO  - ${e.citationDoi}` : '';
      return `TY  - GEN\nTI  - ${e.title}\nAU  - ${e.author}\nPB  - ${src}\nUR  - ${e.sourceUrl}${doiLine}\nN1  - License: ${e.license} (exported from SciRender on ${dt.iso})\nER  -`;
    })
    .join('\n\n');
}

/**
 * Generates an accurate attribution & license report derived solely from icon nodes
 * currently present in `doc.nodeOrder` / `doc.nodes`. Deleted icons are automatically omitted.
 */
export function buildCreditsReport(doc: SceneGraph): CreditsReport {
  const counts = new Map<string, number>();
  for (const id of doc.nodeOrder) {
    const node = doc.nodes[id];
    if (node && node.type === 'icon') {
      counts.set(node.assetId, (counts.get(node.assetId) ?? 0) + 1);
    }
  }

  const entries: CreditEntry[] = [];
  const warnings: string[] = [];

  for (const [assetId, usageCount] of counts.entries()) {
    const meta = doc.assetsManifest[assetId];
    if (!meta) {
      warnings.push(`Ativo "${assetId}" presente na cena sem metadados de licença no assetsManifest.`);
      continue;
    }
    entries.push({ ...meta, usageCount });
    if (meta.shareAlike || /by-sa/i.test(meta.license)) {
      warnings.push(
        `O ícone "${meta.title}" (${meta.source}) usa licença ${meta.license} (ShareAlike): figuras derivadas publicadas podem exigir compartilhamento sob a mesma licença.`
      );
    }
  }

  entries.sort((a, b) => a.source.localeCompare(b.source) || a.title.localeCompare(b.title));

  const plainLines = entries.map((e) => {
    const doi = e.citationDoi ? ` DOI: ${e.citationDoi}.` : '';
    return `- "${e.title}" by ${e.author} (${e.source}), ${e.license}, ${e.sourceUrl}.${doi}`;
  });

  const mdLines = entries.map((e) => {
    const doi = e.citationDoi ? ` · DOI: \`${e.citationDoi}\`` : '';
    const sa = e.shareAlike || /by-sa/i.test(e.license) ? ' *(ShareAlike)*' : '';
    return `- **${e.title}** — ${e.author} ([${e.source}](${e.sourceUrl})), \`${e.license}\`${sa}${doi}`;
  });

  return {
    entries,
    warnings,
    plainText:
      entries.length > 0
        ? `Figure assets attribution:\n${plainLines.join('\n')}`
        : 'Nenhum ícone com atribuição na figura.',
    markdown:
      entries.length > 0
        ? `### Créditos e Licenças\n${mdLines.join('\n')}`
        : 'Nenhum ícone com atribuição na figura.'
  };
}
