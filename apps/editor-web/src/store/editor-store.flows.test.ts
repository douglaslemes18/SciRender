import { beforeEach, describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  parseKeywordArrowChain,
  type ConnectorNode,
  type IconNode,
  type ShapeNode,
  type TextNode
} from '@scifig/editor-core';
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

  describe('replaceIconWithUpload', () => {
    it('replaces an icon in place keeping ID, center, rotation, locks, and anchored arrows (single undo)', () => {
      const doc = createEmptyDocument({ title: 'Teste replace' });
      const left = makeRect('left', 20, 100, 60, 60);
      const right = makeRect('right', 300, 100, 60, 60);
      const midIcon: IconNode = {
        id: 'mid_icon',
        type: 'icon',
        name: 'Bomba',
        assetId: 'old_pump',
        parentId: null,
        x: 150,
        y: 90,
        width: 80,
        height: 80,
        rotation: 15,
        scaleX: 1,
        scaleY: 1,
        flipX: true,
        flipY: false,
        opacity: 0.9,
        visible: true,
        locked: false,
        sizeLocked: true,
        sourceViewBox: { x: 0, y: 0, width: 100, height: 100 },
        colorOverrides: { '#000000': '#ff0000' },
        preserveAspectRatio: 'xMidYMid meet'
      };
      doc.nodes['left'] = left;
      doc.nodes['mid_icon'] = midIcon;
      doc.nodes['right'] = right;
      doc.nodeOrder.push('left', 'mid_icon', 'right');
      useEditorStore.getState().loadScifigDocument(doc);
      useEditorStore.getState().autoConnectNodes('horizontal');

      const beforeConns = getConnectors();
      expect(beforeConns).toHaveLength(2);

      useEditorStore.getState().replaceIconWithUpload(
        'mid_icon',
        {
          assetId: 'upload_svg_newpump',
          title: 'Nova Bomba',
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="200" height="100" fill="#0f766e"/></svg>',
          viewBox: { x: 0, y: 0, width: 200, height: 100 },
          extractedColors: ['#0f766e'],
          hash: 'newpump123',
          neutralizedThreats: 0
        },
        { skipSaveLibrary: true }
      );

      const updated = useEditorStore.getState().doc.nodes['mid_icon'] as IconNode;
      expect(updated.id).toBe('mid_icon');
      expect(updated.assetId).toBe('upload_svg_newpump');
      expect(updated.name).toBe('Nova Bomba');
      expect(updated.width).toBe(80);
      expect(updated.height).toBe(40); // 2:1 aspect preserved inside 80x80 box!
      expect(updated.x + updated.width / 2).toBeCloseTo(190, 0); // center preserved
      expect(updated.y + updated.height / 2).toBeCloseTo(130, 0);
      expect(updated.rotation).toBe(15);
      expect(updated.flipX).toBe(true);
      expect(updated.sizeLocked).toBe(true);
      expect(updated.colorOverrides).toEqual({});

      // Both arrows stayed anchored to mid_icon!
      const afterConns = getConnectors();
      expect(afterConns).toHaveLength(2);
      expect(afterConns.map((c) => `${c.sourceAnchor.nodeId}->${c.targetAnchor.nodeId}`)).toEqual([
        'left->mid_icon',
        'mid_icon->right'
      ]);

      // Single Undo restores original icon!
      useEditorStore.getState().undo();
      const reverted = useEditorStore.getState().doc.nodes['mid_icon'] as IconNode;
      expect(reverted.assetId).toBe('old_pump');
      expect(reverted.name).toBe('Bomba');
      expect(reverted.height).toBe(80);
    });

    it('replaces a ShapeNode (Caixa) in place with an IconNode keeping all arrows and single undo', () => {
      const doc = createEmptyDocument({ title: 'Teste replace shape' });
      const left = makeRect('left', 20, 100, 60, 60);
      const midBox = makeRect('mid_box', 150, 108, 88, 44);
      midBox.name = 'Preparo';
      midBox.rotation = 10;
      const right = makeRect('right', 300, 100, 60, 60);
      doc.nodes['left'] = left;
      doc.nodes['mid_box'] = midBox;
      doc.nodes['right'] = right;
      doc.nodeOrder.push('left', 'mid_box', 'right');
      useEditorStore.getState().loadScifigDocument(doc);
      useEditorStore.getState().autoConnectNodes('horizontal');

      expect(getConnectors()).toHaveLength(2);

      useEditorStore.getState().replaceIconWithUpload(
        'mid_box',
        {
          assetId: 'upload_svg_preparo',
          title: 'Preparo SVG',
          svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><circle cx="60" cy="60" r="45" fill="#0f766e"/></svg>',
          viewBox: { x: 0, y: 0, width: 120, height: 120 },
          extractedColors: ['#0f766e'],
          hash: 'preparo123',
          neutralizedThreats: 0
        },
        { skipSaveLibrary: true }
      );

      const converted = useEditorStore.getState().doc.nodes['mid_box'] as IconNode;
      expect(converted.type).toBe('icon');
      expect(converted.id).toBe('mid_box');
      expect(converted.assetId).toBe('upload_svg_preparo');
      expect(converted.name).toBe('Preparo');
      expect(converted.rotation).toBe(10);
      expect(converted.x + converted.width / 2).toBeCloseTo(194, 0);
      expect(converted.y + converted.height / 2).toBeCloseTo(130, 0);

      const afterConns = getConnectors();
      expect(afterConns).toHaveLength(2);
      expect(afterConns.map((c) => `${c.sourceAnchor.nodeId}->${c.targetAnchor.nodeId}`)).toEqual([
        'left->mid_box',
        'mid_box->right'
      ]);

      useEditorStore.getState().undo();
      const reverted = useEditorStore.getState().doc.nodes['mid_box'] as ShapeNode;
      expect(reverted.type).toBe('shape');
      expect(reverted.name).toBe('Preparo');
    });
  });

  describe('insertDraftFromText anti-overlap label placement', () => {
    it('moves "Preparo" label away from the descending vertical arrow in 2-row snake layout', async () => {
      const plan = parseKeywordArrowChain(
        'Matriz → Distorção → Preparo → Separação → Compensação → Exatidão',
        { keywordMode: true }
      )!;
      expect(plan.entities).toHaveLength(6);

      // Default: 'above'
      await useEditorStore.getState().insertDraftFromText(plan, new Map(), {
        layout: 'snake',
        placement: 'replace',
        includeArrows: true,
        useIcons: true,
        labelPreference: 'above'
      });
      const stAbove = useEditorStore.getState().doc;
      const nodesAbove = Object.values(stAbove.nodes);
      const preparoBox = nodesAbove.find((n) => n.type === 'shape' && n.name === 'Preparo') as ShapeNode;
      const preparoLbl = nodesAbove.find((n) => n.type === 'text' && n.text === 'Preparo') as TextNode;
      expect(preparoBox).toBeTruthy();
      expect(preparoLbl).toBeTruthy();
      // Label sits strictly above the box so the downward arrow never crosses it
      expect(preparoLbl.y + preparoLbl.height).toBeLessThanOrEqual(preparoBox.y);

      // Alternative: 'side'
      await useEditorStore.getState().insertDraftFromText(plan, new Map(), {
        layout: 'snake',
        placement: 'replace',
        includeArrows: true,
        useIcons: true,
        labelPreference: 'side'
      });
      const stSide = useEditorStore.getState().doc;
      const nodesSide = Object.values(stSide.nodes);
      const preparoBoxS = nodesSide.find((n) => n.type === 'shape' && n.name === 'Preparo') as ShapeNode;
      const preparoLblS = nodesSide.find((n) => n.type === 'text' && n.text === 'Preparo') as TextNode;
      expect(preparoLblS.x).toBeGreaterThanOrEqual(preparoBoxS.x + preparoBoxS.width);
    });
  });

  describe('custom anchor points & replicate', () => {
    it('adds, moves (syncing arrows), replicates to all items, and undoes cleanly', () => {
      const doc = createEmptyDocument({ title: 'Anchor replicate' });
      const a = makeRect('a', 40, 100, 80, 60);
      const b = makeRect('b', 200, 100, 100, 80);
      const c = makeRect('c', 380, 100, 60, 60);
      doc.nodes['a'] = a;
      doc.nodes['b'] = b;
      doc.nodes['c'] = c;
      doc.nodeOrder.push('a', 'b', 'c');
      useEditorStore.getState().loadScifigDocument(doc);

      const ancId = useEditorStore.getState().addCustomAnchor('a', 0.5, 0.5, 'Centro');
      expect(ancId).toBeTruthy();

      useEditorStore.getState().createConnectorBetween(
        { nodeId: 'a', side: 'custom', anchorId: ancId!, relX: 0.5, relY: 0.5, x: 80, y: 130 },
        { nodeId: 'b', side: 'left', relX: 0, relY: 0.5, x: 200, y: 140 },
        'straight'
      );

      // Moving the custom anchor updates the connected arrow live
      useEditorStore.getState().moveCustomAnchor('a', ancId!, 0.9, 0.25);
      const conn = getConnectors()[0]!;
      expect(conn.sourceAnchor.x).toBeCloseTo(40 + 80 * 0.9, 1);
      expect(conn.sourceAnchor.y).toBeCloseTo(100 + 60 * 0.25, 1);

      // Replicate to ALL other connectable nodes (b & c)
      const count = useEditorStore.getState().replicateCustomAnchors('a', 'all');
      expect(count).toBe(2);
      expect(useEditorStore.getState().doc.nodes['b']?.customAnchors).toHaveLength(1);
      expect(useEditorStore.getState().doc.nodes['b']?.customAnchors?.[0]?.relX).toBe(0.9);
      expect(useEditorStore.getState().doc.nodes['c']?.customAnchors?.[0]?.relY).toBe(0.25);
      // Unique anchor IDs per node
      expect(useEditorStore.getState().doc.nodes['b']?.customAnchors?.[0]?.id).not.toBe(
        useEditorStore.getState().doc.nodes['c']?.customAnchors?.[0]?.id
      );

      // Single Undo reverts replication on BOTH b and c
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().doc.nodes['b']?.customAnchors ?? []).toHaveLength(0);
      expect(useEditorStore.getState().doc.nodes['c']?.customAnchors ?? []).toHaveLength(0);

      // Removing the custom anchor clears anchorId reference without deleting the arrow
      useEditorStore.getState().removeCustomAnchor('a', ancId!);
      expect(useEditorStore.getState().doc.nodes['a']?.customAnchors ?? []).toHaveLength(0);
      expect(getConnectors()[0]?.sourceAnchor.anchorId).toBeUndefined();
    });
  });

  describe('scaleSelected', () => {
    it('expands and shrinks all selected items proportionally keeping arrows anchored and respecting sizeLocked', () => {
      const doc = createEmptyDocument({ title: 'Scale all' });
      const a = makeRect('a', 100, 100, 80, 60);
      const b = makeRect('b', 300, 100, 80, 60);
      const locked = makeRect('locked', 500, 100, 80, 60);
      locked.sizeLocked = true;
      doc.nodes['a'] = a;
      doc.nodes['b'] = b;
      doc.nodes['locked'] = locked;
      doc.nodeOrder.push('a', 'b', 'locked');
      useEditorStore.getState().loadScifigDocument(doc);
      useEditorStore.getState().autoConnectNodes('horizontal');

      useEditorStore.getState().selectAll();
      const count = useEditorStore.getState().scaleSelected(1.2);
      expect(count).toBe(2); // locked node skipped!

      const a2 = useEditorStore.getState().doc.nodes['a'] as ShapeNode;
      const b2 = useEditorStore.getState().doc.nodes['b'] as ShapeNode;
      const l2 = useEditorStore.getState().doc.nodes['locked'] as ShapeNode;
      expect(a2.width).toBeCloseTo(96, 1);
      expect(a2.height).toBeCloseTo(72, 1);
      expect(b2.width).toBeCloseTo(96, 1);
      expect(l2.width).toBe(80); // unchanged because sizeLocked!

      // Connected arrow endpoint followed the scaled right edge of 'a'
      const c0 = getConnectors().find((c) => c.sourceAnchor.nodeId === 'a' && c.targetAnchor.nodeId === 'b')!;
      expect(c0.sourceAnchor.x).toBeCloseTo(a2.x + a2.width, 1);
      expect(c0.targetAnchor.x).toBeCloseTo(b2.x, 1);

      // Single undo restores exact original sizes
      useEditorStore.getState().undo();
      expect((useEditorStore.getState().doc.nodes['a'] as ShapeNode).width).toBe(80);
    });
  });
});
