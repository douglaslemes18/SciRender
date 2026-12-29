<p align="center">
  <img src="docs/scirender-logo.svg" alt="SciRender Logo" width="96" height="96" />
</p>

<h1 align="center">SciRender — Estúdio de Ilustração Científica (Local-First)</h1>

<p align="center">
  Plataforma web <strong>100% local e gratuita</strong> de ilustração científica (sem login obrigatório, sem assinaturas e sem servidor pago), voltada para pesquisadores, estudantes e profissionais de ciências criarem figuras com qualidade editorial direto no navegador.
</p>

<p align="center">
  <a href="https://scirender.pages.dev/"><strong>Abrir SciRender</strong></a> ·
  <a href="https://github.com/douglaslemes18/SciRender/releases"><strong>Releases</strong></a> ·
  <a href="CHANGELOG.md"><strong>Changelog (v0.2.1)</strong></a> ·
  <a href="LICENSE"><strong>Licença MIT</strong></a>
</p>

## Principais Recursos

- **+20.218 itens científicos em 14 fontes abertas auditadas**: PhyloPic v2, ChEMBL (moléculas 2D e fármacos aprovados), Reactome, Bioicons, Servier Medical Art (SMART), Health Icons, SciDraw (Zenodo), Colony-Care, Analytical & Lab (HPLC/GC/PCR/Vidrarias), SBOL Visual, GHS & ADR, SciSVG, **LabIcons** e **Wikimedia / DBCLS / LabEqx**.
- **32 templates científicos editáveis + templates próprios**: organizados com sub-abas fixas (`Modelos` / `Painéis`), filtros por área, presets de periódicos (`Nature`, `Science`, `Cell`, A4, 16:9) e miniaturas leves pré-geradas na build.
- **Motor Gráfico Híbrido (Konva Canvas 2D + Overlay HTML/SVG)**: réguas físicas em `mm`/`cm`/`in`/`px`, painéis A/B/C com *Duplicar Etapa*, redimensionamento pelos 4 cantos, edição inline de texto científico (`H_{2}O`, `Ca^{2+}`, símbolos gregos), setas magnéticas ancoradas e **5 pincéis paramétricos** (bicamada lipídica, DNA, RNA, vaso sanguíneo e cadeia).
- **Novidades da v0.2.0**:
  - **Experiência Mobile (`MobileStudioShell`)**: interface otimizada para toque em smartphones e tablets com barra inferior (`Ícones`, `Templates`, `+`, `Editar`, `Mais`), gestos de pinça/pan, filtros recolhíveis e suporte a orientação paisagem sem perder recursos do desktop.
  - **Busca inteligente PT↔EN tolerante a erros (`smart-search.ts`)**: sinônimos bidirecionais (ex.: `filtro` ↔ `filter` ↔ `filtration` ↔ `funnel`), stemming leve e correção automática de digitação (`filtor` → `filtration`, `hlpc` → `hplc`) compartilhados entre SQLite FTS5, catálogo estático e IA.
  - **IA 100% local e gratuita (zero API paga / sem LLMs gigantes)**:
    - *Camada instantânea (0 MB extra)*: **Busca visual por foto** (`VisualSearchModal`), **Sugestão contextual** (`NextElementBar`), **Polir layout** (`LayoutPolishModal`), **Texto → Rascunho de figura** (`TextToDraftModal`, com pré-visualização dupla ao vivo de SVGs reais + esquema e seleção em lote por clique-e-arraste) e **Digitalizador de gráficos** (`PlotDigitizerModal`).
    - *Camada opcional sob demanda (lazy-load + aviso prévio)*: **OCR científico local** (`Tesseract.js`) e **Remoção de fundo por IA** (`RMBG-1.4` quantizado via Transformers.js), mantendo o removedor instantâneo por cor como padrão.
  - **Tipografia Avançada (`FontPickerModal`)**: catálogo lazy com **208 Google Fonts**, alternância/fallback automático com **Fontsource (jsDelivr CDN)**, suporte opcional a **fontes locais do PC** (`window.queryLocalFonts()` em Chromium), favoritos/recentes, preview com `H₂O → Ca²⁺`, pesos reais (`100`–`900`) e pares tipográficos em 1 clique.
  - **Novas ferramentas científicas**: **Gráficos & R²** (`ChartBuilderModal`), **Fluxograma de protocolo** (`FlowWizardModal`), **Moléculas 2D ChEMBL** (`ChemDrawQuickModal`), **Designer de Microplacas 6–96 poços** (`MicroplateModal`) e **Preflight Editorial / Legenda automática** (`CaptionPreflightModal`).
