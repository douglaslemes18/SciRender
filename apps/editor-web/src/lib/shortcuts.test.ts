import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  eventToShortcutCombo,
  formatShortcutLabel,
  formatShortcutParts,
  getDefaultShortcuts,
  loadShortcuts,
  matchesShortcut,
  parseShortcutCombo,
  resetShortcuts,
  saveShortcuts,
  SHORTCUT_REGISTRY,
  shortcutsEqual,
} from './shortcuts.js';

function fakeKeyEvent(overrides: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    key: overrides.key,
    ctrlKey: Boolean(overrides.ctrlKey),
    metaKey: Boolean(overrides.metaKey),
    altKey: Boolean(overrides.altKey),
    shiftKey: Boolean(overrides.shiftKey),
  } as KeyboardEvent;
}

describe('shortcuts.ts', () => {
  const storageData = new Map<string, string>();
  const origLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  beforeEach(() => {
    storageData.clear();
    (globalThis as { localStorage?: Storage }).localStorage = {
      getItem: (k: string) => storageData.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageData.set(k, v);
      },
      removeItem: (k: string) => {
        storageData.delete(k);
      },
      clear: () => storageData.clear(),
      key: (i: number) => Array.from(storageData.keys())[i] ?? null,
      get length() {
        return storageData.size;
      },
    } as Storage;
  });

  afterEach(() => {
    (globalThis as { localStorage?: Storage }).localStorage = origLocalStorage;
  });

  it('registers all 22 default shortcuts including Ctrl+ç size lock', () => {
    const defaults = getDefaultShortcuts();
    expect(SHORTCUT_REGISTRY.length).toBe(22);
    expect(defaults.toggleSizeLock).toBe('Ctrl+ç');
    expect(defaults.commandPalette).toBe('Ctrl+k');
    expect(defaults.undo).toBe('Ctrl+z');
    expect(defaults.redo).toBe('Ctrl+y');
    expect(defaults.deleteSelected).toBe('Delete');
  });

  it('parses and compares combos case-insensitively including Cmd/Meta and legacy Ctrl++', () => {
    expect(parseShortcutCombo('Ctrl+Shift+G')).toEqual({
      ctrl: true,
      alt: false,
      shift: true,
      key: 'g',
    });
    expect(parseShortcutCombo('Ctrl++')).toEqual({
      ctrl: true,
      alt: false,
      shift: false,
      key: 'Plus',
    });
    expect(shortcutsEqual('Cmd+K', 'Ctrl+k')).toBe(true);
    expect(shortcutsEqual('Ctrl+Ç', 'Ctrl+ç')).toBe(true);
    expect(shortcutsEqual('Ctrl+z', 'Ctrl+Shift+z')).toBe(false);
  });

  it('matches KeyboardEvents accurately including printable punctuation without forcing Shift', () => {
    expect(matchesShortcut(fakeKeyEvent({ key: 'ç', ctrlKey: true }), 'Ctrl+ç')).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: 'Ç', metaKey: true }), 'Ctrl+ç')).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: 'k', ctrlKey: true }), 'Ctrl+k')).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: 'k', ctrlKey: true, shiftKey: true }), 'Ctrl+k')).toBe(false);
    // '?' requires Shift on US/PT keyboards, should still match '?' combo
    expect(matchesShortcut(fakeKeyEvent({ key: '?', shiftKey: true }), '?')).toBe(true);
    expect(matchesShortcut(fakeKeyEvent({ key: ' ', ctrlKey: false }), 'Space')).toBe(true);
  });

  it('converts KeyboardEvent to combo string and ignores bare modifier keys', () => {
    expect(eventToShortcutCombo(fakeKeyEvent({ key: 'Control', ctrlKey: true }))).toBeNull();
    expect(eventToShortcutCombo(fakeKeyEvent({ key: 'Shift', shiftKey: true }))).toBeNull();
    expect(eventToShortcutCombo(fakeKeyEvent({ key: 'Dead' }))).toBeNull();
    expect(eventToShortcutCombo(fakeKeyEvent({ key: 'l', ctrlKey: true, altKey: true }))).toBe('Ctrl+Alt+l');
    expect(eventToShortcutCombo(fakeKeyEvent({ key: 'Ç', ctrlKey: true }))).toBe('Ctrl+ç');
  });

  it('formats shortcut labels in PT and EN', () => {
    expect(formatShortcutParts('Ctrl+ç')).toEqual(['Ctrl', 'Ç']);
    expect(formatShortcutLabel('Ctrl+Space', false)).toBe('Ctrl+Espaço');
    expect(formatShortcutLabel('Ctrl+Space', true)).toBe('Ctrl+Space');
    expect(formatShortcutLabel('Delete')).toBe('Del');
    expect(formatShortcutLabel('Ctrl++')).toBe('Ctrl++');
  });

  it('persists custom shortcuts and resets back to defaults', () => {
    const custom = { ...getDefaultShortcuts(), toggleSizeLock: 'Ctrl+l' };
    saveShortcuts(custom);
    expect(loadShortcuts().toggleSizeLock).toBe('Ctrl+l');

    const reset = resetShortcuts();
    expect(reset.toggleSizeLock).toBe('Ctrl+ç');
    expect(loadShortcuts().toggleSizeLock).toBe('Ctrl+ç');
  });

  it('falls back gracefully when localStorage contains corrupted JSON', () => {
    storageData.set('scirender-shortcuts-v1', '{not-json');
    const loaded = loadShortcuts();
    expect(loaded.toggleSizeLock).toBe('Ctrl+ç');
    expect(loaded.undo).toBe('Ctrl+z');
  });
});
