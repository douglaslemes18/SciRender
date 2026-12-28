import { describe, expect, it } from 'vitest';
import {
  buildPathBrushPrimitives,
  COLORBLIND_PALETTES,
  CVD_MODES,
  detachDeletedNodeAnchors,
  findNearestAnchorPort,
  getNodePorts,
  hitTestConnector,
  samplePolylineByArcLength,
  serializeSceneToSvg,
  syncAnchoredConnectors,
  type ConnectorNode,
  type PathBrushNode,
  type SceneGraph,
  type ShapeNode
} from './index.js';

function makeBaseDoc(): SceneGraph {
  const boxA: ShapeNode = {
    id: 'boxA',
    type: 'shape',
    shapeKind: 'rect',
    parentId: null,
    x: 10,
    y: 20,
    width: 100,
    height: 60,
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
    strokeWidth: 1.5,
    strokeStyle: 'solid',
    cornerRadius: 6
  };
  const boxB: ShapeNode = {
    ...boxA,
    id: 'boxB',
    x: 220,
    y: 40
  };
  const conn: ConnectorNode = {
    id: 'conn1',
    type: 'connector',
    parentId: null,
    x: 110,
    y: 50,
    width: 110,
    height: 20,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    visible: true,
    locked: false,
    opacity: 1,
    sourceAnchor: { nodeId: 'boxA', side: 'right', relX: 1, relY: 0.5, x: 110, y: 50 },
    targetAnchor: { nodeId: 'boxB', side: 'left', relX: 0, relY: 0.5, x: 220, y: 70 },
    curveStyle: 'straight',
    stroke: '#0f172a',
    strokeWidth: 2,
    strokeStyle: 'solid',
    startMarker: 'none',
    endMarker: 'arrow',
    controlPoints: []
  };
  return {
    schemaVersion: '1.0.0',
    document: {
      title: 'Fase 2 Local Test',
      unit: 'mm',
      width: 180,
      height: 105,
      dpi: 300,
      backgroundColor: '#ffffff',
      grid: { enabled: true, spacing: 10, snap: false, color: '#e2e8f0' }
    },
    panels: [],
    nodes: { boxA, boxB, conn1: conn },
    nodeOrder: ['boxA', 'boxB', 'conn1'],
    assetsManifest: {},
    annotations: []
  };
}

describe('Fase 2 Local — magnetic connectors', () => {
  it('computes 8 magnetic ports (cardinal + corners) and snaps to nearest port within threshold', () => {
    const doc = makeBaseDoc();
    const ports = getNodePorts(doc.nodes.boxA!);
    expect(ports).toHaveLength(8);
    expect(ports.find((p) => p.side === 'right')).toMatchObject({ x: 110, y: 50 });

    const snapped = findNearestAnchorPort(114, 52, doc, new Set(), 18);
    expect(snapped).toMatchObject({ nodeId: 'boxA', side: 'right', x: 110, y: 50 });

    const miss = findNearestAnchorPort(500, 500, doc, new Set(), 18);
    expect(miss).toBeNull();
  });

  it('syncs attached connector endpoints when a node moves and detaches on delete', () => {
    const doc = makeBaseDoc();
    doc.nodes.boxA!.x = 40;
    doc.nodes.boxA!.y = 80;
    const count = syncAnchoredConnectors(doc);
    expect(count).toBe(1);
    const conn = doc.nodes.conn1 as ConnectorNode;
    expect(conn.sourceAnchor.x).toBe(140);
    expect(conn.sourceAnchor.y).toBe(110);
    expect(hitTestConnector(conn, 180, 90, 8)).toBe(true);

    detachDeletedNodeAnchors(doc, new Set(['boxA']));
    expect(conn.sourceAnchor.nodeId).toBeNull();
    expect(conn.sourceAnchor.x).toBe(140);
  });
});

describe('Fase 2 Local — parametric path brushes', () => {
  const kinds: PathBrushNode['brushKind'][] = ['membrane', 'dna', 'rna', 'vessel', 'chain'];

  it('resamples open and closed curves with uniform arc length', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 150, y: 60 }
    ];
    const open = samplePolylineByArcLength(pts, 12, false);
    expect(open.samples.length).toBeGreaterThan(8);
    expect(open.totalLength).toBeGreaterThan(150);

    const closed = samplePolylineByArcLength(pts, 12, true);
    expect(closed.totalLength).toBeGreaterThan(open.totalLength);
  });

  it('generates primitives and valid SVG for every brush kind', () => {
    const doc = makeBaseDoc();
    for (const kind of kinds) {
      const brush: PathBrushNode = {
        id: `brush_${kind}`,
        type: 'pathBrush',
        brushKind: kind,
        parentId: null,
        x: 0,
        y: 0,
        width: 200,
        height: 80,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        flipX: false,
        flipY: false,
        visible: true,
        locked: false,
        opacity: 1,
        points: [
          { x: 10, y: 40 },
          { x: 90, y: 20 },
          { x: 180, y: 50 }
        ],
        spacing: 12,
        stroke: '#0f766e',
        fill: '#99f6e4',
        closed: kind === 'membrane'
      };
      const prims = buildPathBrushPrimitives(brush);
      expect(prims.length).toBeGreaterThan(2);
      doc.nodes[brush.id] = brush;
      doc.nodeOrder.push(brush.id);
    }

    const svg = serializeSceneToSvg(doc, {});
    for (const kind of kinds) {
      expect(svg).toContain(`data-brush-kind="${kind}"`);
    }
  });
});

describe('Fase 2 Local — colorblind palettes and CVD matrices', () => {
  it('provides Okabe-Ito, Viridis, and valid 20-value CVD matrices', () => {
    expect(COLORBLIND_PALETTES.some((p) => p.id === 'okabe-ito')).toBe(true);
    expect(COLORBLIND_PALETTES.some((p) => p.id === 'viridis')).toBe(true);
    for (const mode of CVD_MODES) {
      if (mode.id === 'none') {
        expect(mode.matrix).toBeNull();
      } else {
        const nums = mode.matrix?.trim().split(/\s+/).map(Number) ?? [];
        expect(nums).toHaveLength(20);
        expect(nums.every((n) => Number.isFinite(n))).toBe(true);
      }
    }
  });
});
