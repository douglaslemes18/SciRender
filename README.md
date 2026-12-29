<p align="center">
  <img src="docs/scirender-logo.svg" alt="SciRender Logo" width="96" height="96" />
</p>

<h1 align="center">SciRender — Local-First Scientific Illustration Studio</h1>

<p align="center">
  A <strong>100% free, local-first</strong> scientific illustration platform (no login required, no subscriptions, no paid APIs) built for researchers, students, and scientists to create publication-ready figures directly in the browser.
</p>

<p align="center">
  <a href="https://scirender.pages.dev/"><strong>Launch SciRender</strong></a> ·
  <a href="https://github.com/douglaslemes18/SciRender/releases"><strong>Releases</strong></a> ·
  <a href="CHANGELOG.md"><strong>Changelog (v0.2.2)</strong></a> ·
  <a href="LICENSE"><strong>MIT License</strong></a>
</p>

## Key Features

- **20,218+ Scientific Assets Across 14 Audited Open Sources**: PhyloPic v2, ChEMBL (2D molecules & approved drugs), Reactome, Bioicons, Servier Medical Art (SMART), Health Icons, SciDraw (Zenodo), Colony-Care, Analytical & Lab (HPLC/GC/PCR/Glassware), SBOL Visual, GHS & ADR, SciSVG, **LabIcons**, and **Wikimedia / DBCLS / LabEqx**.
- **32 Editable Scientific Templates + Custom Templates**: Organized with pinned subtabs (`Templates` / `Panels`), quick category filters, journal presets (`Nature`, `Science`, `Cell`, A4, 16:9), and lightweight static SVG thumbnails generated at build time.
- **Hybrid Graphics Engine (Konva Canvas 2D + HTML/SVG Overlay)**: Physical rulers (`mm`/`cm`/`in`/`px`), multi-panel layouts (`A`/`B`/`C` with *Duplicate Step*), 4-corner resizing, inline scientific text formatting (`H_{2}O`, `Ca^{2+}`, Greek symbols), anchored magnetic arrows, and **5 parametric brushes** (lipid bilayer, DNA, RNA, blood vessel, and chain).
- **Smart Connector Insertion ("Add a step in the middle")**:
  - Drag an icon **directly from the library** or move an existing element over any connected arrow (`Filter → Plate`) to split it automatically into **`Filter → Cell → Plate`** with a live teal preview and **single-step Undo/Redo**.
  - Preserves stroke color, width, dash style, curve style (`straight`, `bezier`, `orthogonal`), and markers while preventing ambiguous overlaps.
  - Persistent mode toggle under **Artboard**: **`Auto`** (default — drop directly onto an arrow) or **`Ctrl`** (only split when holding `Ctrl`).
- **3-Stage Bilingual Smart Search (`smart-search.ts`)**: Exact-match-first ranking, separated PT↔EN scientific synonym groups, and Damerau-Levenshtein typo tolerance (`filtro`/`filtor` → `filtration 1/2`, `Funnel`; `hlpc` → `HPLC`; `agilent` → `Agilent HPLC`) shared across SQLite FTS5, the static sharded catalog, and AI matching.
- **100% Free Local AI Tools (Zero Paid APIs / No Giant LLMs)**:
  - **AI Visual Search (`VisualSearchModal`)**: Upload, paste (`Ctrl+V`), or capture a photo — robust 24-point background sampling, contrast normalization, mirror-invariant structural matching, quick samples (`HPLC`, `Microscope`, `Cell`, `Erlenmeyer`), match filters, multi-insert (`+`), optional quantized **CLIP `q8` (~150 MB cached)**, and Wikimedia Commons public SVG lookup.
  - **Methods / Abstract → Figure Draft (`TextToDraftModal`)**: Live dual preview (**Real SVGs** + **Schematic flow** with verb labels), independent clickable cards (default: SVG icons only; toggle both if desired), click-and-drag batch selection, icon deduplication, acyclic forward-flow parsing, and optional **`[EN]` semantic AI (`MiniLM-L6-v2`, ~23 MB cached)**.
  - **Instant 0 MB Helpers**: Contextual next-element ribbon (`NextElementBar`), automatic **Layout Polish** (`LayoutPolishModal`), and **Plot Digitizer** (`PlotDigitizerModal`).
  - **Optional On-Demand**: Local scientific **OCR (`Tesseract.js`)** and **AI Background Removal (`RMBG-1.4` via Transformers.js)** with explicit pre-download notices and instant fallbacks.
