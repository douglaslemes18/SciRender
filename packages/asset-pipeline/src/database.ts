import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  expandSearchToken,
  foldSearchText,
  resolveFuzzyTerms,
  type CatalogItem,
  type ViewBox
} from '@scifig/editor-core';
import { REGISTERED_SOURCES, type SourceDescriptor } from './sources.js';

export interface StoredAssetRecord {
  id: string;
  hash: string;
  titleEn: string;
  titlePt: string;
  tagsEn: string[];
  tagsPt: string[];
  categoryPath: string[];
  source: string;
  author: string;
  license: string;
  sourceUrl: string;
  remoteSvgUrl: string | null;
  shareAlike: boolean;
  citationDoi: string | null;
  extractedColors: string[];
  viewBox: ViewBox | null;
  format: 'svg' | 'png' | '3d-tool';
  cachedSvgPath: string | null;
  cachedThumbPath: string | null;
}

export interface SearchQuery {
  q?: string;
  source?: string;
  excludeSources?: string[];
  license?: string;
  category?: string;
  onlyCached?: boolean;
  excludeShareAlike?: boolean;
  limit?: number;
  offset?: number;
}

export interface SearchResult {
  total: number;
  items: CatalogItem[];
}

export interface SourceStatusRow extends SourceDescriptor {
  itemCount: number;
  cachedCount: number;
  status: string;
  lastSyncedAt: string | null;
  lastMessage: string | null;
}

function compileFtsToken(tok: string, expandSynonyms: boolean): string {
  const clean = foldSearchText(tok).replace(/[^\p{L}\p{N}_-]+/gu, '');
  if (!clean) return '';
  if (!expandSynonyms) return `"${clean}"*`;
  const terms = expandSearchToken(clean);
  if (terms.length <= 1) return `"${clean}"*`;
  const safeTerms = Array.from(
    new Set(
      terms
        .map((t) => t.replace(/[^\p{L}\p{N}_ -]+/gu, ' ').trim())
        .filter((t) => t.length >= 2)
    )
  ).slice(0, 12);
  if (safeTerms.length <= 1) return `"${clean}"*`;
  // Exact/multi-word phrases stay quoted; single words use prefix wildcard
  const parts = safeTerms.map((t) => (t.includes(' ') ? `"${t}"` : `"${t}"*`));
  return `(${parts.join(' OR ')})`;
}

function buildFtsQuery(raw: string, expandSynonyms = true): string | null {
  const orGroups = raw
    .split(/\s*\|\s*|\s+OR\s+/i)
    .map((g) => g.trim())
    .filter(Boolean);
  const compiled: string[] = [];
  for (const group of orGroups) {
    const tokens = group
      .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 1);
    if (tokens.length === 0) continue;
    const tokenClauses = tokens
      .map((t) => compileFtsToken(t, expandSynonyms))
      .filter(Boolean);
    if (tokenClauses.length === 0) continue;
    if (tokenClauses.length === 1) {
      compiled.push(tokenClauses[0]!);
    } else {
      compiled.push(`(${tokenClauses.join(' AND ')})`);
    }
  }
  if (compiled.length === 0) return null;
  return compiled.join(' OR ');
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * SQLite + FTS5 catalog database powered by Node's built-in `node:sqlite`.
 * Enforces mandatory licensing columns (`source`, `author`, `license`, `source_url`) as NOT NULL.
 */
