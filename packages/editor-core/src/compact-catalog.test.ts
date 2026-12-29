import { describe, expect, it } from 'vitest';
import {
  decodeCompactShard,
  encodeCompactShard,
  pruneRedundantTags,
  type CatalogRecord
} from './catalog/compact-catalog.js';

describe('compact-catalog v2 encoding & tag pruning', () => {
  it('round-trips records losslessly with string interning, title omission, and URL prefixes', () => {
    const records: CatalogRecord[] = [
      {
        id: 'bioicons_1',
        titleEn: 'DNA microarray',
        titlePt: 'DNA microarray', // identical -> omitted as 0
        source: 'bioicons',
        author: 'Guillaume Paumier',
        license: 'cc-by-sa-3.0',
        shareAlike: true,
        categoryPath: 'Genética / Microarray',
        tags: 'chip sequencing green',
        sourceUrl: 'https://bioicons.com/?icon=DNA_microarray',
        remoteSvgUrl: 'https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons/cc-by-sa-3.0/Genetics/chip1.svg'
      },
      {
        id: 'bioicons_2',
        titleEn: 'Microarray chip',
        titlePt: 'Chip de microarranjo',
        source: 'bioicons',
        author: 'Guillaume Paumier',
        license: 'cc-by-sa-3.0',
        shareAlike: true,
        categoryPath: 'Genética / Microarray',
        tags: 'array',
        sourceUrl: 'https://bioicons.com/?icon=Microarray_chip',
        remoteSvgUrl: 'https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons/cc-by-sa-3.0/Genetics/chip2.svg'
      },
      {
        id: 'servier_1',
        titleEn: 'Liver',
        titlePt: '', // intentionally empty distinct from titleEn -> kept verbatim
        source: 'servier',
        author: 'Servier',
        license: 'CC-BY-4.0',
        shareAlike: false,
        categoryPath: 'Anatomia',
        tags: 'figado hepatic',
        sourceUrl: 'https://smart.servier.com/',
        remoteSvgUrl: 'https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons/cc-by-3.0/Organs/liver.svg'
      },
      {
        id: 'servier_2',
        titleEn: 'Kidney',
        titlePt: 'Rim',
        source: 'servier',
        author: 'Servier',
        license: 'CC-BY-4.0',
        shareAlike: false,
        categoryPath: 'Anatomia',
        tags: 'renal',
        sourceUrl: 'https://smart.servier.com/',
        remoteSvgUrl: ''
      }
    ];

    const shard = encodeCompactShard('test', records);
    expect(shard.version).toBe(2);
    expect(shard.items[0]![2]).toBe(0); // identical titlePt omitted
    expect(shard.items[2]![2]).toBe(''); // empty distinct titlePt preserved
    expect(shard.dict.s).toEqual(['bioicons', 'servier']);
    expect(shard.dict.a).toEqual(['Guillaume Paumier', 'Servier']);
    expect(shard.dict.l).toEqual(['cc-by-sa-3.0', 'CC-BY-4.0']);
    expect(shard.dict.u).toContain('https://raw.githubusercontent.com/duerrsimon/bioicons/main/static/icons/cc-by-sa-3.0/Genetics/');
    expect(shard.dict.u).toContain('https://smart.servier.com/');

    const decoded = decodeCompactShard(shard);
    expect(decoded).toEqual(records);
  });

  it('prunes tags literally present in title or category while keeping distinct synonyms', () => {
    const pruned = pruneRedundantTags(
      ['hplc', 'HPLC', 'cromatografia', 'analitica', 'agilent', 'uv-vis', 'c18', 'column'],
      'Agilent HPLC System',
      'Sistema HPLC Agilent',
      'Química Analítica / Cromatografia'
    );
    expect(pruned).toEqual(['uv-vis', 'c18', 'column']);
  });
});
