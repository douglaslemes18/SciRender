import { describe, expect, it, vi } from 'vitest';
import {
  buildAiPrompt,
  computeDraftLabelPlacement,
  normalizeSingleKeyword,
  parseAndValidateAiJson,
  parseKeywordArrowChain,
  parseScientificDraft,
  sanitizeGeneratedSvg
} from '@scifig/editor-core';

// Vitest runs in Node (no DOMParser/window); mock DOMPurify wrapper strictly for unit tests
vi.mock('./sanitize-svg.js', () => ({
  sanitizeSvgClient: (raw: string) => sanitizeGeneratedSvg(raw) ?? ''
}));
import {
  buildDefaultSvgPrompt,
  estimateBatchSeconds,
  getSelectedVariant,
  runBatchSvgQueue,
  type BatchSvgItem
} from './batch-svg-queue.js';

function makeItem(entityId: string, label: string): BatchSvgItem {
  return {
    entityId,
    label,
    prompt: buildDefaultSvgPrompt(label),
    style: 'flat',
    status: 'idle',
    decision: 'pending',
    variants: [],
    selectedVariantId: null
  };
}

const VALID_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="40" fill="#0f766e"/></svg>';

describe('keywordMode prompts & parsing', () => {
  it('normalizes multi-word labels to a single clean keyword', () => {
    expect(normalizeSingleKeyword('1. Matriz complexa')).toBe('Matriz');
    expect(normalizeSingleKeyword('• Separação, cromatográfica')).toBe('Separação');
    expect(normalizeSingleKeyword('Compensação!')).toBe('Compensação');
  });

  it('includes strict 1-word and svgPrompt instructions in keywordMode prompt', () => {
    const prompt = buildAiPrompt('text', { text: 'Texto experimental', keywordMode: true });
    expect(prompt).toContain('EXACTLY ONE SINGLE WORD');
    expect(prompt).toContain('svgPrompt');
  });

  it('sanitizes svgPrompt and enforces single-word labels in parseAndValidateAiJson', () => {
    const res = parseAndValidateAiJson(
      'text',
      JSON.stringify({
        nodes: [
          { label: 'Matriz complexa', search: 'sample matrix', svgPrompt: 'minimalist grid vial <script>x</script>', categoryHint: 'assay' },
          { label: 'Exatidão final', search: 'target', svgPrompt: 'calibration target checkmark icon', categoryHint: 'general' }
        ],
        edges: [{ from: 0, to: 1, kind: 'process', label: 'gera' }]
      }),
      { keywordMode: true }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.nodes?.[0]?.label).toBe('Matriz');
      expect(res.data.nodes?.[1]?.label).toBe('Exatidão');
      expect(res.data.nodes?.[0]?.svgPrompt).not.toContain('<script>');
    }
  });

  it('parses arrow chain offline even for abstract concepts', () => {
    const text = 'Matriz → Distorção → Preparo → Separação → Compensação → Exatidão';
    const chain = parseKeywordArrowChain(text, { keywordMode: true });
    expect(chain).not.toBeNull();
    expect(chain!.entities.map((e) => e.label)).toEqual([
      'Matriz',
      'Distorção',
      'Preparo',
      'Separação',
      'Compensação',
      'Exatidão'
    ]);
    expect(chain!.relations).toHaveLength(5);

    const parsed = parseScientificDraft(text, 'pt-BR', { keywordMode: true });
    expect(parsed.entities).toHaveLength(6);
    expect(parsed.relations).toHaveLength(5);
  });
});

