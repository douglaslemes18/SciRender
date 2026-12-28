import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { CatalogDatabase } from './database.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const DB_PATH = join(REPO_ROOT, 'data', 'catalog.db');
const OUT_DIR = join(REPO_ROOT, 'apps', 'editor-web', 'public', 'data');

export type CompactCatalogTuple = [
  id: string,
  titleEn: string,
  titlePt: string,
  source: string,
  author: string,
  license: string,
  shareAlike: 0 | 1,
  categoryPath: string,
  tags: string,
  sourceUrl: string,
  remoteSvgUrl: string
];

function main(): void {
  const db = new CatalogDatabase(DB_PATH);
  mkdirSync(OUT_DIR, { recursive: true });

  const sources = db.getSourcesStatus().filter((s) => s.id !== 'adversarial-fixture' && s.itemCount > 0);
  writeFileSync(join(OUT_DIR, 'sources.json'), JSON.stringify({ sources }), 'utf8');

  const rows = db.db
    .prepare(
      `SELECT id, title_en, title_pt, source, author, license, share_alike,
              category_path_json, tags_en_json, tags_pt_json, source_url, remote_svg_url
       FROM assets
       WHERE source != 'adversarial-fixture'
       ORDER BY title_en COLLATE NOCASE ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const items: CompactCatalogTuple[] = rows.map((r) => {
    let cats: string[] = [];
    let tagsEn: string[] = [];
    let tagsPt: string[] = [];
    try {
      cats = JSON.parse(String(r['category_path_json'] ?? '[]')) as string[];
    } catch {}
    try {
      tagsEn = JSON.parse(String(r['tags_en_json'] ?? '[]')) as string[];
    } catch {}
    try {
      tagsPt = JSON.parse(String(r['tags_pt_json'] ?? '[]')) as string[];
    } catch {}

    const mergedTags = [...new Set([...tagsEn, ...tagsPt])].slice(0, 10).join(' ');
    return [
      String(r['id'] ?? ''),
      String(r['title_en'] ?? ''),
      String(r['title_pt'] ?? ''),
      String(r['source'] ?? ''),
      String(r['author'] ?? ''),
      String(r['license'] ?? ''),
      Number(r['share_alike'] ?? 0) ? 1 : 0,
      cats.join(' / '),
      mergedTags,
      String(r['source_url'] ?? ''),
      String(r['remote_svg_url'] ?? '')
    ];
  });

  const payload = {
    version: 1,
    generatedAt: new Date().toISOString(),
    total: items.length,
    items
  };

  const outPath = join(OUT_DIR, 'catalog-static.json');
  const json = JSON.stringify(payload);
  writeFileSync(outPath, json, 'utf8');

  const mb = (Buffer.byteLength(json, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(`Exported ${items.length} items across ${sources.length} sources -> ${outPath} (${mb} MB raw JSON)`);
}

main();
