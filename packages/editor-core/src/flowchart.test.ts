import { describe, expect, it } from 'vitest';
import {
  buildProtocolFlowchartNodes,
  FLOW_PRESET_SAMPLES,
  parseFlowStepsText,
  renderFlowPreviewSvg
} from './index.js';

describe('protocol-flow generator', () => {
  it('parses lines, arrows, numbering prefixes, and Title | Subtitle syntax', () => {
    const steps = parseFlowStepsText('1. Coleta | Sangue EDTA\nExtração → Filtração | PTFE\nAnálise HPLC');
    expect(steps).toEqual([
      { title: 'Coleta', subtitle: 'Sangue EDTA' },
      { title: 'Extração' },
      { title: 'Filtração', subtitle: 'PTFE' },
      { title: 'Análise HPLC' }
    ]);
  });

  it('builds anchored magnetic connectors pointing to consecutive step cards in snake layout', () => {
    const preset = FLOW_PRESET_SAMPLES.find((p) => p.id === 'rt-qpcr')!;
    const steps = parseFlowStepsText(preset.text);
    const out = buildProtocolFlowchartNodes({
      steps,
      layout: 'snake',
      theme: 'okabe-ito',
      numbered: true,
      showSubtitles: true,
      boxWidth: 120,
      boxHeight: 56,
      gapX: 28,
      gapY: 28,
      originX: 20,
      originY: 20
    });

    const cards = out.nodes.filter((n) => n.type === 'shape' && n.shapeKind === 'roundedRect');
    const conns = out.nodes.filter((n) => n.type === 'connector');
    expect(cards).toHaveLength(6);
    expect(conns).toHaveLength(5);
    // Connectors must be bound to real card nodeIds so dragging moves arrows
    expect(conns.every((c) => c.sourceAnchor.nodeId && c.targetAnchor.nodeId)).toBe(true);
    // Snake row wrap (card 2 -> card 3) connects bottom -> top
    expect(conns[2]?.sourceAnchor.side).toBe('bottom');
    expect(conns[2]?.targetAnchor.side).toBe('top');
    // Return row (card 3 -> card 4) goes right -> left
    expect(conns[3]?.sourceAnchor.side).toBe('left');
    expect(conns[3]?.targetAnchor.side).toBe('right');

    const preview = renderFlowPreviewSvg({
      steps,
      layout: 'snake',
      theme: 'okabe-ito',
      numbered: true,
      showSubtitles: true,
      boxWidth: 120,
      boxHeight: 56,
      gapX: 28,
      gapY: 28,
      originX: 20,
      originY: 20
    });
    expect(preview).toMatch(/^<svg xmlns=/);
    expect(preview).toContain('</svg>');
  });
});
