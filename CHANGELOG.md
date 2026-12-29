# Changelog

Todas as mudanças relevantes do **SciRender** são documentadas neste arquivo, seguindo [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [0.2.6] - 2026-12-29

### Novidades e Melhorias
- **Busca Visual IA reescrita com Google SigLIP + Banco Pré-Indexado (`visual-db-index.ts`, `build-visual-index.mjs`):**
  - Substituído `clip-vit-base-patch32` (`~152 MB`) por **`Xenova/siglip-base-patch16-224`** (`vision_model_int8.onnx` somente, **`~89.7 MB`**, **-41%** de download).
  - Pré-computados offline em `apps/editor-web/public/data/` (**`1.571` ícones ilustrados + `50` conceitos multi-prompt** quantizados em `int8`): `visual-index-siglip.bin` (`1.178 KB`), `siglip-concepts.bin` (`37,5 KB`), `visual-index-struct.bin` (`141,1 KB`) e `visual-index-meta.json` (`132,6 KB`).
  - Validação direta **`foto → ícone`** no banco com votação de consenso nos Top-10 vizinhos **antes** da busca semântica (na foto de Kitasato, `kitasato` virou `#1` e `Liver` caiu de `#1` para `#264`).
  - Forçado `wasm q8` (`~1s`) em [clip-worker.ts](apps/editor-web/src/lib/clip-worker.ts) após comprovar corrupção silenciosa do kernel `WebGPU q8` no Chrome, além de trava honesta de confiança (`lowConfidence`) e alerta âmbar no `VisualSearchModal`.
- **Remoção de Fundo IA aprimorada (`bg-ai-worker.ts`, `ImageBgRemoverModal.tsx`):**
  - Atualizado para `@huggingface/transformers@4.4.0` com seletor de modelo explícito no painel **IA**: **`BEN2-ONNX` (MIT, `fp16` WebGPU, `~209 MB`)** como padrão em GPUs compatíveis (`6,2 s`, recorte limpo sem buracos em vidraria transparente) e **`RMBG-1.4` (`q8` WASM, `~45 MB`)** como alternativa leve em CPU.
  - Limpeza de ruído alfa em 2 passes eliminando halos e pontinhos isolados fora de objetos transparentes.
- **OCR Científico → Figura Editável + Proxy Seguro Gemini (`ocr-diagram.ts`, `OcrSketchModal.tsx`, `functions/api/ai/diagram.ts`):**
  - Corrige bug crítico (`rankCatalogCandidates()` retornava item único e falhava em `.slice()`), agora casando ícones reais do banco automaticamente (`10/10` no fluxo HPLC) com limpeza de artefatos do Tesseract (`cleanOcrLabel`), sinônimos em cascata (`buildOcrSearchQueries`), modos **`Ícones | Caixas | Textos`**, busca manual (`🔎`) por linha e padrão **`Seq.`** limpo.
  - Novo proxy server-side **`POST /api/ai/diagram`** (Cloudflare Pages Functions + suporte local em `apps/catalog-api/src/server.ts` via `.dev.vars` ignorado no `.gitignore`) para o botão **`IA Inteligente (Nuvem)`** usando `GEMINI_API_KEY` criptografado exclusivamente no servidor (Origin allowlist, bloqueio `cross-site`, rate limit por IP, validação estrita de MIME/tamanho e sanitização JSON).

### Qualidade e Testes
- Adicionados [visual-db-index.test.ts](apps/editor-web/src/lib/visual-db-index.test.ts) e [ocr-diagram.test.ts](apps/editor-web/src/lib/ocr-diagram.test.ts).
- **24/24 arquivos Vitest (89/89 testes)**, `build:web` e `tsc --noEmit` verdes.
- CI ([ci.yml](.github/workflows/ci.yml)) atualizado para Node 24 nativo (`node:sqlite` + actions v7).

## [0.2.5] - 2026-12-29

### Novidades
- **Elementos Científicos & Auto-renumeração de Painéis (`ScientificElementsModal`):** novo modal lazy-loaded com 3 abas (**Tabela**, **Colorbar** e **Legenda**), acessível pelo menu `+` / Gerar e mobile, mais renumeração automática dos painéis ao excluir ou reordenar (`A | a | 1A | Fig.`).
- **Temas de Periódicos em 1 Clique (`journal-themes.ts`):** presets **Nature**, **Cell**, **ACS** e **Elsevier** no painel lateral ajustando tamanho em mm, DPI, família tipográfica, tamanho mínimo de fonte, espessura de setas e paleta.
- **Compartilhamento por Link Serverless (`#fig=` / `share-link.ts`):** comprime a figura via `deflate-raw` (`CompressionStream` / `DecompressionStream`) com limites anti-bomba (`256 KB` hash / `8 MB` descomprimido) no `ExportModal`, abrindo automaticamente ao acessar o link.
- **Vídeo de Demonstração na Landing Page & README:** adicionada seção *"Veja o SciRender em ação (30s)"* com preview WebM silencioso, modal 1080p narrado com legendas VTT em `apps/editor-web/public/media/` e GIF leve em `docs/scirender-demo.gif`.
- **Animação Sincronizada da Figura Hero (`RTK / MAPK`):** montagem suave da via celular com cursor de dedo HTML sobreposto travado em 1:1 via `requestAnimationFrame` exclusivamente nas duas setas curvas principais (`Ras–GTP → Raf` e `ERK1/2 → Núcleo`).
- **Testes Automatizados & CI (`.github/workflows/ci.yml`):** adicionados `shortcuts.test.ts`, `editor-store.flows.test.ts`, `scripts/e2e-smoke.mjs` (`npm run test:e2e`) e workflow de CI no GitHub Actions com permissões mínimas e actions fixadas por SHA de 40 caracteres.

### Segurança (Hardening AppSec Completo)
- **Cliente / XSS / Sanitização:** `SafeColorSchema` em `scene-graph.ts`, remoção do fallback cru em `color-overrides.ts`, remoção de `document.write` na exportação PDF (agora via `blob:` e `window.opener` isolado), sanitização SVG em `restoreFullLocalBackup`, hook de URI em `sanitize-svg.ts`, CSP/HSTS/COOP/Permissions-Policy em `public/_headers`, `escapeXml` em `microplate.ts`, validação de URLs em `VisualSearchModal` e limites de upload (`5 MB`–`50 MB` / `20 MB` em workers).
- **Privacidade de Fontes:** removido `<link>` incondicional para Google Fonts em `index.html`; `fonts.ts` agora usa `fontsource` por padrão sem fallback silencioso para Google e sem enviar texto digitado em `&text=`.
- **API / Pipeline (`server.ts`, `limits.ts`, `css-inline.ts`, `normalize.ts`, `ingest-online.ts`):** CORS restrito a `localhost`, proteção anti-SSRF (`redirect: 'manual'` + checagem DNS/IPv6), `/proxy-svg` com `normalizeSvg()` + `CSP: default-src 'none'; sandbox`, contenção de path, `try/catch` em `decodeURIComponent`, remoção de vazamentos de `dbPath`/stack e detecção de ciclos em `<use>`.
- **Testes de Regressão de Segurança:** adicionados `packages/editor-core/src/security.test.ts` e `packages/asset-pipeline/src/security.test.ts`.

### Qualidade e TypeScript
- **Zero erros `tsc --noEmit` em todos os workspaces** (corrigidos `ErrorBoundary.tsx`, `TextToDraftModal.tsx`, `visual-search-engine.ts`, `editor-store.ts` e `HybridViewport.tsx`).
- **22/22 arquivos Vitest (84/84 testes)**, `build:web`, `typecheck` e `test:e2e` verdes.

## [0.2.4] - 2026-12-29

### Correções e Polimento Visual
- **Botão de seta unificado (`→ ⌄`):** removida a divisória vertical na toolbar desktop (`App.tsx`) para parecer uma única ferramenta com opções extras (estilo Figma/Canva/BioRender).
- **Menu de auto-conexão no celular (long-press):** corrigido o fechamento instantâneo causado por `contextmenu`/`click` sintético após segurar o botão de seta em `FloatingQuickToolbar.tsx` e `App.tsx`, com proteção de `650 ms` e `WebkitTouchCallout: 'none'`.
- **Diagnóstico do Motor (`HybridViewport.tsx`):** adicionado `z-30` ao popover para não ficar coberto pela faixa *"Prancheta vazia — comece por aqui"*.

## [0.2.3] - 2026-12-29

### Novidades e Melhorias
- **Barra Flutuante Compacta, Arrastável e Personalizável (`FloatingQuickToolbar`):** disponível no mobile (lateral direita vertical por padrão, sem sobrepor zoom/card/nav) e opcional no desktop (botão na toolbar superior direita). Arraste pela alça para encaixe automático (vertical nas laterais / horizontal no topo ou base), personalize/reordene itens, alterne rótulos e restaure o padrão com chaves independentes no `localStorage`.
- **Setas automáticas na IA (`Só SVGs`) & Menu de Auto-conexão (`→ | ⌄`):**
  - Interruptor **`Setas auto. ON / OFF`** direto no card **`1. ÍCONES SVG REAIS`** do `TextToDraftModal` com prévia ao vivo e contagem no botão de inserção.
  - Botão dividido **`→ | ⌄`** na toolbar desktop (e badge circular `ChevronDown` na barra flutuante mobile/desktop) — segurar, botão direito ou clicar na setinha abre o menu **Auto-conectar SVGs / itens** (`Horizontal`, `Vertical`, `2 linhas / Serpente`, `Circular` e `Ordem de inserção / seleção`), em 1 único passo de `Ctrl+Z`.
- **Trava de Tamanho (`sizeLocked`) & Atalhos Personalizáveis (`shortcuts.ts` / `ShortcutsModal`):**
  - Trava alteração de tamanho mantendo movimentação e edição livres (borda âmbar tracejada + `🔒`), acessível na barra contextual, botão direito, painel direito e atalho **`Ctrl+ç`** (e seleção múltipla).
  - Todos os 22 atalhos podem ser remapeados no modal de Atalhos (`?`) com captura ao vivo, detecção de conflitos normalizada, `Esc` cancelando só a gravação, suporte a tecla `+` e reset individual/global.
- **Inserção em setas & Desvincular aprimorados:** toggle **`Auto | Ctrl`** visível na barra de zoom, **`Ctrl + arrastar`** nó conectado desvincula/reconecta `A → B → C` → `A → C` (e botão **Desvincular** no início da barra contextual no mobile/desktop), além de suporte a setas soltas (`nodeId: null`).
- **Remoção de fundo híbrida e não destrutiva:** padding preservando proporção no `RMBG-1.4`, normalização adaptativa conservadora, detecção robusta de variância nas bordas (`flood fill` para fundos sólidos), sanity check (`<2%`/`>98%`), worker singleton serializado, botão **Original** (1 clique) somente quando editado e paridade mobile completa.
- **Redesenho mobile de Bottom Sheets & Modais:** scroll completo com `env(safe-area-inset-bottom)` em `+` e `Menu do estúdio`, alça arrastável (`45%`/`72%`/`93%`) em *Ícones* e *Templates*, abas sem truncamento, alternador explícito **`Português | English`**, legenda interativa de cores na Microplaca (com botão sem corte) e classes `.sf-modal-*` em `@layer components` com contraste correto em dark mode.

### Correções e Estabilidade
- Corrigido `ReferenceError: singleNode is not defined` em `ContextualSelectionBar`.
- Corrigido overlay *"Solte sua imagem ou projeto aqui"* ao arrastar ícones internos e removida abertura automática do removedor de fundo no upload.
- Eliminado rastro/fantasma no canvas mobile ao sair e voltar (`beforeDraw` com `setTransform(1,0,0,1,0,0)` + `clearRect`, sincronização de DPR em `bufferCanvas` e listeners de `visibilitychange`/`pageshow`/`resize`).
- Corrigido vazamento de transação de undo em `onPointerCancel`/pinch de 2 dedos, overwrite assíncrono em `hydrateWorkspace`, `bypassAndUnlinkNode` em setas travadas e isolamento de módulo em `bg-ai-worker.ts` (reduzindo erros TS de 32 → 10, com 0 erros nos arquivos editados).

### Qualidade e Testes
- **15/15 arquivos, 51/51 testes passando** (`vitest run`) e `build:web` limpo.

## [0.2.2] - 2026-12-28

### Novidades e Melhorias
- **Smart Connector Insertion ("Add a step in the middle"):** arraste um elemento **direto da biblioteca** ou **mova um elemento existente** sobre qualquer seta conectada (`Filtro → Placa`) para dividi-la automaticamente em duas conexões ancoradas (`Filtro → Célula → Placa`) com prévia visual tracejada teal e **Undo/Redo atômico em 1 passo**. Preserva cor, espessura, `strokeStyle`, `curveStyle` (`straight`, `bezier`, `orthogonal`) e marcadores, recusa empates ambíguos sem `Ctrl`, e oferece toggle persistido **`Inserir em setas: Auto | Ctrl`** no painel **Prancheta**.
- **Busca Visual IA aprimorada (`VisualSearchModal` / `visual-descriptor.ts` / `visual-search-engine.ts`):**
  - Fundo estimado pela mediana de 24 pontos nas bordas + normalização de contraste + suporte a alpha + **invariância a espelhamento horizontal**.
  - CLIP open source (`clip-worker.ts`) otimizado com quantização **`q8`** (~`150 MB`, ~4× mais leve).
  - Cache em memória da última imagem analisada, timeout por SVG (`2,2 s`), filtragem de silhuetas `phylopic` em não-organismos, correspondência por palavra inteira (`\b`) e resultados honestos em buscas puramente geométricas.
  - UX: 4 exemplos rápidos (`HPLC`, `Microscópio`, `Célula`, `Erlenmeyer`), filtros (`Todos`, `Exata/Alta`, `Semelhantes`, `Wikimedia`), inserção múltipla (`+` mantendo aberto), chips de 1 toque quando sem conceito detectado e resultados já na 1ª dobra no mobile.
- **Texto → Rascunho de Figura (`TextToDraftModal` / `text-to-draft.ts`):**
  - **IA semântica opcional `[EN]` (`semantic-draft-client.ts`):** `Xenova/all-MiniLM-L6-v2` (`q8`, ~23 MB, lazy-load em cache, aviso explícito pré-download e fallback automático).
  - **Cards de pré-visualização independentes:** inicia apenas com `1. Ícones SVG reais` (`Ambos` desativado por padrão); clicar nos cards ativa/desativa cada opção livremente.
  - **Fluxo linear sem loops acidentais:** ignora referências anafóricas em frases seguintes (`Centrífuga → HPLC`, sem voltar para `Amostra`), deduplica SVGs entre etapas, mantém **sempre visíveis** as setas e rótulos de verbos no card `2. Esquema` e abre `RTK / MAPK (EN)` em `2 linhas`.
- **Ranking de busca em 3 estágios (`database.ts` + `smart-search.ts`):** Estágio 1 busca exata primeiro (`agilent` → `Agilent HPLC`, `chromatogram` → `gauss curve`); Estágio 2 expande sinônimos PT↔EN separados por conceito; Estágio 3 aplica correção fuzzy Damerau-Levenshtein (`filtor`, `hlpc`, `centrfuga`).

### Qualidade e Testes
- Adicionado `smart-connector-insert.test.ts` (**15/15 arquivos, 49/49 testes**).

## [0.2.1] - 2026-12-28

### Novidades e Melhorias
- **Motor unificado de busca inteligente (`smart-search.ts`):** compartilhado entre a API SQLite FTS5, o catálogo estático e a IA — adiciona sinônimos bidirecionais PT↔EN (ex.: `filtro` ↔ `filter` ↔ `filtration` ↔ `funnel`), stemming leve e correção automática de erros/transposições (`damerauLevenshtein`, ex.: `filtor` → `filter`/`filtration`, `hlpc` → `hplc`).
- **Ranking científico para IA (`rankCatalogCandidates`):** prioriza ícones ilustrados sobre silhuetas do PhyloPic e pontua correspondência por palavra inteira (`\b`) em `TextToDraftModal` e `NextElementBar`.
- **Pré-visualização dupla ao vivo em `Texto → Rascunho`:** busca automaticamente até 3 alternativas de SVGs reais por elemento, exibe lado a lado *1. Ícones SVG reais* e *2. Esquema (caixas + fluxo)* clicáveis para escolher o modo de inserção, permite trocar cada SVG por caixa e ativar/desativar itens em lote clicando e arrastando.
- **Interface mais limpa:** barra superior sem barra de rolagem horizontal em `1280×800` (menu **`+` / `Gerar`** agrupa Gráficos, Fluxograma, Moléculas 2D ChEMBL e Microplaca; **`Busca visual por foto`** movida para o menu **`IA`**) e rail lateral esquerdo enxuto (apenas as 4 abas + `Foto IA`).
- **Recomendações contextuais ampliadas (`next-element.ts`):** novas regras para filtração/seringa, vidraria, anatomia/neuro e microbiologia, além de fallback laboratorial geral e reexibição ao inserir novo item.

### Correções
- **Crash ao selecionar ícone (`InspectorPanel.tsx`):** corrigido import ausente de `COLORBLIND_PALETTES`, que derrubava o editor no `ErrorBoundary` e impedia o `NextElementBar` de aparecer.
- **Sobreposição de dropdowns:** elevado `<header>` para `z-40` em `App.tsx` para os menus `+`, `IA` e `Pincéis` sempre aparecerem acima da barra contextual do canvas.

### Qualidade e Testes
- Adicionado `smart-search.test.ts` (**14/14 arquivos, 43/43 testes**).

## [0.2.0] - 2026-12-28

Grande atualização focada em experiência mobile, catálogo compactado em shards, recursos de IA 100% locais e gratuitos, tipografia avançada e produtividade editorial.

### Novidades
- **Experiência Mobile (`MobileStudioShell`):** interface reconstruída para smartphones e tablets com barra inferior (`Ícones`, `Templates`, `+`, `Editar`, `Mais`), gestos de pinça/pan, dicas de toque dispensáveis, hub rápido (`Enviar foto ou SVG`), filtros recolhíveis em `Filtros` e suporte a orientação paisagem sem perder recursos do desktop.
- **Recursos de IA 100% locais e gratuitos (Camada 1 — 0 MB extra):**
  - **Sugestão contextual (`NextElementBar`):** recomenda o próximo ícone provável em 1 clique com base nos elementos e textos da figura.
  - **Polir layout (`LayoutPolishModal`):** detecta sobreposições, desalinhamentos, setas cruzando caixas e inconsistências visuais com correção automática desfazível (`Ctrl+Z`).
  - **Texto → Rascunho (`TextToDraftModal`):** converte parágrafos de *Methods/Abstract* (PT/EN) em figuras editáveis com ícones reais do catálogo, pré-visualização esquemática, layouts (`Horizontal`, `2 linhas`, `Vertical`), posicionamento (`Abaixo`, `Ao lado`, `Substituir`) e setas magnéticas curvas.
  - **Digitalizador de gráficos (`PlotDigitizerModal`):** extrai pontos/barras de imagens (PNG/JPG) para CSV e envia direto ao `ChartBuilderModal`.
- **Recursos opcionais sob demanda (Camada 2 — lazy-load + aviso prévio):**
  - **OCR científico local (`OcrSketchModal`):** Tesseract.js sob demanda com aviso de tamanho e fallback claro.
  - **Remoção de fundo por IA (`bg-ai-worker` / `bg-ai-client`):** modo opcional via Transformers.js (RMBG-1.4 quantizado) mantendo o removedor instantâneo por cor como padrão.
- **Busca Visual (`VisualSearchModal`):** busca local por similaridade visual/semântica com fallback e integração com repositórios abertos.
- **Sistema Avançado de Tipografia (`FontPickerModal`):**
  - Catálogo lazy com 208 fontes Google Fonts (`google-fonts-catalog.json`, `38.3 KB`), alternância/fallback automático com **Fontsource (jsDelivr CDN)** e suporte opcional a fontes locais do sistema (`window.queryLocalFonts()` em Chromium).
  - Busca instantânea, favoritos e recentes persistidos, preview sob demanda (`IntersectionObserver`) com símbolos científicos (`H₂O → Ca²⁺ · µm · α β ±`), pesos reais (`100`–`900`), pares tipográficos em 1 clique e botão *Aplicar a todos*.
- **Novas ferramentas científicas no editor:** `ChartBuilderModal`, `ChemDrawQuickModal`, `FlowWizardModal`, `MicroplateModal`, `CaptionPreflightModal`, `CommandPaletteModal`, `CanvasContextMenu`, `ContextualSelectionBar`, `ShortcutsModal`, `ToastHost`, `ErrorBoundary` e harmonizador de cores (`figure-harmonizer.ts`).
- **Expansão de biblioteca e templates:** 20.218+ itens distribuídos em 14 fontes, templates científicos expandidos (`scientific-templates-extended.ts`) e aba de templates redesenhada com sub-abas fixas (`Modelos` / `Painéis`), filtros horizontais e grade compacta.
- **Detecção automática de idioma:** `detectLocaleFromEnvironment` prioriza `?lang=` → `localStorage` → `navigator.languages` → fuso horário lusófono → `en`.

### Otimizações
- **Compactação e sharding do catálogo estático (`compact-catalog.ts`):** dicionários com interning de strings e divisão do antigo `catalog-static.json` em `catalog-manifest.json` + 3 shards (`catalog-core.json`, `catalog-chembl.json`, `catalog-phylopic.json`), reduzindo o tamanho bruto total e acelerando o primeiro carregamento.
- **Bundle inicial da Landing Page mais leve:** geração estática de miniaturas SVG em `apps/editor-web/public/templates/*.svg` (`generate-template-thumbs.ts`), desacoplando `SCIENTIFIC_TEMPLATES` do bundle principal (`index-*.js`).

### Correções
- **`insertDraftFromText`:** corrigida gravação de metadados em `draft.assetsManifest` (em vez de `draft.assets`), preservação de `sourceViewBox`/`preserveAspectRatio`, limpeza da seleção pós-inserção e posicionamento livre com `scirender:fit`.
- **Relevância na busca de ícones do rascunho:** `resolveBestIcon` agora prioriza ícones científicos ilustrados sobre silhuetas do PhyloPic e pontua correspondência por palavra inteira (evitando falsos positivos por substring como `vial`/`celleporina`).
- **Sobreposição mobile:** ajustado posicionamento da dica de gestos em `HybridViewport.tsx` para não cobrir o card *“Prancheta vazia”* nem o toast de confirmação.
- **Tipografia no schema:** `TextNodeSchema.fontWeight` expandido para `'normal' | 'bold' | '100'..'900'`.

### Qualidade e Testes
- Adicionados testes unitários para catálogo compacto (`compact-catalog.test.ts`), IA Camada 1 (`ai-layer1.test.ts`), gráficos, fluxogramas, microplacas, preflight, harmonizador e templates (**13/13 arquivos, 40/40 testes**).

## [0.1.0] - 2026-12-27
- Versão inicial pública do SciRender com editor híbrido SVG/Canvas, biblioteca científica bilíngue, conectores magnéticos, sistema de créditos/licenças, exportação SVG/PNG/PDF e SEO inicial.
