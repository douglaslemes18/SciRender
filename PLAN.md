# Especificação Mestre — Plataforma Web de Ilustração Científica

> **Decisão atual de arquitetura (2026-12-27):** O **SciRender** opera em modo **100% local (*local-first*)**, sem login obrigatório, contas em nuvem ou sincronização remota. Catálogo SQLite, projetos, uploads e preferências ficam salvos localmente (`F:\biorender-2.0\data\catalog.db`, `IndexedDB` e `localStorage`), com backup completo em arquivo JSON local.

---

## 1. Objetivo e Conceito do Produto

Construir uma **plataforma web online** de ilustração científica (tendo o **BioRender** como principal referência funcional) voltada para pesquisadores, estudantes e profissionais de saúde/ciências criarem figuras com qualidade editorial diretamente no navegador, sem instalar softwares locais.

### Pilares Obrigatórios
1. **Produtividade científica nativa:** unidades físicas reais (mm/cm/in), painéis multiparte (A, B, C) com duplicação sincronizada de etapas, setas conectadas a elementos, pincéis paramétricos (membranas, DNA/RNA, vasos) e tipografia científica.
2. **Acervo federado e rastreável:** biblioteca online servida por CDN própria a partir de acervos abertos auditados (ex.: Bioicons, Servier Medical Art, NIH BioArt, SciDraw), normalizados visualmente e com geração automática de créditos/licenças para legendas de artigos.
3. **Acesso sem fricção ("Aberto para testar, conta para guardar"):**
   - **Modo Visitante (Fase 1):** acesso imediato ao editor sem login obrigatório, salvamento automático local (`IndexedDB`), download/abertura do arquivo nativo `.scifig` e exportação client-side.
   - **Modo Autenticado (Fase 2):** projetos persistentes na nuvem, sincronização entre dispositivos, uploads privados isolados e compartilhamento por link.

---

## 2. Regras Arquiteturais Inegociáveis (Guardrails)

O agente **DEVE** respeitar todas as regras abaixo durante o desenvolvimento:

1. **Fonte única da verdade (*Scene Graph*):** o Canvas ou o DOM **nunca** são a fonte da verdade. Todo o documento deve existir em um grafo de cena JSON imutável (`.scifig`), versionado (`schemaVersion`), desacoplado da camada de renderização.
2. **Motor gráfico híbrido:** utilizar **HTML5 Canvas 2D** (ex.: Konva.js ou Fabric.js) para renderização escalável com cache em bitmap durante pan/zoom/arrasto, combinado com **overlay HTML/SVG** para alças de seleção, guias de alinhamento (*smart snapping*), edição de texto rico e pontos de controle Bézier. Não usar SVG DOM puro como motor principal do canvas.
3. **Separação entre site público e editor:** manter páginas públicas/SEO separadas do bundle do editor (`/editor`) usando *code splitting* para carregamento rápido.
4. **Proibição de *hotlinking* em produção:** o editor **não deve** depender de requisições diretas em tempo real a sites de terceiros sem controle de CORS. Todo ícone do catálogo público deve passar pelo pipeline de ingestão e ser servido por armazenamento/CDN próprios com cabeçalhos CORS válidos.
5. **Normalização obrigatória de SVGs:** todo SVG (do catálogo ou enviado pelo usuário) deve passar por sanitização estrita e normalização antes de entrar no canvas:
   - Remover scripts, manipuladores de evento (`onload`, `onclick`, etc.), `<foreignObject>` arbitrário e referências externas inseguras.
   - Prefixar todos os IDs internos (`id`, `url(#...)`, `href`, `clip-path`, gradientes) com identificador único para impedir colisão de cores/máscaras entre SVGs diferentes.
   - Converter regras de blocos `<style>` em atributos inline.
   - Padronizar `viewBox` e extrair paleta de cores para recoloração.