- **Acessibilidade e Revisão**: paletas seguras para daltonismo (**Okabe-Ito**, **Viridis**, **Tol Bright**, **Escala de cinza**), simulador CVD em tempo real, alerta de fonte `< 6 pt`, notas de revisão ancoradas em `(x, y)`, **Modo Noturno** e **`PT | EN` automático** conforme o idioma/região do navegador.
- **Exportação Editorial Completa (100% no navegador)**: **SVG vetorial**, **PNG (150/300/600 DPI)**, **TIFF 6.0 (300/600 DPI)**, **EPS PostScript Level 3 (CMYK/RGB)**, **PDF vetorial (sRGB)**, **Copiar PNG/SVG**, arquivo nativo **`.scifig`** e **15 formatos de citação** (Legenda PT/EN, ABNT, APA 7, Vancouver, Nature, ACS, IEEE, Chicago, Harvard, MLA 9, BibTeX, RIS, Markdown).
- **Privacidade e Backup Local**: autosave automático em `IndexedDB`, biblioteca *Meus Uploads*, *Meus Projetos* e backup completo em `.json`.

---

## Como Rodar Localmente (Windows — 1 Clique)

1. Instale o [Node.js 22+](https://nodejs.org/) e execute `npm install` uma vez na pasta do projeto.
2. Dê duplo clique em **`iniciar-scirender.bat`** — ele compila (se necessário), inicia o servidor local único na porta `4321` e abre `http://127.0.0.1:4321/editor`.

### Comandos manuais

```bash
npm install
npm run test                    # 43 testes unitários (14 arquivos — editor-core + asset-pipeline)
npm run typecheck               # Verificação TypeScript estrita
npm run build:web               # Build web + miniaturas SVG estáticas dos templates
npm run build                   # Build completo de todos os pacotes
npm run api                     # Servidor único (API SQLite + UI em http://127.0.0.1:4321/editor)
npm run dev                     # Modo desenvolvimento Vite (http://localhost:5173)
npm run export:static-catalog   # Gera catálogo compactado em shards (catalog-manifest.json + shards)
```

---

## Deploy 100% Gratuito (GitHub + Cloudflare Pages)

O projeto usa **catálogo estático compactado em shards** com dicionários de strings (`catalog-manifest.json` + `catalog-core.json`, `catalog-chembl.json` e `catalog-phylopic.json` em `apps/editor-web/public/data/`) para carregamento rápido bem abaixo dos limites do Cloudflare Pages, além de uma Pages Function (`functions/api/catalog/proxy-svg.ts`) com allowlist estrita para carregar todas as 14 fontes sem erro de CORS.

1. Suba este repositório para o **GitHub**.
2. No painel do **Cloudflare Pages**, conecte o repositório com as configurações:
   - **Framework preset:** `None`
   - **Root directory:** `/`
   - **Build command:** `npm run build:web`
   - **Build output directory:** `apps/editor-web/dist`
   - **Variável de ambiente:** `NODE_VERSION = 22`
3. Clique em **Save and Deploy** — o SciRender ficará no ar gratuitamente em `*.pages.dev` (ou em um subdomínio seu), sem afetar outros sites da sua conta.

## Estrutura do Monorepo

- `packages/editor-core` — Núcleo puro (zero React/DOM/Konva): Scene Graph v1, Command Manager (Undo/Redo atômico), catálogo compactado em shards, IA Camada 1, gráficos, fluxogramas, microplacas, conectores magnéticos, pincéis paramétricos, 32 templates científicos, harmonizador/paletas CVD, preflight e gerador de citações.
- `packages/asset-pipeline` — Pipeline de ingestão das 14 fontes, sanitização SVG, normalização, SQLite FTS5 e exportador estático em shards.
- `apps/catalog-api` — Servidor local único (API SQLite FTS5 + UI estática).
- `apps/editor-web` — Interface React + Vite + Tailwind + Konva + IndexedDB, `MobileStudioShell`, modais lazy-load de IA/tipografia e exportadores PNG/TIFF/EPS/SVG/PDF.
- `functions/` — Cloudflare Pages Function de proxy CORS (allowlist das 14 fontes científicas).

## Histórico de Versões

Consulte o [CHANGELOG.md](CHANGELOG.md) e a página de [Releases](https://github.com/douglaslemes18/SciRender/releases) para o detalhamento de cada versão.

## Licença

[MIT](LICENSE)
