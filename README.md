<p align="center">
  <img src="docs/scirender-logo.svg" alt="SciRender Logo" width="96" height="96" />
</p>

<h1 align="center">SciRender — Estúdio de Ilustração Científica (Local-First)</h1>

<p align="center">
  Plataforma web <strong>100% local e gratuita</strong> de ilustração científica (sem login obrigatório e sem servidor pago), voltada para pesquisadores, estudantes e profissionais de ciências criarem figuras com qualidade editorial direto no navegador.
</p>

## Principais Recursos

- **+20.086 itens científicos em 12 fontes abertas auditadas**: PhyloPic v2, ChEMBL (moléculas 2D e fármacos aprovados), Reactome, Bioicons, Servier Medical Art (SMART), Health Icons, SciDraw (Zenodo), Colony-Care, Analytical & Lab (HPLC/GC/PCR/Vidrarias), SBOL Visual, GHS & ADR e SciSVG.
- **12 Templates Científicos Prontos + Templates Próprios**: Via de Sinalização Celular, Fluxo HPLC-UV, Fluxo GC-MS, ELISA Sanduíche, RT-qPCR, Microambiente Vascular, Terapia Inalatória (Asma/DPOC), Validação Analítica (ICH Q2), Western Blot (ECL), Ciclo Celular & Apoptose, Controle vs. Tratamento e Graphical Abstract 16:9.
- **Motor Gráfico Híbrido (Konva Canvas 2D + Overlay HTML/SVG)**: réguas físicas em `mm`/`cm`/`in`/`px`, painéis A/B/C com *Duplicar Etapa*, redimensionamento pelos 4 cantos, edição inline de texto científico (`H_{2}O`, `Ca^{2+}`, símbolos gregos), setas magnéticas ancoradas e **5 pincéis paramétricos** (bicamada lipídica, DNA, RNA, vaso sanguíneo e cadeia).
- **Acessibilidade e Revisão**: paletas seguras para daltonismo (**Okabe-Ito**, **Viridis**, **Tol Bright**, **Escala de cinza**), simulador CVD em tempo real, alerta de fonte `< 6 pt`, notas de revisão ancoradas em `(x, y)` e **Modo Noturno** + **`PT | EN`**.
- **Exportação Editorial Completa (100% no navegador)**: **SVG vetorial**, **PNG (150/300/600 DPI)**, **TIFF 6.0 (300/600 DPI)**, **EPS PostScript Level 3 (CMYK/RGB)**, **PDF vetorial (sRGB)**, **Copiar PNG/SVG**, arquivo nativo **`.scifig`** e **15 formatos de citação** (Legenda PT/EN, ABNT, APA 7, Vancouver, Nature, ACS, IEEE, Chicago, Harvard, MLA 9, BibTeX, RIS, Markdown).
- **Privacidade e Backup Local**: autosave automático em `IndexedDB`, removedor de fundo para PNG/JPG/WebP, biblioteca *Meus Uploads*, *Meus Projetos* e backup completo em `.json`.

---

## Como Rodar Localmente (Windows — 1 Clique)

1. Instale o [Node.js 22+](https://nodejs.org/) e execute `npm install` uma vez na pasta do projeto.
2. Dê duplo clique em **`iniciar-scirender.bat`** — ele compila (se necessário), inicia o servidor local único na porta `4321` e abre `http://127.0.0.1:4321/editor`.

### Comandos manuais

```bash
npm install
npm run test                    # 23 testes unitários (editor-core + asset-pipeline)
npm run typecheck               # Verificação TypeScript estrita
npm run build                   # Build completo de todos os pacotes
npm run api                     # Servidor único (API SQLite + UI em http://127.0.0.1:4321/editor)
npm run dev                     # Modo desenvolvimento Vite (http://localhost:5173)
npm run export:static-catalog   # Atualiza apps/editor-web/public/data/catalog-static.json
```

---

## Deploy 100% Gratuito (GitHub + Cloudflare Pages)

O projeto inclui fallback estático automático (`apps/editor-web/public/data/catalog-static.json`) e uma Cloudflare Pages Function (`functions/api/catalog/proxy-svg.ts`) com allowlist estrita para carregar todas as 12 fontes sem erro de CORS.

1. Suba este repositório para o **GitHub**.
2. No painel do **Cloudflare Pages**, conecte o repositório com as configurações:
   - **Framework preset:** `None`
   - **Root directory:** `/`
   - **Build command:** `npm run build:web`
   - **Build output directory:** `apps/editor-web/dist`
   - **Variável de ambiente:** `NODE_VERSION = 22`
3. Clique em **Save and Deploy** — o SciRender ficará no ar gratuitamente em `*.pages.dev` (ou em um subdomínio seu, como `scirender.seudominio.com`), sem afetar outros sites da sua conta.

## Estrutura do Monorepo

- `packages/editor-core` — Núcleo puro (zero React/DOM/Konva): Scene Graph v1, Command Manager (Undo/Redo atômico), conectores magnéticos, pincéis paramétricos, templates científicos, paletas CVD, serializador SVG e gerador de citações.
- `packages/asset-pipeline` — Pipeline de ingestão, sanitização SVG, normalização, SQLite FTS5 e exportador estático.
- `apps/catalog-api` — Servidor local único (API SQLite FTS5 + UI estática).
- `apps/editor-web` — Interface React + Vite + Tailwind + Konva + IndexedDB + exportadores PNG/TIFF/EPS/SVG/PDF.
- `functions/` — Cloudflare Pages Function de proxy CORS (allowlist das 12 fontes científicas).

## Licença

[MIT](LICENSE)
