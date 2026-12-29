import { createHash } from 'node:crypto';
import {
  extractColorsFromSvg,
  namespaceSvgIds,
  normalizeColorToHex,
  type ViewBox
} from '@scifig/editor-core';
import { XMLBuilder, XMLParser } from 'fast-xml-parser';
import { optimize } from 'svgo';
import {
  compareSpecificity,
  parseCssRules,
  parseInlineStyle,
  selectorMatchesElement,
  type ElementContext,
  type ParsedCssRule
} from './css-inline.js';
import {
  ALLOWED_SVG_TAGS,
  assertSafeRawSvg,
  FORBIDDEN_SVG_TAGS,
  isUnsafeUrl,
  PAINT_PROPERTIES,
  PRESENTATION_PROPERTIES,
  stripSafeDoctypeHeader,
  SVG_LIMITS
} from './limits.js';

export interface NormalizeSvgResult {
  svg: string;
  hash: string;
  viewBox: ViewBox;
  extractedColors: string[];
  warnings: string[];
  stats: {
    inputBytes: number;
    outputBytes: number;
    nodesKept: number;
    nodesRemoved: number;
    styleRulesInlined: number;
  };
}

type OrderedNode = Record<string, unknown>;

const xmlParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  trimValues: false,
  processEntities: false,
  commentPropName: '#comment'
});

const xmlBuilder = new XMLBuilder({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  format: false,
  suppressBooleanAttributes: false,
  suppressEmptyNode: true
});

function parseNumericAttr(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const m = /^\s*([+-]?[\d.]+)(?:px|pt|mm|cm|in|em|ex|%)?\s*$/i.exec(raw);
  if (!m || !m[1]) return null;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseViewBoxAttr(raw: unknown): ViewBox | null {
  if (typeof raw !== 'string') return null;
  const parts = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [x, y, width, height] = parts as [number, number, number, number];
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

function getTagName(node: OrderedNode): string | null {
  for (const key of Object.keys(node)) {
    if (key !== ':@' && key !== '#text' && key !== '#comment' && !key.startsWith('?')) {
      return key;
    }
  }
  return null;
}

function getAttrs(node: OrderedNode): Record<string, string> {
  const raw = node[':@'];
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k.startsWith('@_')) {
      result[k.slice(2)] = String(v);
    }
  }
  return result;
}

function setAttrs(node: OrderedNode, attrs: Record<string, string>): void {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) {
    out[`@_${k}`] = v;
  }
  node[':@'] = out;
}

