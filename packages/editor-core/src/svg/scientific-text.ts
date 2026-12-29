import type { TextRun } from '../schema/scene-graph.js';

export interface SymbolGroup {
  label: string;
  labelEn: string;
  symbols: readonly string[];
}

export const SCIENTIFIC_SYMBOL_GROUPS: readonly SymbolGroup[] = [
  {
    label: 'Gregas minúsculas',
    labelEn: 'Lowercase Greek',
    symbols: ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'κ', 'λ', 'μ', 'ν', 'π', 'ρ', 'σ', 'τ', 'φ', 'ψ', 'ω']
  },
  {
    label: 'Gregas maiúsculas',
    labelEn: 'Uppercase Greek',
    symbols: ['Α', 'Β', 'Γ', 'Δ', 'Θ', 'Λ', 'Ξ', 'Π', 'Σ', 'Φ', 'Ψ', 'Ω']
  },
  {
    label: 'Setas e reações',
    labelEn: 'Arrows & reactions',
    symbols: ['→', '←', '↔', '⇌', '↑', '↓', '⇒', '⊣']
  },
  {
    label: 'Unidades e matemática',
    labelEn: 'Units & math',
    symbols: ['µm', 'nm', '°C', 'Å', '±', '≤', '≥', '≠', '≈', '×', '÷', '∞', '‰']
  }
];

/**
 * Parses lightweight scientific markup inside plain text strings into styled runs:
 * e.g. `H_{2}O` -> [normal "H", sub "2", normal "O"], `Ca^{2+}` -> [normal "Ca", super "2+"].
 * Works identically in Canvas preview, SVG export, and PDF export.
 */
export function parseScientificRuns(text: string): TextRun[] {
  const runs: TextRun[] = [];
  const regex = /([_^])\{([^}]+)\}/g;
  let lastIndex = 0;

  for (const match of text.matchAll(regex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      runs.push({ text: text.slice(lastIndex, idx), script: 'normal' });
    }
    const marker = match[1];
    const body = match[2] ?? '';
    runs.push({
      text: body,
      script: marker === '_' ? 'sub' : 'super'
    });
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex), script: 'normal' });
  }

  return runs.length > 0 ? runs : [{ text, script: 'normal' }];
}

/**
 * Flattens scientific runs into Unicode-readable preview text for simple Canvas contexts
 * or search labels when rich run rendering is unavailable.
 */
export function runsToPlainText(runs: readonly TextRun[]): string {
  return runs.map((r) => r.text).join('');
}
