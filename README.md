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
  <a href="https://github.com/douglaslemes18/SciRender/releases/tag/v0.2.7"><strong>v0.2.7</strong></a> ·
  <a href="CHANGELOG.md"><strong>Changelog</strong></a> ·
  <a href="LICENSE"><strong>MIT License</strong></a>
</p>

<p align="center">
  <img src="docs/scirender-demo.gif" alt="SciRender demo — Smart Connector Insertion and Mobile Studio" width="720" />
</p>

## Key Features

- **20,218+ Scientific Assets Across 14 Audited Open Sources**: PhyloPic v2, ChEMBL (2D molecules & approved drugs), Reactome, Bioicons, Servier Medical Art (SMART), Health Icons, SciDraw (Zenodo), Colony-Care, Analytical & Lab (HPLC/GC/PCR/Glassware), SBOL Visual, GHS & ADR, SciSVG, **LabIcons**, and **Wikimedia / DBCLS / LabEqx**.
- **32 Editable Scientific Templates + Custom Templates**: Organized with pinned subtabs (`Templates` / `Panels`), quick category filters, journal presets (`Nature`, `Science`, `Cell`, A4, 16:9), and lightweight static SVG thumbnails generated at build time.
- **Hybrid Graphics Engine (Konva Canvas 2D + HTML/SVG Overlay)**: Physical rulers (`mm`/`cm`/`in`/`px`), multi-panel layouts (`A`/`B`/`C` with *Duplicate Step*), 4-corner resizing, inline scientific text formatting (`H_{2}O`, `Ca^{2+}`, Greek symbols), anchored magnetic arrows, and **5 parametric brushes** (lipid bilayer, DNA, RNA, blood vessel, and chain).
- **Smart Connector Insertion, Bypass & Auto-Connect (`→ | ⌄`)**:
  - Drag an icon **directly from the library** or move an existing element over any arrow (connected or free) to split it automatically into **`Filter → Cell → Plate`** with a live teal preview and **single-step Undo/Redo**.
  - **1-Click Unlink / Bypass**: Persistent **`Auto | Ctrl`** pill right in the bottom-right zoom bar, **`Ctrl + Drag`** a linked node to pull it out (`A → B → C` → `A → C`), or tap **`Unlink`** at the front of the quick selection bar.
  - **Auto-Connect Arrows Menu (`→ | ⌄`)**: Split arrow button on the desktop toolbar and corner chevron badge on the floating toolbar (hold, right-click, or click chevron) to automatically connect SVGs/elements **Horizontally**, **Vertically**, **2 Rows (Snake)**, **Circular (Loop)**, or in **Insertion/Selection Order** — single-step Undo/Redo.
- **Lock Size & Customizable Keyboard Shortcuts (`shortcuts.ts`)**:
  - Prevent accidental resizing with **`sizeLocked`** (via quick bar, right-click context menu, inspector, or **`Ctrl+ç`**): keeps moving/editing enabled while hiding corner resize handles and highlighting an amber dashed border.
  - All 22 editor shortcuts are **fully customizable** in the **Shortcuts Settings** modal (`?`) with live key capture, conflict detection, per-row reset, global reset, and `localStorage` persistence.
- **Draggable, Customizable Floating Quick Toolbar (`FloatingQuickToolbar`)**:
  - Glassmorphic floating bar on **mobile** (vertical right-edge default, zero overlap with zoom/empty-artboard/bottom nav) and **optional on desktop** (toggle button in the top-right toolbar).
  - Drag to snap automatically to sides (vertical) or top/bottom (horizontal), customize/reorder items, toggle labels, and reset to default — saved independently for mobile and desktop in `localStorage`.
- **3-Stage Bilingual Smart Search (`smart-search.ts`)**: Exact-match-first ranking, separated PT↔EN scientific synonym groups, and Damerau-Levenshtein typo tolerance (`filtro`/`filtor` → `filtration 1/2`, `Funnel`; `hlpc` → `HPLC`; `agilent` → `Agilent HPLC`) shared across SQLite FTS5, the static sharded catalog, and AI matching.
- **AI SVG Studio (`AiSvgStudioModal`) — Cloud Generation & 0-Cost Local Vectorizer**:
  - **Generate SVG (AI)**: Prompt + 4 styles (`Flat Scientific`, `Line Art`, `Isometric`, `Schematic`) + optional reference image → double-sanitized editable vector icon (`sanitizeGeneratedSvg` + DOMPurify) rendered safely via `<img>` data URI, ready to insert or download.
  - **Local Image → SVG Vectorizer (0 MB / 0 API)**: Pure zero-dependency browser vectorizer (`image-vectorizer.ts`) supporting multi-color **Poster** (k-means 2–8 layers with seam-free stroke bleed) and **Silhouette** (alpha-aware opacity/threshold cutoff).