6. **Undo/Redo atômico:** implementar histórico via *Command Pattern* ou *patches* (diffs) sobre o *Scene Graph*. Operações contínuas (como arrastar um objeto) devem gerar apenas **um** registro no histórico ao soltar o mouse.
7. **Licenças como campo obrigatório:** nenhum ícone pode entrar no catálogo público sem `source`, `author`, `license` (ex.: `CC-BY-4.0`, `CC0-1.0`, `MIT`) e `sourceUrl`.
8. **Privacidade por padrão:** projetos de usuários (Fase 2+) são privados por padrão, nunca indexáveis (`noindex`) e acessados por URLs assinadas temporárias. Uploads de usuários devem ser sanitizados no backend e servidos em subdomínio isolado para mitigar XSS armazenado.

---

## 3. Stack Tecnológica de Referência

Adote a stack abaixo salvo instrução explícita em contrário:

- **Linguagem:** TypeScript estrito em todo o projeto.
- **Frontend:** React + Next.js (ou Astro para camada pública + Vite/React para `/editor`).
- **UI e Acessibilidade:** Tailwind CSS + Radix UI (ou shadcn/ui).
- **Estado e Histórico:** Zustand + Immer + *Command Pattern*.
- **Motor Gráfico:** HTML5 Canvas 2D (Konva.js ou Fabric.js — validar na Fase 0) + overlay HTML/SVG.
- **Busca no Catálogo:** MiniSearch (client-side via `catalog.json` compactado até ~20 mil itens; migrável para PostgreSQL FTS / Typesense em escala).
- **Persistência Local / Offline:** IndexedDB (via `idb` ou `Dexie.js`) para cache de SVGs e auto-save/buffer offline.
- **Processamento SVG e Exportação Client-Side:**
  - `DOMPurify` (perfil SVG) + `SVGO` (otimização).
  - Serializador próprio do *Scene Graph* para SVG limpo.
  - `opentype.js` para embutir fontes livres e oferecer conversão opcional de texto em curvas (*outline paths*).
  - `OffscreenCanvas` para PNG em DPI real (150, 300 e 600 DPI).
  - `pdf-lib` + `svg2pdf.js` para PDF vetorial (sRGB).
- **Backend e Infraestrutura (Fase 2+):** API TypeScript + PostgreSQL (Supabase ou Cloud Run + Cloud SQL) + Object Storage com CDN (Cloudflare R2 ou Google Cloud Storage + CDN).
- **Worker Assíncrono (Fase 3):** container sob demanda (Inkscape CLI / Ghostscript / Librsvg) para TIFF 600 DPI, EPS e perfil CMYK.

---

## 4. Organização Modular do Repositório

Estruture o projeto em módulos com responsabilidades isoladas (monorepo ou pacotes internos claros):

```text
/
├── apps/
│   ├── web-public/        # Landing page, galeria pública de templates, docs, créditos/licenças
│   ├── editor-web/        # Rota /editor: UI, canvas híbrido, inspetor, busca e IndexedDB
│   └── api-backend/       # (Fase 2+) Auth, CRUD projetos, controle de revisão, sanitização uploads
├── packages/
│   ├── editor-core/       # Núcleo puro (sem React/DOM): Scene Graph, geometria, snapping,
│   │                      # Command Manager, serializador SVG e gerador de licenças
│   └── asset-pipeline/    # Scripts offline/CI de coleta, auditoria de licença, sanitização,
│                          # normalização SVG, extração de cores e geração do catalog.json
└── docs/
    └── schemas/           # Contratos JSON versionados (scene-graph.v1.json, catalog.v1.json)
```

> **Regra de dependência:** `packages/editor-core` não pode importar nada de React, DOM ou Canvas específico, garantindo testabilidade unitária e independência do motor gráfico.

---

## 5. Contratos de Dados Essenciais

