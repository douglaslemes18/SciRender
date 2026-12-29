import { KeyRound } from 'lucide-react';
import type { AiMode } from '@scifig/editor-core';
import {
  getByokBadgeLabel,
  getByokVaultSummaryLabel,
  useByokVault
} from '../lib/ai-client.js';
import { useI18n } from '../lib/i18n.js';

interface ByokBadgeProps {
  /** When provided, displays the exact AI assigned to this specific area. */
  mode?: AiMode;
  compact?: boolean;
  className?: string;
}

/**
 * Discreet live indicator showing which AI currently serves this area
 * (or overall vault summary). Never displays any key.
 */
export function ByokBadge({ mode, compact = false, className = '' }: ByokBadgeProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const vault = useByokVault();

  const conn = mode
    ? (() => {
        const target = vault.routes[mode];
        if (!target || target === 'site') return null;
        return vault.connections.find((c) => c.id === target) ?? null;
      })()
    : null;

  const isCustom = mode ? Boolean(conn) : Object.values(vault.routes).some((t) => t !== 'site');
  const label = mode ? getByokBadgeLabel(conn, en) : getByokVaultSummaryLabel(vault, en);

  const openModal = () => {
    window.dispatchEvent(new CustomEvent('scirender:open-byok'));
  };

  return (
    <button
      type="button"
      onClick={openModal}
      title={
        isCustom
          ? en
            ? 'Click to manage APIs and per-area routing (BYOK)'
            : 'Clique para gerenciar APIs e roteamento por área (BYOK)'
          : en
          ? 'Using the free site API. Click to plug in one or more API keys (BYOK).'
          : 'Usando a API gratuita do site. Clique para conectar uma ou mais chaves próprias (BYOK).'
      }
      className={`sf-focus inline-flex max-w-full items-center gap-1.5 rounded-full border font-semibold transition-colors ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[10px]'
      } ${
        isCustom
          ? 'border-teal-300 bg-teal-50 text-teal-900 hover:bg-teal-100'
          : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-800'
      } ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${isCustom ? 'bg-teal-600' : 'bg-slate-400'}`}
        aria-hidden="true"
      />
      <KeyRound className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}
