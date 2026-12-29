# Changelog

Todas as mudanças relevantes do **SciRender** são documentadas neste arquivo, seguindo [Semantic Versioning](https://semver.org/lang/pt-BR/).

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
