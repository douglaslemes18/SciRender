import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { SCIENTIFIC_TEMPLATES, serializeSceneToSvg } from '@scifig/editor-core';

const FEATURED_IDS = [
  'signaling-pathway',
  'hplc-workflow',
  'western-blot',
  'graphical-abstract'
] as const;

const OUT_DIR = resolve(import.meta.dirname, '..', 'public', 'templates');
mkdirSync(OUT_DIR, { recursive: true });

for (const id of FEATURED_IDS) {
  const tpl = SCIENTIFIC_TEMPLATES.find((t) => t.id === id);
  if (!tpl) {
    throw new Error(`Featured template not found: ${id}`);
  }
  const svg = serializeSceneToSvg(tpl.build(), {}, {
    includeBackground: true,
    includePanels: true,
    includeMetadata: false,
    includeAnnotations: false
  });
  const outPath = join(OUT_DIR, `${id}.svg`);
  writeFileSync(outPath, svg, 'utf8');
  console.log(`Generated ${outPath} (${Buffer.byteLength(svg, 'utf8')} B)`);
}