function sanitizeAttrValue(attrName: string, rawVal: string): string | null {
  const lower = attrName.toLowerCase();
  if (lower.startsWith('on')) return null;

  if (lower === 'href' || lower === 'xlink:href' || lower === 'src') {
    if (isUnsafeUrl(rawVal)) return null;
    return rawVal;
  }

  if (lower === 'style') {
    // Strip unsafe external url(...) inside inline style
    const cleaned = rawVal.replace(/url\(\s*(["']?)([^)'"]+)\1\s*\)/gi, (full, _q: string, target: string) => {
      return isUnsafeUrl(target) ? 'none' : full;
    });
    return cleaned;
  }

  if (/url\(/i.test(rawVal)) {
    const cleaned = rawVal.replace(/url\(\s*(["']?)([^)'"]+)\1\s*\)/gi, (full, _q: string, target: string) => {
      return isUnsafeUrl(target) ? 'none' : full;
    });
    return cleaned;
  }

  return rawVal;
}

function collectStyleText(nodes: OrderedNode[], acc: string[]): void {
  for (const node of nodes) {
    const tag = getTagName(node);
    if (!tag) continue;
    const children = Array.isArray(node[tag]) ? (node[tag] as OrderedNode[]) : [];
    if (tag.toLowerCase() === 'style') {
      for (const ch of children) {
        if (typeof ch['#text'] === 'string') {
          acc.push(ch['#text']);
        }
      }
      continue;
    }
    collectStyleText(children, acc);
  }
}

function detectUseCycles(useEdges: Map<string, string[]>): void {
  const state = new Map<string, 1 | 2>(); // 1 = visiting, 2 = done
  let totalVisits = 0;

  const dfs = (nodeId: string, depth: number): void => {
    if (depth > 32 || ++totalVisits > SVG_LIMITS.maxUseExpansions) {
      throw new Error(`SVG rejeitado: ciclo ou expansão excessiva em <use> envolvendo "#${nodeId}".`);
    }
    const cur = state.get(nodeId);
    if (cur === 1) {
      throw new Error(`SVG rejeitado: ciclo indireto em <use> envolvendo "#${nodeId}".`);
    }
    if (cur === 2) return;
    state.set(nodeId, 1);
    const targets = useEdges.get(nodeId) ?? [];
    for (const t of targets) {
      dfs(t, depth + 1);
    }
    state.set(nodeId, 2);
  };

  for (const start of useEdges.keys()) {
    dfs(start, 0);
  }
}

function extractCanonicalPaintValue(prop: string, val: string): string {
  if (!PAINT_PROPERTIES.has(prop)) return val;
  const hex = normalizeColorToHex(val);
  return hex ?? val;
}

/**
 * Full deterministic normalization & sanitization pipeline for any SVG (catalog or user upload):
 * 1. Anti-SVG-Bomb guard (size, DOCTYPE/ENTITY, node count, depth, <use> cycles)
 * 2. Strict tag/attribute/URI allowlist sanitization (removes <script>, <foreignObject>, on*, external URLs)
 * 3. Specificity-aware `<style>` -> inline presentation attributes conversion
 * 4. Canonical `viewBox` normalization and color hex normalization
 * 5. Safe SVGO cleanup (preserving IDs, viewBox, shapes, and paint colors)
 * 6. Deterministic ID prefixing (`svg_<hash>__...`) across id, url(#...), href, and inline styles
 * 7. Extracted canonical palette + SHA-256 hash
 */
export function normalizeSvg(rawSvg: string, explicitPrefix?: string): NormalizeSvgResult {
  const warnings: string[] = [];
  const inputBytes = Buffer.byteLength(rawSvg, 'utf8');
  assertSafeRawSvg(rawSvg);

  // Strip XML declarations and strictly allowlisted Illustrator DOCTYPE blocks safely before parsing
  const cleanedRaw = stripSafeDoctypeHeader(rawSvg)
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const parsed = xmlParser.parse(cleanedRaw) as OrderedNode[];
  const rootSvg = parsed.find((n) => getTagName(n)?.toLowerCase() === 'svg');
  if (!rootSvg) {
    throw new Error('SVG inválido: elemento raiz <svg> não encontrado.');
  }

  // Gather CSS rules from <style> blocks first
  const styleTexts: string[] = [];
  collectStyleText([rootSvg], styleTexts);
  const cssRules: ParsedCssRule[] = styleTexts.flatMap((t) => parseCssRules(t));

  let nodesKept = 0;
  let nodesRemoved = 0;
  const useEdges = new Map<string, string[]>();
  const addUseEdge = (fromId: string, toId: string) => {
    let list = useEdges.get(fromId);
    if (!list) {
      list = [];
      useEdges.set(fromId, list);
    }
    list.push(toId);
  };
  let hasXlink = false;

  const sanitizeSubtree = (
    nodes: OrderedNode[],
    ancestors: ElementContext[],
    depth: number
  ): OrderedNode[] => {
    if (depth > SVG_LIMITS.maxDepth) {
      throw new Error(`SVG rejeitado: profundidade excede ${SVG_LIMITS.maxDepth} níveis.`);
    }

    const out: OrderedNode[] = [];
    for (const node of nodes) {
      if ('#comment' in node) {
        continue;
      }
      if ('#text' in node) {
        const text = node['#text'];
        if (typeof text === 'string' && text.length > 0) {
          out.push(node);
        }
        continue;
      }

      const tag = getTagName(node);
      if (!tag) continue;
      const lowerTag = tag.toLowerCase();

      // Remove <style> after inlining its rules
      if (lowerTag === 'style') {
        nodesRemoved += 1;
        continue;
      }

      if (FORBIDDEN_SVG_TAGS.has(lowerTag) || (!ALLOWED_SVG_TAGS.has(tag) && !ALLOWED_SVG_TAGS.has(lowerTag))) {
        nodesRemoved += 1;
        if (FORBIDDEN_SVG_TAGS.has(lowerTag)) {
          warnings.push(`Tag insegura removida: <${tag}>`);
        }
        continue;
      }

      if (++nodesKept > SVG_LIMITS.maxNodes) {
        throw new Error(`SVG rejeitado: número de nós excede ${SVG_LIMITS.maxNodes}.`);
      }

      const rawAttrs = getAttrs(node);
      const cleanAttrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawAttrs)) {
        const safe = sanitizeAttrValue(k, v);
        if (safe === null) {
          if (k.toLowerCase().startsWith('on')) {
            warnings.push(`Atributo de evento removido: ${k}`);
          } else {
            warnings.push(`Atributo inseguro removido: ${k}`);
          }
          continue;
        }
        if (k.toLowerCase() === 'xmlns:xlink' || k.toLowerCase().startsWith('xlink:')) {
          hasXlink = true;
        }
        cleanAttrs[k] = safe;
      }

      // Check direct and ancestor-container <use> cycle edges
      if (lowerTag === 'use') {
        const href = cleanAttrs['href'] ?? cleanAttrs['xlink:href'] ?? '';
        if (href.startsWith('#')) {
          const targetId = href.slice(1);
          if (cleanAttrs['id']) addUseEdge(cleanAttrs['id'], targetId);
          for (const anc of ancestors) {
            if (anc.id) addUseEdge(anc.id, targetId);
          }
        }
      }

      // Compute CSS cascade: presentation attrs < <style> rules < inline style="..."
      const classes = (cleanAttrs['class'] ?? '').split(/\s+/).filter(Boolean);
      const ctx: ElementContext = {
        tag,
        id: cleanAttrs['id'],
        classes,
        ancestors
      };

      const matched = new Map<string, { value: string; spec: [number, number, number]; order: number; important: boolean }>();
      for (const rule of cssRules) {
        if (!selectorMatchesElement(rule.selector, ctx)) continue;
        for (const decl of rule.declarations) {
          const prev = matched.get(decl.prop);
          const wins =
            !prev ||
            (decl.important && !prev.important) ||
            (decl.important === prev.important &&
              (compareSpecificity(rule.specificity, prev.spec) > 0 ||
                (compareSpecificity(rule.specificity, prev.spec) === 0 && rule.order > prev.order)));
          if (wins) {
            matched.set(decl.prop, {
              value: decl.value,
              spec: rule.specificity,
              order: rule.order,
              important: decl.important
            });
          }
        }
      }

      const inlineMap = parseInlineStyle(cleanAttrs['style'] ?? '');
      const remainingInline: string[] = [];

      // Apply matched <style> declarations unless overridden by inline style
      for (const [prop, winner] of matched.entries()) {
        const inlineEntry = inlineMap.get(prop);
        if (inlineEntry && (inlineEntry.important || !winner.important)) {
          continue;
        }
        if (sanitizeAttrValue(prop, winner.value) === null) continue;
        const canonical = extractCanonicalPaintValue(prop, winner.value);
        if (PRESENTATION_PROPERTIES.has(prop)) {
          cleanAttrs[prop] = canonical;
        } else {
          remainingInline.push(`${prop}:${canonical}`);
        }
      }

      // Apply inline style declarations (highest priority), normalizing paint props to attributes
      for (const [prop, entry] of inlineMap.entries()) {
        if (sanitizeAttrValue(prop, entry.value) === null) continue;
        const canonical = extractCanonicalPaintValue(prop, entry.value);
        if (PRESENTATION_PROPERTIES.has(prop)) {
          cleanAttrs[prop] = canonical;
        } else {
          remainingInline.push(`${prop}:${canonical}`);
        }
      }

      // Also normalize existing presentation paint attrs to canonical lowercase hex
      for (const paintProp of PAINT_PROPERTIES) {
        const current = cleanAttrs[paintProp];
        if (current !== undefined) {
          cleanAttrs[paintProp] = extractCanonicalPaintValue(paintProp, current);
        }
      }

      // Drop class attribute once <style> blocks have been inlined
      if (cssRules.length > 0 && 'class' in cleanAttrs) {
        delete cleanAttrs['class'];
      }
      if (remainingInline.length > 0) {
        cleanAttrs['style'] = remainingInline.join(';');
      } else {
        delete cleanAttrs['style'];
      }

      const rawChildren = Array.isArray(node[tag]) ? (node[tag] as OrderedNode[]) : [];
      const cleanChildren = sanitizeSubtree(rawChildren, [...ancestors, ctx], depth + 1);

      const rebuilt: OrderedNode = { [tag]: cleanChildren };
      setAttrs(rebuilt, cleanAttrs);
      out.push(rebuilt);
    }

    return out;
  };

  const sanitizedList = sanitizeSubtree([rootSvg], [], 0);
  const sanitizedRoot = sanitizedList[0];
  if (!sanitizedRoot) {
    throw new Error('SVG rejeitado durante sanitização.');
  }

  detectUseCycles(useEdges);

  // Standardize viewBox on root <svg>
  const rootTag = getTagName(sanitizedRoot) ?? 'svg';
  const rootAttrs = getAttrs(sanitizedRoot);
  let viewBox = parseViewBoxAttr(rootAttrs['viewBox']);
  if (!viewBox) {
    const w = parseNumericAttr(rootAttrs['width']);
    const h = parseNumericAttr(rootAttrs['height']);
    if (w && h) {
      viewBox = { x: 0, y: 0, width: w, height: h };
      warnings.push(`viewBox ausente: inferido de width/height (${w}x${h}).`);
    } else {
      viewBox = { x: 0, y: 0, width: 100, height: 100 };
      warnings.push('viewBox e dimensões ausentes: padronizado para 0 0 100 100.');
    }
  }
  rootAttrs['xmlns'] = 'http://www.w3.org/2000/svg';
  if (hasXlink) {
    rootAttrs['xmlns:xlink'] = 'http://www.w3.org/1999/xlink';
  }
  rootAttrs['viewBox'] = `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`;
  setAttrs(sanitizedRoot, rootAttrs);

  // Rebuild XML string
  const rebuiltXml = xmlBuilder.build([{ [rootTag]: sanitizedRoot[rootTag], ':@': sanitizedRoot[':@'] }]) as string;

  // Safe SVGO cleanup pass preserving IDs, viewBox, shapes, and paint semantics
  const svgoResult = optimize(rebuiltXml, {
    multipass: false,
    plugins: [
      'removeComments',
      'removeMetadata',
      'removeEmptyAttrs',
      'removeUselessDefs',
      'removeEmptyContainers',
      { name: 'cleanupNumericValues', params: { floatPrecision: 3 } }
    ]
  });

  // Compute deterministic content hash BEFORE prefixing so identical geometry deduplicates
  const contentHash = createHash('sha256').update(svgoResult.data).digest('hex').slice(0, 16);
  const prefix = explicitPrefix ?? `svg_${contentHash}`;
  const namespaced = namespaceSvgIds(svgoResult.data, prefix);
  const extractedColors = extractColorsFromSvg(namespaced);

  return {
    svg: namespaced,
    hash: contentHash,
    viewBox,
    extractedColors,
    warnings,
    stats: {
      inputBytes,
      outputBytes: Buffer.byteLength(namespaced, 'utf8'),
      nodesKept,
      nodesRemoved,
      styleRulesInlined: cssRules.length
    }
  };
}