### 5.1 Documento Nativo (`.scifig` / `Scene Graph v1`)
Deve conter:
- `schemaVersion`: string semântica (ex.: `"1.0.0"`).
- `document`: título, unidade física (`"mm" | "cm" | "in" | "px"`), dimensões reais (`width`, `height`), `dpi` de referência, cor de fundo e grade.
- `panels`: lista ordenada de painéis (`id`, `label` automático A/B/C, `x`, `y`, `width`, `height`, `locked`).
- `nodes`: mapa/dicionário plano de elementos (`id`, `type`: `"icon" | "shape" | "text" | "connector" | "pathBrush" | "group" | "scaleBar"`, `parentId`, transformações `x, y, width, height, rotation, scaleX, scaleY, flipX, flipY`, `visible`, `locked`, `opacity`, e propriedades específicas do tipo).
  - Nós do tipo `"icon"` referenciam `assetId` + `colorOverrides` (mapa de cor original para cor substituída).
  - Nós do tipo `"connector"` referenciam `sourceAnchor` (`nodeId`, lado/posição relativa) e `targetAnchor`, estilo de curva (`straight | orthogonal | bezier`), traço (`solid | dashed`) e pontas científicas (`arrow | inhibitT | double | none`).
- `nodeOrder`: array de IDs definindo ordem de empilhamento (*z-index*).
- `assetsManifest`: registro imutável dos ativos usados no documento com `assetId`, `hash`, `source`, `author`, `license` e `sourceUrl`.

### 5.2 Índice do Catálogo (`catalog.json`)
Cada item deve conter:
- `id` (estável), `hash`, `titleEn`, `titlePt`, `tagsEn[]`, `tagsPt[]`, `categoryPath[]` (ex.: `["Biologia Celular", "Organelas"]`), `thumbnailUrl`, `svgUrl`, `extractedColors[]`, `source`, `author`, `license`, `sourceUrl`.

### 5.3 Banco Relacional (Fase 2+)
Tabelas principais:
- `users`: perfil básico, preferências, cota de armazenamento.
- `projects`: `id`, `owner_id`, `title`, `revision` (inteiro incremental para controle otimista de concorrência), `storage_key` (caminho do `.scifig` comprimido no Object Storage), `thumbnail_url`, `status` (`active | trashed`), timestamps.
- `project_versions`: snapshots nomeados/periódicos apontando para chaves imutáveis no Object Storage.
- `user_assets`: uploads privados do usuário, status de sanitização, tamanho em bytes, chave no storage isolado.
- `share_links`: token, `project_id`, permissão (`view | duplicate_template`), expiração opcional.

---

## 6. Especificação de Interface (UI) e Experiência do Usuário (UX)

### Layout de 4 Zonas Fixas (`/editor`)
1. **Barra Superior:** título editável, indicador de status de salvamento (Local / Nuvem / Offline), ferramentas principais (Selecionar, Painel, Texto, Seta/Conector, Formas, Pincel Científico), Undo/Redo, controle de zoom, visualização "Tamanho Real (100%)" e botão **Exportar**.
2. **Painel Esquerdo (Abas):**
   - *Biblioteca de Ícones:* busca instantânea PT/EN, filtros por categoria/fonte/licença, grade virtualizada com *lazy loading*, prévia de arrasto em escala proporcional e selo discreto de licença.
   - *Templates & Painéis:* presets de periódicos (coluna simples 85 mm, coluna dupla 180 mm, A4, slide 16:9) e layouts multiparte.
   - *Camadas:* árvore hierárquica com renomeação, reordenação, visibilidade e bloqueio.
3. **Canvas Central Infinito:** pan (barra de espaço + arrasto), zoom suave no ponteiro, réguas opcionais em mm/cm e prancheta centralizada.
4. **Inspetor Direito Contextual:** exibe **apenas** controles relevantes à seleção atual (ex.: paleta de cores extraídas para ícones; pontas/curvatura para conectores; dimensões físicas da prancheta quando nada está selecionado).