- **Multi-API BYOK ("My APIs & Routing") with Priority Failover**:
  - Connect **multiple API keys** simultaneously across **7 providers** (**Gemini**, **Groq**, **OpenRouter `:free`**, **DeepSeek**, **Grok/xAI**, **Cerebras**, and **OpenAI-compatible / Ollama / LM Studio**).
  - **Per-Area Routing**: Assign each AI independently to **SVG Studio**, **Text → Figure**, **Diagram OCR**, and **Visual Search** (e.g., `DeepSeek` for fast text/SVG + `Groq`/`Gemini` for vision), with `1º / 2º / 3º` priority ordering (`↑`/`↓`) and **automatic failover strictly between your own connected APIs** (never silently falls back to the site API).
  - **Security-First Key Handling**: Stored in `sessionStorage` by default (wiped when tab closes), optional `localStorage` opt-in, direct browser-to-provider CORS calls by default, optional stateless anti-SSRF relay (`/api/ai/byok`, fixed allowlist, `x-user-api-key` header only), HTTPS enforcement for non-local endpoints, and strict secret redaction in errors.
- **Server-Side Resilience (Cloudflare Gemini → Groq Automatic Fallback)**:
  - Default free site proxy (`/api/ai/diagram`) automatically fails over from `GEMINI_API_KEY` to `GROQ_API_KEY` (`qwen/qwen3.8-27b`, OTPM-safe token caps) when Gemini is overloaded or rate-limited.
- **In-Place Item Replacement (`ReplaceItemModal` & `ContextualSelectionBar`)**:
  - Select any icon and click **`Replace`** (or right-click → **`Replace icon (keep arrows)`** / **`Generate new SVG here (AI)`**) to swap it from the scientific library, **My Uploads**, disk upload, local vectorizer, or **AI SVG Studio** while preserving its exact ID, center, rotation, flips, locks, and **every anchored arrow** (single-step Undo/Redo).
- **Organized My Uploads (`SVG`, `JPG / PNG`, `Favorites`)**:
  - Separate tabs with live counts (`All`, `SVG`, `JPG / PNG`, `Favorites`), real format badges (`SVG`/`JPG`/`PNG`/`WEBP`/`GIF`), and 1-click **Favorite** stars persisted locally in IndexedDB.
- **100% Free Local AI Tools + Optional Cloud AI**:
  - **AI Visual Search (`VisualSearchModal`)**: Explicit **Cloud AI vs Local SigLIP** choice on upload and an always-visible live engine switcher (`desktop + mobile`), dynamic active-provider labels, quantized **SigLIP `int8` (`wasm q8`)** validated against the pre-indexed icon database, multi-insert (`+`), and Wikimedia Commons SVG lookup.
  - **Methods / Abstract → Figure Draft (`TextToDraftModal`)**: Live dual preview (**Real SVGs** with **`Auto arrows ON/OFF`** toggle + **Schematic flow** with verb labels), independent clickable cards, optional **`[EN]` semantic AI (`MiniLM-L6-v2`)**, and optional **Cloud AI (`PT/EN`)**.
  - **Instant 0 MB Helpers**: Contextual next-element ribbon (`NextElementBar`), automatic **Layout Polish** (`LayoutPolishModal`), and **Plot Digitizer** (`PlotDigitizerModal`).
  - **Optional On-Demand**: Local scientific **OCR (`Tesseract.js`)** + Cloud Diagram Extraction, and **Hybrid Background Removal** (`Original` / `Solid BG` flood-fill / **`BEN2-ONNX` WebGPU** or **`RMBG-1.4` WASM** with `<2%`/`>98%` sanity guard and 1-click **Original** restore).
- **Scientific Elements, Journal Themes & Serverless Share Links**:
  - **Tables / Colorbars / Vector Legends** (`ScientificElementsModal`), **1-click journal themes** (`Nature`, `Cell`, `ACS`, `Elsevier`), and compressed URL **`#fig=`** serverless share links (`share-link.ts`).
- **Mobile Studio Experience (`MobileStudioShell`)**: Touch-first layout for phones and tablets with bottom navigation (`Icons`, `Templates`, `+`, `Edit`, `More`), **draggable bottom sheets** with snap heights (`45%` / `72%` / `93%`), full safe-area scrolling, horizontal single-row modal presets, coherent **`Português | English`** selector, pinch/pan gestures, clean compositor redraws on tab resume/DPR changes, and full feature parity.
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
npm run test                    # 103 unit tests (26 test files)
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
   - **Environment variables:** `NODE_VERSION = 24` (and optional encrypted Secrets `GEMINI_API_KEY` + fallback `GROQ_API_KEY` for the default `/api/ai/diagram` proxy).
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
