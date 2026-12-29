/**
 * Pure, DOM-free Journal Publication Preflight & Auto-Caption generator.
 * Inspects a SciRender SceneGraph against real print/journal rules
 * (Nature/Cell/Elsevier/ACS: ≥6 pt font, ≥300 DPI, artboard clipping,
 * physical column width, ShareAlike licensing) and drafts a ready-to-paste
 * bilingual manuscript figure caption in Plain Text, Markdown, or LaTeX.
 */

import type { SceneGraph, ScaleBarNode, TextNode } from '../schema/scene-graph.js';
import { toCssPx } from '../units/units.js';
import { buildCreditsReport, formatCreditsByStyle } from './credits.js';

export type PreflightSeverity = 'pass' | 'warn' | 'fail';

export interface PreflightCheck {
  id: string;
  severity: PreflightSeverity;
  titlePt: string;
  titleEn: string;
  detailPt: string;
  detailEn: string;
  fixAction?: 'bump-small-fonts' | 'bump-dpi';
  affectedNodeIds?: string[];
}

export interface PreflightReport {
  score: number; // 0..100 readiness score
  checks: PreflightCheck[];
  smallTextNodeIds: string[];
  outOfBoundsNodeIds: string[];
  captionPt: string;
  captionEn: string;
  captionLatexEn: string;
  captionLatexPt: string;
}

function escapeLatex(text: string): string {
  return text
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1');
}

function cleanSciText(raw: string): string {
  return raw.replace(/_\{([^}]+)\}/g, '$1').replace(/\^\{([^}]+)\}/g, '$1').trim();
}

