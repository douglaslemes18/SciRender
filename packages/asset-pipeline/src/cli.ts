import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { exportCatalogJsonSchema, exportSceneGraphJsonSchema } from '@scifig/editor-core';
import { CatalogDatabase } from './database.js';
import { ingestAllConfiguredSources, seedAdversarialFixtures } from './ingest-online.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const DATA_DIR = process.env['SCIFIG_DATA_DIR'] ?? join(REPO_ROOT, 'data');
const DB_PATH = join(DATA_DIR, 'catalog.db');
const SVG_STORE_DIR = join(DATA_DIR, 'svg-store');
const THUMB_DIR = join(DATA_DIR, 'thumbs');
const SCHEMAS_DIR = join(REPO_ROOT, 'docs', 'schemas');

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? 'stats';

  if (cmd === 'export-schemas') {
    mkdirSync(SCHEMAS_DIR, { recursive: true });
    writeFileSync(
      join(SCHEMAS_DIR, 'scene-graph.v1.json'),
      JSON.stringify(exportSceneGraphJsonSchema(), null, 2),
      'utf8'
    );
    writeFileSync(
      join(SCHEMAS_DIR, 'catalog.v1.json'),
      JSON.stringify(exportCatalogJsonSchema(), null, 2),
      'utf8'
    );
    console.log(`Schemas v1 exportados em ${SCHEMAS_DIR}`);
    return;
  }

  const db = new CatalogDatabase(DB_PATH);
  try {
    if (cmd === 'seed-fixtures') {
      const fx = seedAdversarialFixtures(db, { svgStoreDir: SVG_STORE_DIR, thumbDir: THUMB_DIR });
      console.log(`Fixtures adversariais gravadas: ${fx.length}`);
      return;
    }

    if (cmd === 'ingest') {
      const prefetchArg = process.argv.find((a) => a.startsWith('--prefetch='));
      const prefetchSvgCount = prefetchArg ? parseInt(prefetchArg.split('=')[1] ?? '520', 10) : 520;
      const skipThumbs = process.argv.includes('--no-thumbs');

      console.log(`Iniciando coleta online -> ${DB_PATH} (prefetch SVGs=${prefetchSvgCount})...`);
      const summaries = await ingestAllConfiguredSources(db, {
        prefetchSvgCount,
        concurrency: 12,
        svgStoreDir: SVG_STORE_DIR,
        thumbDir: THUMB_DIR,
        skipThumbnails: skipThumbs
      });
      for (const s of summaries) {
        console.log(`[${s.source}] ${s.status}: ${s.message}`);
      }
      return;
    }

    if (cmd === 'stats') {
      const sources = db.getSourcesStatus();
      const total = db.searchAssets({ limit: 1 }).total;
      const cached = db.searchAssets({ onlyCached: true, limit: 1 }).total;
      console.log(`DB: ${DB_PATH} | Total indexado: ${total} | SVGs normalizados em cache: ${cached}`);
      for (const s of sources) {
        console.log(`  - ${s.id}: ${s.itemCount} itens (${s.cachedCount} em cache) [${s.status}]`);
      }
      return;
    }

    throw new Error(`Comando desconhecido: ${cmd}. Use: export-schemas | ingest [--prefetch=520] | seed-fixtures | stats`);
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
