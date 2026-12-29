import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  encodeCompactShard,
  pruneRedundantTags,
  type CatalogManifestV2,
  type CatalogRecord,
  type CatalogShardManifestEntry
} from '@scifig/editor-core';
import { CatalogDatabase } from './database.js';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..');
const DB_PATH = join(REPO_ROOT, 'data', 'catalog.db');
const OUT_DIR = join(REPO_ROOT, 'apps', 'editor-web', 'public', 'data');

/** Large specialized databases get their own shards so core icons load first and shards stay well under 5 MB. */
const DEDICATED_SHARD_SOURCES = new Set(['chembl', 'phylopic']);
const MAX_SHARD_ITEMS = 12_000;

function rowToCatalogRecord(r: Record<string, unknown>): CatalogRecord {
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

  const titleEn = String(r['title_en'] ?? '');
  const titlePt = String(r['title_pt'] ?? '');
  const categoryPath = cats.join(' / ');
  const prunedTags = pruneRedundantTags([...tagsEn, ...tagsPt], titleEn, titlePt, categoryPath)
    .slice(0, 10)
    .join(' ');

  return {
    id: String(r['id'] ?? ''),
    titleEn,
    titlePt,
    source: String(r['source'] ?? ''),
    author: String(r['author'] ?? ''),
    license: String(r['license'] ?? ''),
    shareAlike: Number(r['share_alike'] ?? 0) ? true : false,
    categoryPath,
    tags: prunedTags,
    sourceUrl: String(r['source_url'] ?? ''),
    remoteSvgUrl: String(r['remote_svg_url'] ?? '')
  };
}

function writeShard(
  shardId: string,
  fileName: string,
  records: CatalogRecord[],
  priority: number
): CatalogShardManifestEntry {
  const shard = encodeCompactShard(shardId, records);
  const json = JSON.stringify(shard);
  const buf = Buffer.from(json, 'utf8');
  writeFileSync(join(OUT_DIR, fileName), buf);
  const gzBytes = gzipSync(buf).length;
  const sources = [...new Set(records.map((r) => r.source))].sort();
  console.log(
    `  ${fileName.padEnd(28)} ${String(records.length).padStart(6)} items | ${(buf.length / 1024).toFixed(1).padStart(7)} KB raw | ${(gzBytes / 1024).toFixed(1).padStart(6)} KB gzip | ${sources.length} src`
  );
  return {
    id: shardId,
    file: `/data/${fileName}`,
    count: records.length,
    sources,
    priority,
    bytes: buf.length
  };
}

function main(): void {
  const db = new CatalogDatabase(DB_PATH);
  mkdirSync(OUT_DIR, { recursive: true });

  // Clean up legacy monolithic static file & stale shards
  for (const name of readdirSync(OUT_DIR)) {
    if (name === 'catalog-static.json' || /^catalog-(core|chembl|phylopic|extra)(-\d+)?\.json$/.test(name)) {
      rmSync(join(OUT_DIR, name), { force: true });
    }
  }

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

  const coreRecords: CatalogRecord[] = [];
  const dedicatedBuckets = new Map<string, CatalogRecord[]>();

  for (const row of rows) {
    const rec = rowToCatalogRecord(row);
    if (DEDICATED_SHARD_SOURCES.has(rec.source)) {
      let bucket = dedicatedBuckets.get(rec.source);
      if (!bucket) {
        bucket = [];
        dedicatedBuckets.set(rec.source, bucket);
      }
      bucket.push(rec);
    } else {
      coreRecords.push(rec);
    }
  }

  const manifestShards: CatalogShardManifestEntry[] = [];
  let totalRaw = 0;

  console.log(`Exporting compact sharded catalog (v2) from ${rows.length} assets across ${sources.length} sources:`);

  // Priority 0: Curated & illustrated scientific icons (auto-chunked if > MAX_SHARD_ITEMS)
  if (coreRecords.length <= MAX_SHARD_ITEMS) {
    const entry = writeShard('core', 'catalog-core.json', coreRecords, 0);
    manifestShards.push(entry);
    totalRaw += entry.bytes;
  } else {
    for (let i = 0; i < coreRecords.length; i += MAX_SHARD_ITEMS) {
      const part = Math.floor(i / MAX_SHARD_ITEMS) + 1;
      const entry = writeShard(`core-${part}`, `catalog-core-${part}.json`, coreRecords.slice(i, i + MAX_SHARD_ITEMS), 0);
      manifestShards.push(entry);
      totalRaw += entry.bytes;
    }
  }

  // Priority 1+: Large specialized sources (each auto-chunked so every file stays well below 5 MB)
  let nextPriority = 1;
  for (const srcId of ['chembl', 'phylopic']) {
    const bucket = dedicatedBuckets.get(srcId);
    if (!bucket || bucket.length === 0) continue;
    if (bucket.length <= MAX_SHARD_ITEMS) {
      const entry = writeShard(srcId, `catalog-${srcId}.json`, bucket, nextPriority++);
      manifestShards.push(entry);
      totalRaw += entry.bytes;
    } else {
      for (let i = 0; i < bucket.length; i += MAX_SHARD_ITEMS) {
        const part = Math.floor(i / MAX_SHARD_ITEMS) + 1;
        const entry = writeShard(`${srcId}-${part}`, `catalog-${srcId}-${part}.json`, bucket.slice(i, i + MAX_SHARD_ITEMS), nextPriority++);
        manifestShards.push(entry);
        totalRaw += entry.bytes;
      }
    }
  }

  const manifest: CatalogManifestV2 = {
    version: 2,
    generatedAt: new Date().toISOString(),
    total: rows.length,
    shards: manifestShards
  };

  const manifestJson = JSON.stringify(manifest);
  const manifestPath = join(OUT_DIR, 'catalog-manifest.json');
  writeFileSync(manifestPath, manifestJson, 'utf8');

  console.log(
    `Total: ${rows.length} items in ${manifestShards.length} shards | ${((totalRaw + Buffer.byteLength(manifestJson, 'utf8')) / (1024 * 1024)).toFixed(2)} MB raw -> ${manifestPath}`
  );
}

main();