export function runPublicationPreflight(doc: SceneGraph): PreflightReport {
  const boardW = toCssPx(doc.document.width, doc.document.unit);
  const boardH = toCssPx(doc.document.height, doc.document.unit);
  const widthMm =
    doc.document.unit === 'mm'
      ? doc.document.width
      : doc.document.unit === 'cm'
      ? doc.document.width * 10
      : doc.document.unit === 'in'
      ? doc.document.width * 25.4
      : (doc.document.width / 96) * 25.4;

  const checks: PreflightCheck[] = [];
  const smallTextNodeIds: string[] = [];
  const outOfBoundsNodeIds: string[] = [];
  const scaleBars: ScaleBarNode[] = [];

  for (const id of doc.nodeOrder) {
    const n = doc.nodes[id];
    if (!n || !n.visible) continue;
    if (n.type === 'text') {
      const t = n as TextNode;
      if (t.fontSizePt < 6) smallTextNodeIds.push(t.id);
    } else if (n.type === 'scaleBar') {
      scaleBars.push(n as ScaleBarNode);
    }
    if (n.type !== 'connector') {
      const tol = 2;
      if (n.x < -tol || n.y < -tol || n.x + n.width > boardW + tol || n.y + n.height > boardH + tol) {
        outOfBoundsNodeIds.push(n.id);
      }
    }
  }

  // 1. Minimum Font Size (Nature/Cell/Elsevier recommend ≥6–7 pt at final print size)
  if (smallTextNodeIds.length > 0) {
    checks.push({
      id: 'font-size',
      severity: 'warn',
      titlePt: `Fontes abaixo de 6 pt (${smallTextNodeIds.length})`,
      titleEn: `Fonts below 6 pt (${smallTextNodeIds.length})`,
      detailPt: 'Periódicos como Nature/Cell exigem ≥ 6 pt no tamanho final de impressão para garantir legibilidade.',
      detailEn: 'Journals like Nature/Cell require ≥ 6 pt at final print size for legibility.',
      fixAction: 'bump-small-fonts',
      affectedNodeIds: smallTextNodeIds
    });
  } else {
    checks.push({
      id: 'font-size',
      severity: 'pass',
      titlePt: 'Legibilidade tipográfica (≥ 6 pt)',
      titleEn: 'Typography legibility (≥ 6 pt)',
      detailPt: 'Todos os textos visíveis atendem ao mínimo editorial de 6 pt.',
      detailEn: 'All visible text nodes meet the 6 pt print minimum.'
    });
  }

  // 2. Resolution (DPI)
  if (doc.document.dpi < 300) {
    checks.push({
      id: 'dpi',
      severity: 'fail',
      titlePt: `Resolução baixa (${doc.document.dpi} DPI)`,
      titleEn: `Low resolution (${doc.document.dpi} DPI)`,
      detailPt: 'A maioria dos periódicos exige ≥ 300 DPI para figuras coloridas e ≥ 600 DPI para traços.',
      detailEn: 'Most journals require ≥ 300 DPI for color art and ≥ 600 DPI for line art.',
      fixAction: 'bump-dpi'
    });
  } else {
    checks.push({
      id: 'dpi',
      severity: 'pass',
      titlePt: `Resolução editorial (${doc.document.dpi} DPI)`,
      titleEn: `Print resolution (${doc.document.dpi} DPI)`,
      detailPt: 'Pronto para exportação raster em alta definição e vetorial puro (SVG/PDF/EPS).',
      detailEn: 'Ready for high-res raster and pure vector exports (SVG/PDF/EPS).'
    });
  }

  // 3. Out-of-bounds / clipped elements
  if (outOfBoundsNodeIds.length > 0) {
    checks.push({
      id: 'clipping',
      severity: 'fail',
      titlePt: `Elementos fora da prancheta (${outOfBoundsNodeIds.length})`,
      titleEn: `Elements outside artboard (${outOfBoundsNodeIds.length})`,
      detailPt: 'Objetos além da margem podem ser cortados ao exportar PNG/PDF/SVG.',
      detailEn: 'Objects outside the artboard may be cropped when exporting PNG/PDF/SVG.',
      affectedNodeIds: outOfBoundsNodeIds
    });
  } else {
    checks.push({
      id: 'clipping',
      severity: 'pass',
      titlePt: 'Enquadramento seguro na prancheta',
      titleEn: 'Safe artboard framing',
      detailPt: 'Nenhum objeto visível ultrapassa as bordas da figura.',
      detailEn: 'No visible element overflows the artboard boundaries.'
    });
  }

  // 4. Physical column width check
  const isSingle = widthMm >= 80 && widthMm <= 92;
  const isDouble = widthMm >= 165 && widthMm <= 190;
  checks.push({
    id: 'column-width',
    severity: isSingle || isDouble ? 'pass' : 'warn',
    titlePt: isSingle
      ? `Coluna simples padrão (${Math.round(widthMm)} mm)`
      : isDouble
      ? `Coluna dupla padrão (${Math.round(widthMm)} mm)`
      : `Largura personalizada (${Math.round(widthMm)} mm)`,
    titleEn: isSingle
      ? `Standard single column (${Math.round(widthMm)} mm)`
      : isDouble
      ? `Standard double column (${Math.round(widthMm)} mm)`
      : `Custom width (${Math.round(widthMm)} mm)`,
    detailPt: isSingle || isDouble
      ? 'Dimensão compatível com Nature, Science, Cell e Elsevier.'
      : 'Valores clássicos de periódicos: ~85 mm (1 col.) ou ~180 mm (2 col.).',
    detailEn: isSingle || isDouble
      ? 'Matches standard Nature, Science, Cell, and Elsevier column widths.'
      : 'Typical journal widths: ~85 mm (single col.) or ~180 mm (double col.).'
  });

  // 5. Licensing & ShareAlike attribution check
  const credits = buildCreditsReport(doc);
  const saWarnings = credits.warnings.filter((w) => /sharealike|by-sa/i.test(w));
  const missingMeta = credits.warnings.filter((w) => /sem metadados/i.test(w));
  if (missingMeta.length > 0) {
    checks.push({
      id: 'license',
      severity: 'warn',
      titlePt: `Ativos sem metadados de licença (${missingMeta.length})`,
      titleEn: `Assets missing license metadata (${missingMeta.length})`,
      detailPt: 'Verifique a origem antes da submissão ao periódico.',
      detailEn: 'Verify source license before journal submission.'
    });
  } else if (saWarnings.length > 0) {
    checks.push({
      id: 'license',
      severity: 'warn',
      titlePt: `Licença ShareAlike detectada (${saWarnings.length})`,
      titleEn: `ShareAlike license detected (${saWarnings.length})`,
      detailPt: 'Elementos CC-BY-SA exigem crédito explícito na legenda da figura.',
      detailEn: 'CC-BY-SA items require explicit credit in the figure caption.'
    });
  } else {
    checks.push({
      id: 'license',
      severity: 'pass',
      titlePt: `Licenças & créditos verificados (${credits.entries.length})`,
      titleEn: `Licenses & credits verified (${credits.entries.length})`,
      detailPt: credits.entries.length > 0
        ? 'Atribuição gerada automaticamente para a legenda.'
        : 'Apenas elementos nativos / uploads locais na figura.',
      detailEn: credits.entries.length > 0
        ? 'Attribution automatically compiled for your caption.'
        : 'Only native elements / local uploads present.'
    });
  }

  // Score calculation
  let score = 100;
  for (const c of checks) {
    if (c.severity === 'fail') score -= 22;
    else if (c.severity === 'warn') score -= 8;
  }
  score = Math.max(0, score);

  // Auto-generate panel-aware manuscript caption (PT / EN / LaTeX)
  const panelDescriptionsPt: string[] = [];
  const panelDescriptionsEn: string[] = [];
  for (const panel of doc.panels) {
    const insideTexts = doc.nodeOrder
      .map((id) => doc.nodes[id])
      .filter(
        (n): n is TextNode =>
          Boolean(n) &&
          n!.visible &&
          n!.type === 'text' &&
          n!.x + n!.width / 2 >= panel.x &&
          n!.x + n!.width / 2 <= panel.x + panel.width &&
          n!.y + n!.height / 2 >= panel.y &&
          n!.y + n!.height / 2 <= panel.y + panel.height
      )
      .map((t) => cleanSciText(t.text))
      .filter((txt) => txt.length > 2 && !/^\d+$/.test(txt));

    if (insideTexts.length > 0) {
      const sample = insideTexts.slice(0, 3).join('; ');
      panelDescriptionsPt.push(`(${panel.label}) ${sample}.`);
      panelDescriptionsEn.push(`(${panel.label}) ${sample}.`);
    }
  }

  const scalePt = scaleBars.length > 0
    ? ` Barras de escala: ${Array.from(new Set(scaleBars.map((b) => b.label))).join(', ')}.`
    : '';
  const scaleEn = scaleBars.length > 0
    ? ` Scale bars: ${Array.from(new Set(scaleBars.map((b) => b.label))).join(', ')}.`
    : '';

  const creditPt = formatCreditsByStyle(credits, 'legend-pt');
  const creditEn = formatCreditsByStyle(credits, 'legend-en');

  const figTitle = doc.document.title.trim() || 'Figura 1';
  const captionPt = `${figTitle}. ${panelDescriptionsPt.length > 0 ? panelDescriptionsPt.join(' ') : 'Ilustração esquemática gerada para publicação científica.'}${scalePt} ${creditPt}`;
  const captionEn = `${figTitle}. ${panelDescriptionsEn.length > 0 ? panelDescriptionsEn.join(' ') : 'Schematic illustration prepared for scientific publication.'}${scaleEn} ${creditEn}`;
  const captionLatexPt = `\\caption{${escapeLatex(captionPt)}}`;
  const captionLatexEn = `\\caption{${escapeLatex(captionEn)}}`;

  return {
    score,
    checks,
    smallTextNodeIds,
    outOfBoundsNodeIds,
    captionPt,
    captionEn,
    captionLatexPt,
    captionLatexEn
  };
}