- **Mobile Studio Experience (`MobileStudioShell`)**: Touch-first layout for phones and tablets with bottom navigation (`Icons`, `Templates`, `+`, `Edit`, `More`), pinch/pan gestures, collapsible filters, landscape support, and full feature parity.
- **Advanced Typography (`FontPickerModal`)**: Lazy-loaded catalog of **208 Google Fonts**, automatic **Fontsource (jsDelivr CDN)** fallback, optional **Local Font Access API** (Chromium), favorites/recents, real weights (`100`–`900`), `H₂O → Ca²⁺` sample preview, and 1-click font pairings.
- **Scientific Generators & Preflight**: **Charts & R²** (`ChartBuilderModal`), **Protocol Flowchart Wizard** (`FlowWizardModal`), **2D ChEMBL Molecules** (`ChemDrawQuickModal`), **6–96 Well Microplate Designer** (`MicroplateModal`), and **Journal Preflight / Auto-Caption** (`CaptionPreflightModal`).
- **Accessibility & Full Editorial Export**: Colorblind-safe palettes (**Okabe-Ito**, **Viridis**, **Tol Bright**, **Grayscale**), real-time CVD simulator, Dark Mode, auto-detected **`PT | EN`**, **SVG**, **PNG (150/300/600 DPI)**, **TIFF 6.0**, **EPS (CMYK/RGB)**, **PDF (sRGB)**, native **`.scifig`**, **15 citation formats**, and local `IndexedDB` autosave/backups.

---

## Quick Start (Local)

### Windows (1 Click)
1. Install [Node.js 22+](https://nodejs.org/) and run `npm install` once in the project folder.
2. Double-click **`iniciar-scirender.bat`** to start the local server on port `4321` and open `http://127.0.0.1:4321/editor`.

### Manual Commands

```bash
npm install
npm run test                    # 49 unit tests (15 test files — editor-core + asset-pipeline)
npm run typecheck               # Strict TypeScript check
npm run build:web               # Web build + static template SVG thumbnails
npm run build                   # Build all workspaces
npm run api                     # Local server (SQLite FTS5 API + UI at http://127.0.0.1:4321/editor)
npm run dev                     # Vite dev server (http://localhost:5173)
npm run export:static-catalog   # Regenerate compacted catalog shards (manifest + 3 shards)
```

---

## Free Deployment (GitHub + Cloudflare Pages)

SciRender ships with a **compacted, sharded static catalog** (`catalog-manifest.json` + `catalog-core.json`, `catalog-chembl.json`, and `catalog-phylopic.json` in `apps/editor-web/public/data/`) for fast first load well below Cloudflare Pages limits, plus a strict allowlist Pages Function (`functions/api/catalog/proxy-svg.ts`) to load all 14 sources without CORS errors.

1. Push this repository to **GitHub**.
2. Connect it in **Cloudflare Pages** with:
   - **Framework preset:** `None`
   - **Root directory:** `/`
   - **Build command:** `npm run build:web`
   - **Build output directory:** `apps/editor-web/dist`
   - **Environment variable:** `NODE_VERSION = 22`
3. Click **Save and Deploy** — SciRender runs completely free on `*.pages.dev` (or your custom domain).

## Monorepo Structure

- `packages/editor-core` — Pure core (zero React/DOM/Konva): Scene Graph v1, atomic Command Manager (Undo/Redo), smart connector insertion & magnetic ports, 3-stage smart search, compacted catalog codec, AI Layer 1 engines, charts, flowcharts, microplates, parametric brushes, 32 templates, CVD palettes/harmonizer, preflight, and citations.
- `packages/asset-pipeline` — Ingestion pipeline for 14 open sources, SVG sanitizer, SQLite FTS5 database with 3-stage search, and sharded static catalog exporter.
- `apps/catalog-api` — Single local server (SQLite FTS5 API + static UI).
- `apps/editor-web` — React + Vite + Tailwind + Konva + IndexedDB frontend, `MobileStudioShell`, lazy-loaded AI/typography modals, and SVG/PNG/TIFF/EPS/PDF exporters.
- `functions/` — Cloudflare Pages Function CORS proxy for the 14 open scientific sources.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) and [GitHub Releases](https://github.com/douglaslemes18/SciRender/releases) for version history and detailed release notes.

## License

[MIT](LICENSE)
