import { describe, expect, it } from 'vitest';
import {
  damerauLevenshtein,
  expandSearchToken,
  rankCatalogCandidates,
  resolveFuzzyTerms
} from './catalog/smart-search.js';

describe('smart-search (synonyms, stemming, Damerau-Levenshtein & AI ranking)', () => {
  it('expands filtro / filter / filtration bidirectionally', () => {
    const fromPt = expandSearchToken('filtro');
    expect(fromPt).toContain('filter');
    expect(fromPt).toContain('filtration');
    expect(fromPt).toContain('funnel');

    const fromEn = expandSearchToken('filter');
    expect(fromEn).toContain('filtro');
    expect(fromEn).toContain('filtration');
  });

  it('corrects transpositions like filtor -> filter/filtration and hlpc -> hplc', () => {
    expect(damerauLevenshtein('filtor', 'filter')).toBe(1);
    expect(damerauLevenshtein('hlpc', 'hplc')).toBe(1);

    const filtorFuzzy = resolveFuzzyTerms('filtor');
    expect(filtorFuzzy).toContain('filter');
    expect(filtorFuzzy).toContain('filtration');

    const hlpcFuzzy = resolveFuzzyTerms('hlpc');
    expect(hlpcFuzzy).toContain('hplc');
  });

  it('ranks illustrated scientific icons above PhyloPic substring matches', () => {
    const vialPick = rankCatalogCandidates(
      [
        { titleEn: 'Asfaltovenator vialidadi', source: 'phylopic' },
        { titleEn: 'Glass sample vial', source: 'bioicons' }
      ],
      'vial',
      { preferIllustrated: true }
    );
    expect(vialPick?.titleEn).toBe('Glass sample vial');

    const cellPick = rankCatalogCandidates(
      [
        { titleEn: 'Celleporina grandis', source: 'phylopic' },
        { titleEn: 'Stem cell', source: 'dbcls' }
      ],
      'cell',
      { preferIllustrated: true }
    );
    expect(cellPick?.titleEn).toBe('Stem cell');
  });
});