describe('computeDraftLabelPlacement', () => {
  const box = { x: 200, y: 100, w: 88, h: 44 };

  it('places label below when bottom edge is free', () => {
    const place = computeDraftLabelPlacement(box, new Set(['left', 'right']), 'above');
    expect(place.side).toBe('below');
    expect(place.y).toBeGreaterThanOrEqual(box.y + box.h);
  });

  it('places label above by default when bottom edge has an arrow (Preparo case)', () => {
    const place = computeDraftLabelPlacement(box, new Set(['left', 'bottom']), 'above');
    expect(place.side).toBe('above');
    expect(place.y + place.height).toBeLessThanOrEqual(box.y);
  });

  it('places label on the free outer side when preference is side', () => {
    const place = computeDraftLabelPlacement(box, new Set(['left', 'bottom']), 'side', {
      preferredSideHint: 'right'
    });
    expect(place.side).toBe('right');
    expect(place.x).toBeGreaterThanOrEqual(box.x + box.w);
    expect(place.textAlign).toBe('left');
  });

  it('falls back to side when both top and bottom edges are occupied (vertical middle node)', () => {
    const place = computeDraftLabelPlacement(box, new Set(['top', 'bottom']), 'above', {
      preferredSideHint: 'right'
    });
    expect(place.side).toBe('right');
  });
});

describe('runBatchSvgQueue', () => {
  it('runs sequentially, isolates partial failures, and preserves generated variants', async () => {
    const state = new Map<string, BatchSvgItem>([
      ['a', makeItem('a', 'Matriz')],
      ['b', makeItem('b', 'Distorção')],
      ['c', makeItem('c', 'Preparo')]
    ]);
    const callOrder: string[] = [];

    const ac = new AbortController();
    const res = await runBatchSvgQueue({
      items: Array.from(state.values()),
      en: false,
      signal: ac.signal,
      usingByok: true,
      callbacks: {
        onItemUpdate: (id, patch) => {
          const prev = state.get(id)!;
          state.set(id, patch(prev));
        }
      },
      generateOne: async ({ prompt }) => {
        callOrder.push(prompt);
        if (prompt.includes('Distorção')) {
          return { ok: false, providerLabel: 'TestAI', error: 'Rate limit 429' };
        }
        return { ok: true, providerLabel: 'TestAI', title: 'Icon', svg: VALID_SVG };
      }
    });

    expect(callOrder).toHaveLength(3);
    expect(res).toEqual({ succeeded: 2, failed: 1, canceled: false });
    expect(state.get('a')?.variants).toHaveLength(1);
    expect(state.get('b')?.status).toBe('error');
    expect(state.get('b')?.error).toContain('429');
    expect(state.get('c')?.variants).toHaveLength(1);
    expect(getSelectedVariant(state.get('a')!)?.svg).toContain('<svg');
  });

  it('waits out free site cooldown before calling next item', async () => {
    const state = new Map<string, BatchSvgItem>([['a', makeItem('a', 'Matriz')]]);
    let ticks = 0;
    const sleepMs = vi.fn(async () => true);

    await runBatchSvgQueue({
      items: Array.from(state.values()),
      en: false,
      signal: new AbortController().signal,
      usingByok: false,
      getCooldownMs: () => (ticks++ === 0 ? 1500 : 0),
      sleepMs,
      callbacks: {
        onItemUpdate: (id, patch) => state.set(id, patch(state.get(id)!))
      },
      generateOne: async () => ({ ok: true, providerLabel: 'SciRender', svg: VALID_SVG })
    });

    expect(sleepMs).toHaveBeenCalled();
    expect(state.get('a')?.variants).toHaveLength(1);
    expect(estimateBatchSeconds(6, false)).toBeGreaterThan(estimateBatchSeconds(6, true));
  });

  it('stops cleanly on abort and preserves already-generated items', async () => {
    const state = new Map<string, BatchSvgItem>([
      ['a', makeItem('a', 'Matriz')],
      ['b', makeItem('b', 'Distorção')]
    ]);
    const ac = new AbortController();

    const res = await runBatchSvgQueue({
      items: Array.from(state.values()),
      en: false,
      signal: ac.signal,
      usingByok: true,
      callbacks: {
        onItemUpdate: (id, patch) => state.set(id, patch(state.get(id)!))
      },
      generateOne: async ({ prompt }) => {
        if (prompt.includes('Matriz')) {
          ac.abort();
          return { ok: true, providerLabel: 'TestAI', svg: VALID_SVG };
        }
        return { ok: true, providerLabel: 'TestAI', svg: VALID_SVG };
      }
    });

    expect(res.canceled).toBe(true);
    expect(state.get('b')?.variants).toHaveLength(0);
    expect(state.get('b')?.status).toBe('canceled');
  });
});
