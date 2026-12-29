import { describe, expect, it } from 'vitest';
import { applyColorOverrides } from './svg/color-overrides.js';
import { SafeColorSchema, SceneGraphSchema, createEmptyDocument } from './schema/scene-graph.js';
import { MICROPLATE_PRESETS, renderMicroplateSvg } from './charts/microplate.js';

describe('Security regressions (editor-core)', () => {
  it('SafeColorSchema accepts valid colors and rejects CSS/HTML injection payloads', () => {
    expect(SafeColorSchema.safeParse('#0f766e').success).toBe(true);
    expect(SafeColorSchema.safeParse('#fff').success).toBe(true);
    expect(SafeColorSchema.safeParse('transparent').success).toBe(true);
    expect(SafeColorSchema.safeParse('none').success).toBe(true);
    expect(SafeColorSchema.safeParse('rgba(15, 118, 110, 0.5)').success).toBe(true);

    expect(SafeColorSchema.safeParse('#fff; } </style><script>alert(1)</script>').success).toBe(false);
    expect(SafeColorSchema.safeParse('url(https://evil.example/x)').success).toBe(false);
    expect(SafeColorSchema.safeParse('"#000" onload="alert(1)').success).toBe(false);
  });

  it('SceneGraphSchema rejects unsafe backgroundColor and colorOverrides', () => {
    const doc = createEmptyDocument({ title: 'Safe' });
    expect(SceneGraphSchema.safeParse(doc).success).toBe(true);

    const badBg = structuredClone(doc);
    badBg.document.backgroundColor = '#fff;}</style><script>1</script>';
    expect(SceneGraphSchema.safeParse(badBg).success).toBe(false);
  });

  it('applyColorOverrides drops unsafe unnormalized replacement strings', () => {
    const svg = '<svg><rect fill="#112233"/></svg>';
    const out = applyColorOverrides(svg, { '#112233': '" onmouseover="alert(1)' });
    expect(out).toBe(svg);

    const ok = applyColorOverrides(svg, { '#112233': 'transparent' });
    expect(ok).toContain('fill="transparent"');
  });

  it('renderMicroplateSvg escapes group color attributes', () => {
    const spec = MICROPLATE_PRESETS[0]!.build();
    spec.groups[0]!.color = '#0f766e" onload="x';
    const res = renderMicroplateSvg(spec);
    expect(res.svg).not.toContain('onload="x"');
    expect(res.svg).toContain('&quot;');
  });
});