### Recursos Científicos e Ergonomia Obrigatórios
- **Painéis A, B, C com "Duplicar Etapa":** clona o painel selecionado preservando fundo, membranas, eixos e títulos na mesma coordenada relativa para criação rápida de estágios sequenciais.
- **Tipografia científica:** suporte a subscrito/sobrescrito, seletor rápido de símbolos gregos/matemáticos e tamanho em `pt`.
- **Alertas editoriais não intrusivos:** aviso discreto se um texto cair abaixo de `6 pt` e simulador/paletas seguras para daltonismo (Okabe-Ito, Viridis, escala de cinza).
- **Atalhos padrão:** `Ctrl/Cmd+Z/Y`, `Ctrl/Cmd+D` (duplicar), `Ctrl/Cmd+G` (agrupar), `Shift` (proporção/45°), `Alt+Arrastar` (clonar).

---

## 7. Roadmap de Execução e Critérios de Aceite

Execute estritamente uma fase por vez. **Pare ao final de cada fase e apresente a verificação dos critérios de aceite.**

### Fase 0 — Prova Técnica Arquitetural (Spike)
**Escopo:**
- Inicializar estrutura modular do repositório e schemas v1 (`Scene Graph` e `catalog.json`).
- Implementar protótipo isolado do motor gráfico híbrido e realizar benchmark com 500 ícones SVG reais variados.
- Criar protótipo do `asset-pipeline`: sanitização, prefixação determinística de IDs, conversão de `<style>` inline, extração de cores e geração de miniaturas.
- Validar exportação ponta a ponta de uma cena teste para SVG limpo e PNG 300 DPI com texto fiel.

**Critérios de Aceite da Fase 0:**
- [ ] Pan e zoom fluem de forma responsiva com centenas de SVGs complexos em tela.
- [ ] Dois ou mais SVGs de fontes distintas com IDs conflitantes (`id="grad1"`, `.st0`) convivem e são recoloridos sem corrupção visual.
- [ ] Exportação SVG e PNG 300 DPI reproduz posições, cores e fontes do canvas sem deslocamentos perceptíveis.
- [ ] Testes unitários básicos rodando para `packages/editor-core` e `packages/asset-pipeline`.

### Fase 1 — MVP Online Aberto (Sem Login Obrigatório)
**Escopo:**
- Landing page simples + rota `/editor` com *code splitting*.
- Catálogo inicial curado (acervos abertos auditados) servido via storage/CDN com `catalog.json`, busca bilíngue PT/EN (`MiniSearch`), *lazy loading* e cache `IndexedDB`.
- Editor funcional: prancheta em mm/cm/px, presets de periódicos, **painéis A/B/C com "Duplicar Etapa"**, formas básicas, texto científico (sub/sobrescrito, símbolos gregos), setas retas/curvas, camadas, alinhamento/snapping, agrupar e Undo/Redo.
- Upload avulso de SVG/PNG do usuário (sanitizado e mantido na sessão local).
- Auto-save local (`IndexedDB`) + exportar/importar arquivo `.scifig`.
- Exportação client-side: SVG (com opção de converter texto em curvas), PNG (150/300/600 DPI com transparência opcional), PDF vetorial (sRGB) e **painel/cópia automática de créditos e licenças**.

**Critérios de Aceite da Fase 1:**
- [ ] Usuário sem conta consegue montar uma figura de 3 painéis (A, B, C) do zero e exportar em SVG, PNG 300 DPI e PDF em menos de poucos minutos.
- [ ] Fechar e reabrir a aba restaura o trabalho automaticamente via `IndexedDB`.
- [ ] Relatório de créditos lista exatamente as fontes e licenças dos ícones presentes na figura (e remove créditos de ícones deletados).
- [ ] Uploads contendo `<script>` ou `onload` em SVG são neutralizados antes de renderizar.

