import { useEffect, useState } from 'react';

export type ShortcutActionId =
  | 'toggleSizeLock'
  | 'commandPalette'
  | 'saveNow'
  | 'fitScreen'
  | 'zoom100'
  | 'undo'
  | 'redo'
  | 'selectAll'
  | 'copy'
  | 'paste'
  | 'copyStyle'
  | 'pasteStyle'
  | 'duplicate'
  | 'group'
  | 'ungroup'
  | 'bringForward'
  | 'sendBackward'
  | 'deleteSelected'
  | 'toolSelect'
  | 'toolHand'
  | 'toolText'
  | 'openShortcuts';

export interface ShortcutMeta {
  id: ShortcutActionId;
  group: 'tools' | 'editing';
  pt: string;
  en: string;
  defaultCombo: string;
}

export const SHORTCUT_REGISTRY: readonly ShortcutMeta[] = [
  { id: 'toolSelect', group: 'tools', pt: 'Selecionar e mover', en: 'Select and move', defaultCombo: 'v' },
  { id: 'toolHand', group: 'tools', pt: 'Mover canvas (Pan)', en: 'Pan canvas', defaultCombo: 'h' },
  { id: 'toolText', group: 'tools', pt: 'Ferramenta de texto científico', en: 'Scientific text tool', defaultCombo: 't' },
  { id: 'fitScreen', group: 'tools', pt: 'Ajustar prancheta à tela', en: 'Fit artboard to screen', defaultCombo: 'Ctrl+0' },
  { id: 'zoom100', group: 'tools', pt: 'Zoom real 100%', en: 'Actual size 100%', defaultCombo: 'Ctrl+1' },
  { id: 'commandPalette', group: 'tools', pt: 'Busca rápida (paleta)', en: 'Quick search (palette)', defaultCombo: 'Ctrl+k' },
  { id: 'openShortcuts', group: 'tools', pt: 'Abrir guia / config. de atalhos', en: 'Open shortcuts settings', defaultCombo: '?' },

  { id: 'toggleSizeLock', group: 'editing', pt: 'Travar / destravar tamanho', en: 'Lock / unlock size', defaultCombo: 'Ctrl+ç' },
  { id: 'undo', group: 'editing', pt: 'Desfazer', en: 'Undo', defaultCombo: 'Ctrl+z' },
  { id: 'redo', group: 'editing', pt: 'Refazer', en: 'Redo', defaultCombo: 'Ctrl+y' },
  { id: 'saveNow', group: 'editing', pt: 'Salvar localmente agora', en: 'Save locally now', defaultCombo: 'Ctrl+s' },
  { id: 'selectAll', group: 'editing', pt: 'Selecionar todos os elementos', en: 'Select all elements', defaultCombo: 'Ctrl+a' },
  { id: 'copy', group: 'editing', pt: 'Copiar elementos ou setas', en: 'Copy elements or arrows', defaultCombo: 'Ctrl+c' },
  { id: 'paste', group: 'editing', pt: 'Colar elementos, imagem ou SVG', en: 'Paste elements, image, or SVG', defaultCombo: 'Ctrl+v' },
  { id: 'copyStyle', group: 'editing', pt: 'Copiar estilo', en: 'Copy style', defaultCombo: 'Ctrl+Alt+c' },
  { id: 'pasteStyle', group: 'editing', pt: 'Colar estilo', en: 'Paste style', defaultCombo: 'Ctrl+Alt+v' },
  { id: 'duplicate', group: 'editing', pt: 'Duplicar seleção', en: 'Duplicate selection', defaultCombo: 'Ctrl+d' },
  { id: 'group', group: 'editing', pt: 'Agrupar selecionados', en: 'Group selected', defaultCombo: 'Ctrl+g' },
  { id: 'ungroup', group: 'editing', pt: 'Desagrupar', en: 'Ungroup', defaultCombo: 'Ctrl+Shift+g' },
  { id: 'sendBackward', group: 'editing', pt: 'Enviar camada para trás', en: 'Send layer backward', defaultCombo: '[' },
  { id: 'bringForward', group: 'editing', pt: 'Trazer camada para frente', en: 'Bring layer forward', defaultCombo: ']' },
  { id: 'deleteSelected', group: 'editing', pt: 'Excluir seleção', en: 'Delete selection', defaultCombo: 'Delete' },
];

export type ShortcutMap = Record<ShortcutActionId, string>;

const SHORTCUTS_STORAGE_KEY = 'scirender-shortcuts-v1';
const SHORTCUTS_CHANGED_EVENT = 'scirender:shortcuts-changed';

export function getDefaultShortcuts(): ShortcutMap {
  const out = {} as ShortcutMap;
  for (const item of SHORTCUT_REGISTRY) {
    out[item.id] = item.defaultCombo;
  }
  return out;
}