export class CatalogDatabase {
  readonly db: DatabaseSync;
  readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
    this.seedRegisteredSources();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        home_url TEXT NOT NULL,
        default_license TEXT NOT NULL,
        share_alike INTEGER NOT NULL DEFAULT 0,
        format TEXT NOT NULL,
        mode TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        last_synced_at TEXT,
        last_message TEXT
      );

      CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,
        hash TEXT NOT NULL,
        title_en TEXT NOT NULL,
        title_pt TEXT NOT NULL,
        tags_en_json TEXT NOT NULL,
        tags_pt_json TEXT NOT NULL,
        category_path_json TEXT NOT NULL,
        source TEXT NOT NULL CHECK(length(trim(source)) > 0),
        author TEXT NOT NULL CHECK(length(trim(author)) > 0),
        license TEXT NOT NULL CHECK(length(trim(license)) > 0),
        source_url TEXT NOT NULL CHECK(length(trim(source_url)) > 0),
        remote_svg_url TEXT,
        share_alike INTEGER NOT NULL DEFAULT 0,
        citation_doi TEXT,
        extracted_colors_json TEXT NOT NULL DEFAULT '[]',
        view_box_json TEXT,
        format TEXT NOT NULL DEFAULT 'svg',
        cached_svg_path TEXT,
        cached_thumb_path TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_assets_source ON assets(source);
      CREATE INDEX IF NOT EXISTS idx_assets_license ON assets(license);
      CREATE INDEX IF NOT EXISTS idx_assets_cached ON assets(cached_svg_path);

      CREATE VIRTUAL TABLE IF NOT EXISTS assets_fts USING fts5(
        id UNINDEXED,
        title_en,
        title_pt,
        tags_en,
        tags_pt,
        category_text,
        author,
        source,
        tokenize='unicode61 remove_diacritics 2'
      );
    `);
  }

  private seedRegisteredSources(): void {
    const stmt = this.db.prepare(`
      INSERT INTO sources (id, name, home_url, default_license, share_alike, format, mode, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        home_url = excluded.home_url,
        default_license = excluded.default_license,
        share_alike = excluded.share_alike,
        format = excluded.format,
        mode = excluded.mode
    `);
    for (const src of REGISTERED_SOURCES) {
      const initialStatus = src.mode === 'companion-tool' ? 'companion-tool' : 'pending';
      stmt.run(
        src.id,
        src.name,
        src.homeUrl,
        src.defaultLicense,
        src.shareAlike ? 1 : 0,
        src.format,
        src.mode,
        initialStatus
      );
    }
  }

  updateSourceStatus(sourceId: string, status: string, message: string): void {
    this.db
      .prepare(
        `UPDATE sources SET status = ?, last_synced_at = ?, last_message = ? WHERE id = ?`
      )
      .run(status, new Date().toISOString(), message, sourceId);
  }

  upsertAssets(records: readonly StoredAssetRecord[]): number {
    if (records.length === 0) return 0;
    const now = new Date().toISOString();

    const upsertAsset = this.db.prepare(`
      INSERT INTO assets (
        id, hash, title_en, title_pt, tags_en_json, tags_pt_json, category_path_json,
        source, author, license, source_url, remote_svg_url, share_alike, citation_doi,
        extracted_colors_json, view_box_json, format, cached_svg_path, cached_thumb_path,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        hash = CASE WHEN excluded.cached_svg_path IS NOT NULL OR assets.cached_svg_path IS NULL THEN excluded.hash ELSE assets.hash END,
        title_en = excluded.title_en,
        title_pt = excluded.title_pt,
        tags_en_json = excluded.tags_en_json,
        tags_pt_json = excluded.tags_pt_json,
        category_path_json = excluded.category_path_json,
        source = excluded.source,
        author = excluded.author,
        license = excluded.license,
        source_url = excluded.source_url,
        remote_svg_url = COALESCE(excluded.remote_svg_url, assets.remote_svg_url),
        share_alike = excluded.share_alike,
        citation_doi = COALESCE(excluded.citation_doi, assets.citation_doi),
        extracted_colors_json = CASE WHEN excluded.extracted_colors_json != '[]' THEN excluded.extracted_colors_json ELSE assets.extracted_colors_json END,
        view_box_json = COALESCE(excluded.view_box_json, assets.view_box_json),
        format = excluded.format,
        cached_svg_path = COALESCE(excluded.cached_svg_path, assets.cached_svg_path),
        cached_thumb_path = COALESCE(excluded.cached_thumb_path, assets.cached_thumb_path),
        updated_at = excluded.updated_at
    `);

    const delFts = this.db.prepare(`DELETE FROM assets_fts WHERE id = ?`);
    const insFts = this.db.prepare(`
      INSERT INTO assets_fts (id, title_en, title_pt, tags_en, tags_pt, category_text, author, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.exec('BEGIN');
    try {
      for (const r of records) {
        if (!r.source.trim() || !r.author.trim() || !r.license.trim() || !r.sourceUrl.trim()) {
          throw new Error(`Ativo "${r.id}" rejeitado: campos de licença obrigatórios ausentes.`);
        }
        upsertAsset.run(
          r.id,
          r.hash,
          r.titleEn,
          r.titlePt,
          JSON.stringify(r.tagsEn),
          JSON.stringify(r.tagsPt),
          JSON.stringify(r.categoryPath),
          r.source,
          r.author,
          r.license,
          r.sourceUrl,
          r.remoteSvgUrl,
          r.shareAlike ? 1 : 0,
          r.citationDoi,
          JSON.stringify(r.extractedColors),
          r.viewBox ? JSON.stringify(r.viewBox) : null,
          r.format,
          r.cachedSvgPath,
          r.cachedThumbPath,
          now,
          now
        );
        delFts.run(r.id);
        insFts.run(
          r.id,
          r.titleEn,
          r.titlePt,
          r.tagsEn.join(' '),
          r.tagsPt.join(' '),
          r.categoryPath.join(' '),
          r.author,
          r.source
        );
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return records.length;
  }

  markAssetCached(
    id: string,
    info: {
      hash: string;
      extractedColors: string[];
      viewBox: ViewBox;
      cachedSvgPath: string;
      cachedThumbPath: string | null;
    }
  ): void {
    this.db
      .prepare(
        `UPDATE assets
         SET hash = ?, extracted_colors_json = ?, view_box_json = ?,
             cached_svg_path = ?, cached_thumb_path = COALESCE(?, cached_thumb_path), updated_at = ?
         WHERE id = ?`
      )
      .run(
        info.hash,
        JSON.stringify(info.extractedColors),
        JSON.stringify(info.viewBox),
        info.cachedSvgPath,
        info.cachedThumbPath,
        new Date().toISOString(),
        id
      );
  }

  getAssetRowById(id: string): Record<string, unknown> | null {
    const row = this.db.prepare(`SELECT * FROM assets WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    return row ?? null;
  }

  mapRowToCatalogItem(row: Record<string, unknown>, apiBase = '/api/catalog'): CatalogItem {
    const id = String(row['id']);
    return {
      id,
      hash: String(row['hash']),
      titleEn: String(row['title_en']),
      titlePt: String(row['title_pt']),
      tagsEn: safeJsonParse<string[]>(row['tags_en_json'] as string | null, []),
      tagsPt: safeJsonParse<string[]>(row['tags_pt_json'] as string | null, []),
      categoryPath: safeJsonParse<string[]>(row['category_path_json'] as string | null, ['Geral']),
      thumbnailUrl: `${apiBase}/assets/${encodeURIComponent(id)}/thumb`,
      svgUrl: `${apiBase}/assets/${encodeURIComponent(id)}/svg`,
      extractedColors: safeJsonParse<string[]>(row['extracted_colors_json'] as string | null, []),
      source: String(row['source']),
      author: String(row['author']),
      license: String(row['license']),
      sourceUrl: String(row['source_url']),
      shareAlike: Boolean(row['share_alike']),
      citationDoi: row['citation_doi'] ? String(row['citation_doi']) : undefined,
      viewBox: safeJsonParse<ViewBox | undefined>(row['view_box_json'] as string | null, undefined),
      format: (row['format'] as 'svg' | 'png' | '3d-tool') ?? 'svg',
      cached: Boolean(row['cached_svg_path'])
    };
  }

  searchAssets(query: SearchQuery, apiBase = '/api/catalog'): SearchResult {
    const limit = Math.max(1, Math.min(600, query.limit ?? 60));
    const offset = Math.max(0, query.offset ?? 0);
    const where: string[] = [];
    const params: Array<string | number> = [];

    if (query.source) {
      where.push('a.source = ?');
      params.push(query.source);
    }
    if (query.excludeSources && query.excludeSources.length > 0) {
      where.push(`a.source NOT IN (${query.excludeSources.map(() => '?').join(', ')})`);
      for (const s of query.excludeSources) params.push(s);
    }
    if (query.license) {
      where.push('a.license LIKE ?');
      params.push(`%${query.license}%`);
    }
    if (query.category) {
      const cats = query.category
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cats.length === 1) {
        where.push('a.category_path_json LIKE ?');
        params.push(`%${cats[0]}%`);
      } else if (cats.length > 1) {
        where.push(`(${cats.map(() => 'a.category_path_json LIKE ?').join(' OR ')})`);
        for (const c of cats) params.push(`%${c}%`);
      }
    }
    if (query.onlyCached) {
      where.push('a.cached_svg_path IS NOT NULL');
    }
    if (query.excludeShareAlike) {
      where.push('a.share_alike = 0');
    }

    const runFts = (expr: string, customLimit = limit, customOffset = offset): { total: number; items: CatalogItem[] } => {
      const whereClause = where.length > 0 ? `AND ${where.join(' AND ')}` : '';
      const countRow = this.db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM assets_fts f
           JOIN assets a ON a.id = f.id
           WHERE assets_fts MATCH ? ${whereClause}`
        )
        .get(expr, ...params) as { cnt: number };

      const rows = this.db
        .prepare(
          `SELECT a.*
           FROM assets_fts f
           JOIN assets a ON a.id = f.id
           WHERE assets_fts MATCH ? ${whereClause}
           ORDER BY (CASE WHEN lower(a.title_en) LIKE ? THEN 0 ELSE 1 END), bm25(assets_fts), (a.cached_svg_path IS NOT NULL) DESC, a.title_en ASC
           LIMIT ? OFFSET ?`
        )
        .all(expr, ...params, `%${(query.q ?? '').trim().toLowerCase()}%`, customLimit, customOffset) as Array<Record<string, unknown>>;

      return {
        total: Number(countRow.cnt),
        items: rows.map((r) => this.mapRowToCatalogItem(r, apiBase))
      };
    };

    const exactExpr = query.q ? buildFtsQuery(query.q, false) : null;
    const synExpr = query.q ? buildFtsQuery(query.q, true) : null;

    if (exactExpr) {
      // Stage 1: Exact user tokens first (so `agilent` -> Agilent HPLC, `chromatogram` -> curve/plot, NOT 200 columns!)
      const exactRes = runFts(exactExpr);

      // Stage 2: Expand PT<->EN synonyms cleanly when exact misses or to append related items after exact hits
      if (synExpr && synExpr !== exactExpr) {
        if (exactRes.total === 0) {
          const synRes = runFts(synExpr);
          if (synRes.total > 0) return synRes;
        } else if (offset === 0 && exactRes.items.length < Math.min(limit, 24)) {
          const synRes = runFts(synExpr, limit, 0);
          const seen = new Set(exactRes.items.map((it) => it.id));
          const merged = [...exactRes.items];
          for (const it of synRes.items) {
            if (!seen.has(it.id)) {
              seen.add(it.id);
              merged.push(it);
              if (merged.length >= limit) break;
            }
          }
          return { total: Math.max(exactRes.total, synRes.total), items: merged };
        }
      }

      if (exactRes.total > 0) return exactRes;

      // Stage 3: Automatic typo-tolerant fuzzy fallback (e.g. `filtor` -> `filter` / `filtration` / `filtro`)
      if (query.q) {
        const rawTokens = foldSearchText(query.q)
          .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 4);
        if (rawTokens.length >= 1 && rawTokens.length <= 2) {
          const fuzzyTerms = new Set<string>();
          for (const t of rawTokens) {
            for (const cand of resolveFuzzyTerms(t, undefined, 4)) {
              fuzzyTerms.add(cand);
            }
          }
          if (fuzzyTerms.size > 0) {
            const fuzzyExpr = Array.from(fuzzyTerms)
              .slice(0, 12)
              .map((t) => (t.includes(' ') ? `"${t}"` : `"${t}"*`))
              .join(' OR ');
            return runFts(fuzzyExpr);
          }
        }
      }
      return exactRes;
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const countRow = this.db
      .prepare(`SELECT COUNT(*) AS cnt FROM assets a ${whereClause}`)
      .get(...params) as { cnt: number };

    const rows = this.db
      .prepare(
        `SELECT a.*
         FROM assets a
         ${whereClause}
         ORDER BY (a.cached_svg_path IS NOT NULL) DESC, a.source ASC, a.title_en ASC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Array<Record<string, unknown>>;

    return {
      total: Number(countRow.cnt),
      items: rows.map((r) => this.mapRowToCatalogItem(r, apiBase))
    };
  }

  registerCustomSource(src: {
    id: string;
    name: string;
    homeUrl: string;
    defaultLicense: string;
    shareAlike: boolean;
    lastMessage: string;
  }): void {
    this.db
      .prepare(`
        INSERT INTO sources (id, name, home_url, default_license, share_alike, format, mode, status, last_synced_at, last_message)
        VALUES (?, ?, ?, ?, ?, 'svg', 'online-api', 'synced', ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          home_url = excluded.home_url,
          default_license = excluded.default_license,
          share_alike = excluded.share_alike,
          status = 'synced',
          last_synced_at = excluded.last_synced_at,
          last_message = excluded.last_message
      `)
      .run(
        src.id,
        src.name,
        src.homeUrl,
        src.defaultLicense,
        src.shareAlike ? 1 : 0,
        new Date().toISOString(),
        src.lastMessage
      );
  }

  getSourcesStatus(): SourceStatusRow[] {
    const dbRows = this.db
      .prepare(
        `SELECT s.id, s.name, s.home_url, s.default_license, s.share_alike, s.format, s.mode,
                s.status, s.last_synced_at, s.last_message,
                COUNT(a.id) AS item_count,
                SUM(CASE WHEN a.cached_svg_path IS NOT NULL THEN 1 ELSE 0 END) AS cached_count
         FROM sources s
         LEFT JOIN assets a ON a.source = s.id
         GROUP BY s.id`
      )
      .all() as Array<Record<string, unknown>>;

    const byId = new Map(dbRows.map((r) => [String(r['id']), r]));
    const registeredIds = new Set<string>(REGISTERED_SOURCES.map((d) => d.id));
    const builtIn: SourceStatusRow[] = REGISTERED_SOURCES.map((desc) => {
      const row = byId.get(desc.id);
      return {
        ...desc,
        itemCount: Number(row?.['item_count'] ?? 0),
        cachedCount: Number(row?.['cached_count'] ?? 0),
        status: String(row?.['status'] ?? 'pending'),
        lastSyncedAt: row?.['last_synced_at'] ? String(row['last_synced_at']) : null,
        lastMessage: row?.['last_message'] ? String(row['last_message']) : null
      };
    });

    const custom: SourceStatusRow[] = dbRows
      .filter((r) => !registeredIds.has(String(r['id'])))
      .map((r) => ({
        id: String(r['id']) as SourceStatusRow['id'],
        name: String(r['name']),
        homeUrl: String(r['home_url']),
        defaultLicense: String(r['default_license']),
        shareAlike: Boolean(r['share_alike']),
        format: (r['format'] as 'svg' | 'png' | '3d-tool') ?? 'svg',
        mode: (r['mode'] as 'online-api' | 'online-catalog' | 'companion-tool') ?? 'online-api',
        attributionNote: `Fonte personalizada adicionada pelo usuário (${String(r['default_license'])}).`,
        description: String(r['last_message'] ?? 'Fonte personalizada.'),
        itemCount: Number(r['item_count'] ?? 0),
        cachedCount: Number(r['cached_count'] ?? 0),
        status: String(r['status'] ?? 'synced'),
        lastSyncedAt: r['last_synced_at'] ? String(r['last_synced_at']) : null,
        lastMessage: r['last_message'] ? String(r['last_message']) : null
      }));

    return [...builtIn, ...custom];
  }

  close(): void {
    this.db.close();
  }
}
