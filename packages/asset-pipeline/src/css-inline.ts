import * as csstree from 'css-tree';
import { isUnsafeUrl } from './limits.js';

function hasUnsafeCssUrl(value: string): boolean {
  const urlOpenRe = /url\s*\(/gi;
  for (const m of value.matchAll(urlOpenRe)) {
    const startIdx = (m.index ?? 0) + m[0].length;
    const closeIdx = value.indexOf(')', startIdx);
    // Reject unclosed url( fragments (e.g. split by ';' inside data: URIs)
    if (closeIdx === -1) return true;
    const rawTarget = value
      .slice(startIdx, closeIdx)
      .trim()
      .replace(/^["']|["']$/g, '')
      .trim();
    if (isUnsafeUrl(rawTarget)) return true;
  }
  return /expression\s*\(/i.test(value);
}

export interface ParsedCssRule {
  selector: string;
  specificity: [number, number, number]; // [id, class, tag]
  order: number;
  declarations: Array<{ prop: string; value: string; important: boolean }>;
}

interface SimpleSelectorPart {
  tag?: string;
  id?: string;
  classes: string[];
}

export interface ElementContext {
  tag: string;
  id?: string;
  classes: string[];
  ancestors: ElementContext[];
}

function parseSimpleSelector(raw: string): SimpleSelectorPart | null {
  const token = raw.trim();
  if (!token) return null;
  if (token === '*') return { classes: [] };
  // Ignore unsupported pseudo-classes/attribute selectors gracefully
  if (/[:[\]]/.test(token)) return null;

  const part: SimpleSelectorPart = { classes: [] };
  let rest = token;

  const tagMatch = /^([a-zA-Z_][\w-]*)/.exec(rest);
  if (tagMatch && tagMatch[1]) {
    part.tag = tagMatch[1].toLowerCase();
    rest = rest.slice(tagMatch[0].length);
  }

  for (const m of rest.matchAll(/([#.])([a-zA-Z_][\w-]*)/g)) {
    const kind = m[1];
    const name = m[2];
    if (!name) continue;
    if (kind === '#') {
      part.id = name;
    } else if (kind === '.') {
      part.classes.push(name);
    }
  }

  // Reject if unparsed characters remain
  const reconstructed = rest.replace(/[#.][a-zA-Z_][\w-]*/g, '');
  if (reconstructed.trim().length > 0) return null;

  return part;
}

function computeSpecificity(parts: SimpleSelectorPart[]): [number, number, number] {
  let ids = 0;
  let classes = 0;
  let tags = 0;
  for (const p of parts) {
    if (p.id) ids += 1;
    classes += p.classes.length;
    if (p.tag) tags += 1;
  }
  return [ids, classes, tags];
}

export function compareSpecificity(
  a: [number, number, number],
  b: [number, number, number]
): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

function matchesSimple(part: SimpleSelectorPart, ctx: ElementContext): boolean {
  if (part.tag && ctx.tag.toLowerCase() !== part.tag) return false;
  if (part.id && ctx.id !== part.id) return false;
  for (const cls of part.classes) {
    if (!ctx.classes.includes(cls)) return false;
  }
  return true;
}

export function selectorMatchesElement(selector: string, ctx: ElementContext): boolean {
  const tokens = selector
    .trim()
    .split(/\s*(>|\s+)\s*/)
    .filter(Boolean);

  if (tokens.length === 0) return false;

  // Walk tokens right-to-left: [part, combinator, part, ...]
  const lastRaw = tokens[tokens.length - 1];
  if (!lastRaw || lastRaw === '>') return false;
  const targetPart = parseSimpleSelector(lastRaw);
  if (!targetPart || !matchesSimple(targetPart, ctx)) return false;

  let ancestorIdx = ctx.ancestors.length - 1;
  let i = tokens.length - 2;

  while (i >= 0) {
    let directChild = false;
    if (tokens[i] === '>') {
      directChild = true;
      i -= 1;
    }
    const prevRaw = tokens[i];
    i -= 1;
    if (!prevRaw) return false;
    const prevPart = parseSimpleSelector(prevRaw);
    if (!prevPart) return false;

    if (directChild) {
      const parent = ctx.ancestors[ancestorIdx];
      if (!parent || !matchesSimple(prevPart, parent)) return false;
      ancestorIdx -= 1;
    } else {
      let matched = false;
      while (ancestorIdx >= 0) {
        const candidate = ctx.ancestors[ancestorIdx];
        ancestorIdx -= 1;
        if (candidate && matchesSimple(prevPart, candidate)) {
          matched = true;
          break;
        }
      }
      if (!matched) return false;
    }
  }

  return true;
}

export function parseCssRules(cssText: string): ParsedCssRule[] {
  const rules: ParsedCssRule[] = [];
  let order = 0;

  let ast: csstree.CssNode;
  try {
    ast = csstree.parse(cssText, { parseAtrulePrelude: false, parseValue: false });
  } catch {
    return rules;
  }

  csstree.walk(ast, {
    visit: 'Rule',
    enter(node) {
      if (node.prelude.type !== 'SelectorList' && node.prelude.type !== 'Raw') return;
      const preludeStr = csstree.generate(node.prelude);
      const selectors = preludeStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const declarations: Array<{ prop: string; value: string; important: boolean }> = [];
      csstree.walk(node.block, {
        visit: 'Declaration',
        enter(decl) {
          const prop = decl.property.toLowerCase();
          const value = csstree.generate(decl.value).trim();
          // Block unsafe URLs / expressions inside CSS declarations
          if (hasUnsafeCssUrl(value)) return;
          declarations.push({ prop, value, important: Boolean(decl.important) });
        }
      });

      if (declarations.length === 0) return;

      for (const selector of selectors) {
        const parts = selector
          .split(/\s*(?:>|\s+)\s*/)
          .map((t) => parseSimpleSelector(t))
          .filter((p): p is SimpleSelectorPart => p !== null);
        if (parts.length === 0) continue;
        rules.push({
          selector,
          specificity: computeSpecificity(parts),
          order: order++,
          declarations
        });
      }
    }
  });

  return rules;
}

export function parseInlineStyle(styleText: string): Map<string, { value: string; important: boolean }> {
  const map = new Map<string, { value: string; important: boolean }>();
  if (!styleText.trim()) return map;
  for (const part of styleText.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    let val = part.slice(colonIdx + 1).trim();
    if (!prop || !val) continue;
    const important = /!important\s*$/i.test(val);
    val = val.replace(/\s*!important\s*$/i, '').trim();
    if (hasUnsafeCssUrl(val)) continue;
    map.set(prop, { value: val, important });
  }
  return map;
}
