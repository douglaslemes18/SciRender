import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyDocument, type ConnectorNode, type ShapeNode } from '@scifig/editor-core';
import { useEditorStore } from './editor-store.js';

function makeRect(id: string, x: number, y: number, w = 80, h = 60): ShapeNode {
  return {
    id,
    type: 'shape',
    name: id,
    parentId: null,
    x,
    y,
    width: w,
    height: h,
    rotation: 0,
    scaleX: 1,
    scaleY: 1,
    flipX: false,
    flipY: false,
    opacity: 1,
    visible: true,
    locked: false,
    shapeKind: 'roundedRect',
    fill: '#ffffff',
    stroke: '#0f172a',
    strokeWidth: 2,
    strokeStyle: 'solid',
    cornerRadius: 8,
  };
}

function getConnectors(): ConnectorNode[] {
  const { doc } = useEditorStore.getState();
  return doc.nodeOrder
    .map((id) => doc.nodes[id])
    .filter((n): n is ConnectorNode => Boolean(n && n.type === 'connector'));
}

function resetStoreWithNodes(nodes: ShapeNode[], selectedIds: string[] = []) {
  const doc = createEmptyDocument({ title: 'Teste fluxos' });
  for (const n of nodes) {
    doc.nodes[n.id] = n;
    doc.nodeOrder.push(n.id);
  }
  useEditorStore.getState().loadScifigDocument(doc);
  useEditorStore.setState({
    selectedNodeId: selectedIds[0] ?? null,
    selectedNodeIds: selectedIds,
  });
}

describe('editor-store flows: autoConnectNodes & toggleNodeSizeLock', () => {
  beforeEach(() => {
    resetStoreWithNodes([]);
  });

  describe('autoConnectNodes', () => {
    it('returns 0 when fewer than 2 elements exist on canvas', () => {
      resetStoreWithNodes([makeRect('a', 0, 0)]);
      expect(useEditorStore.getState().autoConnectNodes('horizontal')).toBe(0);
      expect(getConnectors()).toHaveLength(0);
    });

    it('connects elements left-to-right in horizontal mode and avoids duplicates', () => {
      resetStoreWithNodes([
        makeRect('right', 300, 100),
        makeRect('left', 50, 100),
        makeRect('mid', 175, 100),
      ]);

      const created = useEditorStore.getState().autoConnectNodes('horizontal');
      expect(created).toBe(2);
      const pairs = getConnectors().map((c) => `${c.sourceAnchor.nodeId}->${c.targetAnchor.nodeId}`);
      expect(pairs).toEqual(['left->mid', 'mid->right']);

      // Running again must not duplicate existing pairs
      expect(useEditorStore.getState().autoConnectNodes('horizontal')).toBe(0);
      expect(getConnectors()).toHaveLength(2);
    });

    it('connects elements top-to-bottom in vertical mode', () => {
      resetStoreWithNodes([
        makeRect('bottom', 100, 300),
        makeRect('top', 100, 40),
        makeRect('mid', 100, 170),
      ]);

      expect(useEditorStore.getState().autoConnectNodes('vertical')).toBe(2);
      const pairs = getConnectors().map((c) => `${c.sourceAnchor.nodeId}->${c.targetAnchor.nodeId}`);
      expect(pairs).toEqual(['top->mid', 'mid->bottom']);
    });

    it('alternates row direction in 2-row snake mode', () => {
      resetStoreWithNodes([
        makeRect('r1a', 20, 20),
        makeRect('r1b', 180, 20),
        makeRect('r2a', 20, 180),
        makeRect('r2b', 180, 180),
      ]);

      expect(useEditorStore.getState().autoConnectNodes('snake')).toBe(3);
      const pairs = getConnectors().map((c) => `${c.sourceAnchor.nodeId}->${c.targetAnchor.nodeId}`);
      // Row 1: left->right, then drop to Row 2 right->left
      expect(pairs).toEqual(['r1a->r1b', 'r1b->r2b', 'r2b->r2a']);
    });

    it('closes the loop in circular mode when 3+ elements exist', () => {
      resetStoreWithNodes([
        makeRect('a', 100, 0),
        makeRect('b', 200, 100),
        makeRect('c', 0, 100),
      ]);

      const created = useEditorStore.getState().autoConnectNodes('circular');
      expect(created).toBe(3);
      const conns = getConnectors();
      // Every node has out-degree 1 and in-degree 1
      const outIds = new Set(conns.map((c) => c.sourceAnchor.nodeId));
      const inIds = new Set(conns.map((c) => c.targetAnchor.nodeId));
      expect(outIds.size).toBe(3);
      expect(inIds.size).toBe(3);
    });

    it('respects explicit selection order in order mode and supports undo', () => {
      resetStoreWithNodes(
        [makeRect('a', 0, 0), makeRect('b', 150, 0), makeRect('c', 300, 0)],
        ['c', 'a', 'b']
      );

      expect(useEditorStore.getState().autoConnectNodes('order')).toBe(2);
      const pairs = getConnectors().map((c) => `${c.sourceAnchor.nodeId}->${c.targetAnchor.nodeId}`);
      expect(pairs).toEqual(['c->a', 'a->b']);

      useEditorStore.getState().undo();
      expect(getConnectors()).toHaveLength(0);
    });
  });

  describe('toggleNodeSizeLock', () => {
    it('locks and unlocks size while still allowing x/y movement', () => {
      resetStoreWithNodes([makeRect('box', 40, 50, 120, 80)], ['box']);

      useEditorStore.getState().toggleNodeSizeLock('box');
      expect(useEditorStore.getState().doc.nodes['box']?.sizeLocked).toBe(true);

      // Attempting to change both position and size should preserve width/height and move x/y
      useEditorStore.getState().updateNode('box', (n) => {
        n.x = 90;
        n.y = 110;
        n.width = 250;
        n.height = 190;
      });

      const lockedNode = useEditorStore.getState().doc.nodes['box'];
      expect(lockedNode?.x).toBe(90);
      expect(lockedNode?.y).toBe(110);
      expect(lockedNode?.width).toBe(120);
      expect(lockedNode?.height).toBe(80);

      // Unlocking allows resizing again
      useEditorStore.getState().toggleNodeSizeLock('box');
      expect(useEditorStore.getState().doc.nodes['box']?.sizeLocked).toBe(false);
      useEditorStore.getState().updateNode('box', (n) => {
        n.width = 200;
        n.height = 140;
      });
      expect(useEditorStore.getState().doc.nodes['box']?.width).toBe(200);
      expect(useEditorStore.getState().doc.nodes['box']?.height).toBe(140);
    });

    it('applies size lock across multi-selected nodes and ignores connectors', () => {
      resetStoreWithNodes([makeRect('a', 0, 0), makeRect('b', 200, 0)], ['a', 'b']);
      useEditorStore.getState().autoConnectNodes('horizontal');
      const conn = getConnectors()[0]!;

      useEditorStore.setState({ selectedNodeIds: ['a', 'b', conn.id] });
      useEditorStore.getState().toggleNodeSizeLock();

      expect(useEditorStore.getState().doc.nodes['a']?.sizeLocked).toBe(true);
      expect(useEditorStore.getState().doc.nodes['b']?.sizeLocked).toBe(true);
      expect(useEditorStore.getState().doc.nodes[conn.id]?.sizeLocked).toBeFalsy();
    });
  });
});
