import { describe, expect, it } from 'vitest';
import {
  computeDatabaseConsensusTokens,
  querySiglipConcepts,
  querySiglipDatabase,
  queryStructuralDatabase,
  type PrecomputedVisualIndex
} from './visual-db-index.js';

function makeScaleAndInt8(vecs: number[][], dim: number): { data: Int8Array; scales: Float32Array } {
  const data = new Int8Array(vecs.length * dim);
  const scales = new Float32Array(vecs.length);
  for (let i = 0; i < vecs.length; i++) {
    const v = vecs[i]!;
    let maxAbs = 0;
    for (let d = 0; d < dim; d++) maxAbs = Math.max(maxAbs, Math.abs(v[d] ?? 0));
    const scale = maxAbs > 0 ? maxAbs / 127 : 1;
    scales[i] = scale;
    for (let d = 0; d < dim; d++) {
      data[i * dim + d] = Math.round((v[d] ?? 0) / scale);
    }
  }
  return { data, scales };
}

describe('visual-db-index (precomputed quantized int8 database search)', () => {
  it('ranks matching SigLIP database vectors first with >99.9% cosine fidelity', () => {
    const dim = 4;
    const itemVecs = [
      [1, 0, 0, 0], // liver
      [0, 0.99, 0.14, 0], // erlenmeyer flask
      [0, 0.95, 0.31, 0] // kitasato flask
    ];
    const conceptVecs = [
      [1, 0, 0, 0], // liver
      [0, 1, 0, 0] // kitasato
    ];
    const qImg = makeScaleAndInt8(itemVecs, dim);
    const qCon = makeScaleAndInt8(conceptVecs, dim);
    const idx: PrecomputedVisualIndex = {
      model: 'test',
      dim,
      structDim: 4,
      count: 3,
      items: [
        ['liver_1', 'servier', 'Liver', 'Fígado', 1.2],
        ['flask_1', 'bioicons', 'Erlenmeyer flask', 'Erlenmeyer', 0.75],
        ['flask_2', 'servier', 'Kitasato filtration flask', 'Kitasato', 0.72]
      ],
      conceptIds: ['liver', 'kitasato'],
      siglipScales: qImg.scales,
      conceptScales: qCon.scales,
      structScales: qImg.scales,
      siglipVecs: qImg.data,
      conceptVecs: qCon.data,
      structVecs: qImg.data
    };

    const query = [0, 0.98, 0.2, 0];
    const hits = querySiglipDatabase(idx, query, 3);
    expect(hits[0]?.id).toBe('flask_1');
    expect(hits[1]?.id).toBe('flask_2');
    expect(hits[2]?.id).toBe('liver_1');
    expect(hits[0]!.cosine).toBeGreaterThan(0.99);

    const concepts = querySiglipConcepts(idx, query);
    expect(concepts[0]?.id).toBe('kitasato');

    const consensus = computeDatabaseConsensusTokens(hits.slice(0, 2), 2);
    expect((consensus.get('flask') ?? 0)).toBeGreaterThan(consensus.get('liver') ?? 0);
  });

  it('supports mirror-invariant structural DB query', () => {
    const dim = 64;
    const leftShape = new Array<number>(dim).fill(0);
    leftShape[0] = 1; // top-left
    const rightShape = new Array<number>(dim).fill(0);
    rightShape[7] = 1; // top-right (horizontal mirror)
    const otherShape = new Array<number>(dim).fill(0);
    otherShape[56] = 1; // bottom-left

    const qStr = makeScaleAndInt8([rightShape, otherShape], dim);
    const idx: PrecomputedVisualIndex = {
      model: 'test',
      dim: 4,
      structDim: dim,
      count: 2,
      items: [
        ['mirror_match', 'bioicons', 'Flask', 'Frasco', 0.8],
        ['different', 'servier', 'Liver', 'Fígado', 1.4]
      ],
      conceptIds: [],
      siglipScales: new Float32Array(0),
      conceptScales: new Float32Array(0),
      structScales: qStr.scales,
      siglipVecs: null,
      conceptVecs: null,
      structVecs: qStr.data
    };

    const hits = queryStructuralDatabase(idx, leftShape, 0.8, 2);
    expect(hits[0]?.id).toBe('mirror_match');
    expect(hits[0]!.cosine).toBeGreaterThan(0.98);
  });
});
