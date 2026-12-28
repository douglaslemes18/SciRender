import { describe, expect, it } from 'vitest';
import {
  alignNodes,
  applyJournalPreset,
  applyPanelTemplate,
  CommandManager,
  computeSmartSnap,
  createEmptyDocument,
  duplicatePanelStage,
  groupNodes,
  parseScientificRuns,
  serializeSceneToSvg,
  ungroupNode,
  validateSceneGraph
} from './index.js';

describe('Fase 1 editor-core: presets, panels & stage duplication', () => {
  it('applies journal presets and 3-panel template, then duplicates stage A preserving relative coordinates', () => {
    const mgr = new CommandManager(createEmptyDocument());
    mgr.execute('Preset', (d) => {
      applyJournalPreset(d, 'double-col-180');
      applyPanelTemplate(d, 'two-col');
      const pA = d.panels[0]!;
      d.nodes['n1'] = {
        id: 'n1',
        type: 'shape',
        shapeKind: 'ellipse',
        parentId: null,
        x: pA.x + 25,
        y: pA.y + 40,
        width: 50,
        height: 50,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        fill: '#93c5fd',
        stroke: '#1d4ed8',
        strokeWidth: 2,
        strokeStyle: 'solid',
        cornerRadius: 0
      };
      d.nodeOrder.push('n1');
      const res = duplicatePanelStage(d, pA.id);
      expect(res).not.toBeNull();
      expect(d.panels).toHaveLength(3);
      expect(d.panels.map((p) => p.label)).toEqual(['A', 'B', 'C']);
      const cloned = d.nodes[res!.clonedNodeIds[0]!]!;
      const pC = d.panels[2]!;
      expect(cloned.x - pC.x).toBeCloseTo(25, 2);
      expect(cloned.y - pC.y).toBeCloseTo(40, 2);
    });

    expect(() => validateSceneGraph(mgr.getState())).not.toThrow();
  });
});

describe('Fase 1 editor-core: smart snapping, align & grouping', () => {
  it('snaps moving rect to sibling edge and board center', () => {
    const snap = computeSmartSnap(
      { x: 98, y: 50, width: 40, height: 40 },
      [{ x: 100, y: 120, width: 40, height: 40 }],
      400,
      300,
      6
    );
    expect(snap.dx).toBe(2);
    expect(snap.guides.some((g) => g.axis === 'x' && g.position === 100)).toBe(true);
  });

  it('aligns, groups, and ungroups nodes cleanly', () => {
    const mgr = new CommandManager(createEmptyDocument());
    mgr.execute('Setup', (d) => {
      for (const [id, x, y] of [['a', 20, 40], ['b', 100, 90]] as const) {
        d.nodes[id] = {
          id,
          type: 'shape',
          shapeKind: 'rect',
          parentId: null,
          x,
          y,
          width: 30,
          height: 30,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          flipX: false,
          flipY: false,
          visible: true,
          locked: false,
          opacity: 1,
          fill: '#e2e8f0',
          stroke: '#334155',
          strokeWidth: 1,
          strokeStyle: 'solid',
          cornerRadius: 0
        };
        d.nodeOrder.push(id);
      }
      alignNodes(d, ['a', 'b'], 'top');
      expect(d.nodes['b']!.y).toBe(40);
      const gid = groupNodes(d, ['a', 'b']);
      expect(gid).not.toBeNull();
      expect(d.nodes['a']!.parentId).toBe(gid);
      const restored = ungroupNode(d, gid!);
      expect(restored).toEqual(['a', 'b']);
      expect(d.nodes['a']!.parentId).toBeNull();
    });
  });
});

describe('Fase 1 editor-core: scientific text & connector SVG serialization', () => {
  it('parses subscript/superscript markup and serializes scientific connectors', () => {
    const runs = parseScientificRuns('Ca^{2+} + H_{2}O');
    expect(runs).toEqual([
      { text: 'Ca', script: 'normal' },
      { text: '2+', script: 'super' },
      { text: ' + H', script: 'normal' },
      { text: '2', script: 'sub' },
      { text: 'O', script: 'normal' }
    ]);

    const doc = createEmptyDocument();
    doc.nodes['t1'] = {
      id: 't1',
      type: 'text',
      parentId: null,
      x: 20,
      y: 20,
      width: 140,
      height: 30,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      text: 'H_{2}O / Ca^{2+}',
      fontFamily: 'Segoe UI, Arial, sans-serif',
      fontSizePt: 11,
      fontWeight: 'normal',
      fontStyle: 'normal',
      fill: '#0f172a',
      textAlign: 'left',
      lineHeight: 1.2
    };
    doc.nodes['c1'] = {
      id: 'c1',
      type: 'connector',
      parentId: null,
      x: 0,
      y: 0,
      width: 120,
      height: 40,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      visible: true,
      locked: false,
      opacity: 1,
      sourceAnchor: { nodeId: null, side: 'center', relX: 0.5, relY: 0.5, x: 40, y: 80 },
      targetAnchor: { nodeId: null, side: 'center', relX: 0.5, relY: 0.5, x: 160, y: 110 },
      curveStyle: 'bezier',
      stroke: '#0f172a',
      strokeWidth: 2,
      strokeStyle: 'dashed',
      startMarker: 'none',
      endMarker: 'inhibitT',
      controlPoints: []
    };
    doc.nodeOrder.push('t1', 'c1');

    const svg = serializeSceneToSvg(doc, {}, { includeBackground: false });
    expect(svg).toContain('baseline-shift="sub"');
    expect(svg).toContain('baseline-shift="super"');
    expect(svg).toContain('<path d="M 40 80 C');
    expect(svg).toContain('stroke-dasharray=');
    // Transparent background omits base full-page rect
    expect(svg).not.toContain('fill="#ffffff"');
  });
});