export function loadShortcuts(): ShortcutMap {
  const defaults = getDefaultShortcuts();
  try {
    const raw = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    for (const item of SHORTCUT_REGISTRY) {
      const val = parsed[item.id];
      if (typeof val === 'string' && val.trim().length > 0) {
        defaults[item.id] = val.trim();
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return defaults;
}

export function saveShortcuts(map: ShortcutMap) {
  try {
    localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SHORTCUTS_CHANGED_EVENT));
  }
}

export function resetShortcuts(): ShortcutMap {
  const defaults = getDefaultShortcuts();
  saveShortcuts(defaults);
  return defaults;
}

function normalizeKeyName(key: string): string {
  if (key === ' ') return 'Space';
  if (key === '+') return 'Plus';
  if (key.length === 1) return key.toLowerCase();
  return key;
}

export function eventToShortcutCombo(e: KeyboardEvent): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'Dead', 'Process', 'Unidentified'].includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  // Do not force Shift for printable punctuation like '?' or '+' when no Ctrl/Alt is held
  const isPrintableSymbol = e.key.length === 1 && !/^[a-zA-Z0-9çÇ]$/.test(e.key);
  if (e.shiftKey && !(isPrintableSymbol && !e.ctrlKey && !e.altKey && !e.metaKey)) {
    parts.push('Shift');
  }
  parts.push(normalizeKeyName(e.key));
  return parts.join('+');
}

export function parseShortcutCombo(combo: string): {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
} {
  // Handle legacy 'Ctrl++' cleanly before splitting
  const safe = combo.replace(/\+\+$/, '+Plus').replace(/^\+$/, 'Plus');
  const tokens = safe
    .split('+')
    .map((t) => t.trim())
    .filter(Boolean);
  let ctrl = false;
  let alt = false;
  let shift = false;
  let key = '';
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (low === 'ctrl' || low === 'cmd' || low === 'meta') ctrl = true;
    else if (low === 'alt' || low === 'opt') alt = true;
    else if (low === 'shift') shift = true;
    else key = low === 'plus' ? 'Plus' : normalizeKeyName(tok);
  }
  return { ctrl, alt, shift, key };
}

export function shortcutsEqual(a: string, b: string): boolean {
  const pa = parseShortcutCombo(a);
  const pb = parseShortcutCombo(b);
  return pa.ctrl === pb.ctrl && pa.alt === pb.alt && pa.shift === pb.shift && pa.key === pb.key;
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const parsed = parseShortcutCombo(combo);
  if (!parsed.key) return false;
  const mod = e.ctrlKey || e.metaKey;
  if (mod !== parsed.ctrl) return false;
  if (e.altKey !== parsed.alt) return false;

  const isPrintableSymbol = e.key.length === 1 && !/^[a-zA-Z0-9çÇ]$/.test(e.key);
  const effShift = e.shiftKey && !(isPrintableSymbol && !mod && !e.altKey && !parsed.shift);
  if (effShift !== parsed.shift) return false;

  return normalizeKeyName(e.key) === parsed.key;
}

export function formatShortcutParts(combo: string, en = false): string[] {
  if (!combo) return [];
  const safe = combo.replace(/\+\+$/, '+Plus').replace(/^\+$/, 'Plus');
  return safe
    .split('+')
    .filter(Boolean)
    .map((part) => {
      const p = part.trim();
      const low = p.toLowerCase();
      if (low === 'ctrl' || low === 'cmd' || low === 'meta') return 'Ctrl';
      if (low === 'alt' || low === 'opt') return 'Alt';
      if (low === 'shift') return 'Shift';
      if (low === 'space') return en ? 'Space' : 'Espaço';
      if (low === 'plus') return '+';
      if (p.length === 1) return p.toUpperCase();
      if (p === 'Delete') return 'Del';
      return p;
    });
}

export function formatShortcutLabel(combo: string, en = false): string {
  return formatShortcutParts(combo, en).join('+');
}

export function useShortcuts(): {
  shortcuts: ShortcutMap;
  updateShortcut: (id: ShortcutActionId, combo: string) => void;
  resetShortcut: (id: ShortcutActionId) => void;
  resetAllShortcuts: () => void;
} {
  const [shortcuts, setShortcuts] = useState<ShortcutMap>(loadShortcuts);

  useEffect(() => {
    const sync = () => setShortcuts(loadShortcuts());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === SHORTCUTS_STORAGE_KEY) sync();
    };
    window.addEventListener(SHORTCUTS_CHANGED_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SHORTCUTS_CHANGED_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const updateShortcut = (id: ShortcutActionId, combo: string) => {
    const next = { ...loadShortcuts(), [id]: combo };
    saveShortcuts(next);
    setShortcuts(next);
  };

  const resetShortcut = (id: ShortcutActionId) => {
    const meta = SHORTCUT_REGISTRY.find((m) => m.id === id);
    if (!meta) return;
    updateShortcut(id, meta.defaultCombo);
  };

  const resetAllShortcuts = () => {
    setShortcuts(resetShortcuts());
  };

  return { shortcuts, updateShortcut, resetShortcut, resetAllShortcuts };
}