### Fase 2 — Produtividade Científica Local (*Local-First*, Sem Nuvem)
**Escopo (atualizado — projeto 100% local):**
- **Setas magnéticas ancoradas** em nós (acompanham movimentação/alinhamento dinamicamente, alças de arraste nos extremos, desancoragem segura ao excluir e pontas científicas).
- **Pincéis paramétricos (*Path Brushes*)** com parametrização por comprimento de arco para bicamadas lipídicas, DNA dupla hélice, RNA, vasos sanguíneos e cadeias/polímeros (curvas abertas e fechadas, exportação SVG fiel).
- **Recoloração avançada e acessibilidade:** paletas seguras para daltonismo (Okabe-Ito, Viridis, Tol Bright, Escala de cinza), simulador visual CVD em tempo real (Deuteranopia, Protanopia, Tritanopia, P&B) e alerta de fonte `< 6 pt`.
- **Backup local completo:** exportar e restaurar todos os projetos + uploads do `IndexedDB` em um único arquivo `.json`.
*(Recursos de nuvem, contas, LGPD de servidor e compartilhamento por link foram descartados por decisão do usuário para manter tudo 100% local.)*

**Critérios de Aceite da Fase 2 Local:**
- [x] Mover uma organela/forma atualiza automaticamente todas as setas magnéticas ancoradas a ela.
- [x] Excluir um elemento desancora as setas conectadas preservando suas coordenadas.
- [x] Pincéis paramétricos desenham curvas abertas e fechadas sem distorção nas unidades repetidas e exportam para SVG.
- [x] Paletas seguras para daltonismo e simulador CVD funcionam instantaneamente no editor.
- [x] Backup local exporta e restaura projetos e uploads do `IndexedDB`.

### Fase 3 — Templates, Exportação Editorial Local e Revisão (*Local-First*)
**Escopo (atualizado — projeto 100% local):**
- **Galeria local de templates científicos** (8 templates prontos em Biologia, Analítica/HPLC/GC-MS, Ensaios ELISA/RT-qPCR e Editorial/Graphical Abstract 16:9) + salvar e reutilizar templates próprios no `IndexedDB` (`user-templates`, incluído no backup local `.json`).
- **Exportação editorial avançada local:** **TIFF 6.0** (300 e 600 DPI RGB sem perdas com metadados DPI reais) e **EPS PostScript Level 3** (CMYK ou RGB, 300 DPI) gerados 100% no navegador.
- **Notas de revisão ancoradas em `(x, y)`** (pinos numerados arrastáveis, status resolvido/aberto, painel resumo no inspetor, salvas no `.scifig` e ocultas na exportação por padrão).
- **Polimento direto no canvas:** redimensionamento pelos 4 cantos (com `Shift` para manter proporção e atualização das setas ancoradas), edição inline de texto com duplo clique e deslocamento automático em cascata ao inserir elementos.

**Critérios de Aceite da Fase 3 Local:**
- [x] Os 8 templates científicos geram `SceneGraph` v1 válidos e exportam em SVG/PNG/TIFF/EPS.
- [x] Usuário consegue salvar e reabrir templates próprios no `IndexedDB` e incluí-los no backup completo.
- [x] TIFF 600 DPI e EPS CMYK/RGB são gerados localmente sem depender de worker em nuvem.
- [x] Pinos de revisão acompanham o `.scifig` e ficam ocultos por padrão na exportação final.
- [x] Alças de canto redimensionam elementos atualizando setas ancoradas, e duplo clique edita texto inline.

---

## 8. Como Iniciar Agora (Primeiro Comando para o Agente)

1. Leia integralmente este arquivo `PLAN.md`.
2. Resuma os riscos técnicos que você identificou para a **Fase 0**.
3. Proponha o plano de implementação detalhado **apenas da Fase 0** (escolha concreta entre Konva.js vs. Fabric.js justificada, estrutura de pastas, dependências exatas e plano de testes).
4. **Não crie arquivos nem escreva código** até que eu aprove o plano da Fase 0.