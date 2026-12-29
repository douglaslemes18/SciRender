import { describe, expect, it } from 'vitest';
import { isUnsafeUrl } from './limits.js';
import { parseInlineStyle } from './css-inline.js';
import { normalizeSvg } from './normalize.js';

describe('Security regressions (asset-pipeline)', () => {
  it('isUnsafeUrl enforces strict allowlist and strips control characters', () => {
    expect(isUnsafeUrl('#grad1')).toBe(false);
    expect(isUnsafeUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(false);
    expect(isUnsafeUrl('')).toBe(false);

    expect(isUnsafeUrl('other.svg#id')).toBe(true);
    expect(isUnsafeUrl('java\tscript:alert(1)')).toBe(true);
    expect(isUnsafeUrl('https://evil.example/tracker.svg')).toBe(true);
    expect(isUnsafeUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(true);
    expect(isUnsafeUrl('file:///etc/passwd')).toBe(true);
  });

  it('parseInlineStyle blocks data:, file:, https:, and expression() in CSS', () => {
    const map = parseInlineStyle(
      'fill:#0f766e; background:url(data:image/svg+xml;base64,PHN2Zz4=); filter:url(https://evil.example/f.svg#x); width:expression(alert(1))'
    );
    expect(map.get('fill')?.value).toBe('#0f766e');
    expect(map.has('background')).toBe(false);
    expect(map.has('filter')).toBe(false);
    expect(map.has('width')).toBe(false);
  });

  it('normalizeSvg rejects indirect container-based <use> cycles', () => {
    const cyclic =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></svg>';
    expect(() => normalizeSvg(cyclic)).toThrow(/ciclo/i);
  });
});
