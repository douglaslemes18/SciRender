import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import type { AiMode } from '@scifig/editor-core';
import {
  AI_MODES,
  AI_MODE_META,
  BYOK_PROVIDERS,
  autoAssignCompatibleRoutes,
  clearAllByok,
  deleteByokConnection,
  maskApiKey,
  moveByokConnection,
  saveByokConnection,
  setAiRoute,
  setByokAutoFailover,
  setByokPersistence,
  testByokConnection,
  useByokVault,
  validateCustomEndpointUrl,
  type ByokConfig,
  type ByokConnection,
  type ByokProviderId
} from '../lib/ai-client.js';
import { useI18n } from '../lib/i18n.js';
import { useModalA11y } from '../lib/useModalA11y.js';

interface ByokSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const PROVIDER_ORDER: ByokProviderId[] = [
  'gemini',
  'groq',
  'openrouter',
  'deepseek',
  'xai',
  'cerebras',
  'openai-compat'
];

export function ByokSettingsModal({ open, onClose }: ByokSettingsModalProps) {
  const { locale } = useI18n();
  const en = locale === 'en';
  const dialogRef = useModalA11y(open, onClose);
  const vault = useByokVault();

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const [label, setLabel] = useState('');
  const [provider, setProvider] = useState<ByokProviderId>('gemini');
  const [model, setModel] = useState(BYOK_PROVIDERS.gemini.defaultModel);
  const [baseUrl, setBaseUrl] = useState(BYOK_PROVIDERS['openai-compat'].defaultBaseUrl ?? '');
  const [apiKey, setApiKey] = useState('');
  const [customVision, setCustomVision] = useState(true);
  const [showKey, setShowKey] = useState(false);
  const [useRelay, setUseRelay] = useState(false);
  const [assignCompatible, setAssignCompatible] = useState(true);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setShowKey(false);
      setTestResult(null);
      setFormError(null);
      return;
    }
    setShowForm(vault.connections.length === 0);
    setEditingId(null);
  }, [open]);

  const meta = BYOK_PROVIDERS[provider];
  const urlCheck = provider === 'openai-compat' ? validateCustomEndpointUrl(baseUrl) : null;

  const resetForm = (nextProvider: ByokProviderId = 'gemini') => {
    setEditingId(null);
    setProvider(nextProvider);
    setLabel('');
    setModel(BYOK_PROVIDERS[nextProvider].defaultModel);
    setBaseUrl(BYOK_PROVIDERS['openai-compat'].defaultBaseUrl ?? '');
    setApiKey('');
    setCustomVision(true);
    setShowKey(false);
    setUseRelay(false);
    setAssignCompatible(true);
    setTestResult(null);
    setFormError(null);
  };

  const handleEdit = (conn: ByokConnection) => {
    setEditingId(conn.id);
    setLabel(conn.label);
    setProvider(conn.provider);
    setModel(conn.model);
    setBaseUrl(conn.baseUrl ?? BYOK_PROVIDERS['openai-compat'].defaultBaseUrl ?? '');
    setApiKey(conn.apiKey);
    setCustomVision(conn.supportsVision);
    setUseRelay(Boolean(conn.useRelay));
    setAssignCompatible(false);
    setShowKey(false);
    setTestResult(null);
    setFormError(null);
    setShowForm(true);
  };

  const handleProviderChange = (next: ByokProviderId) => {
    setProvider(next);
    setModel(BYOK_PROVIDERS[next].defaultModel);
    if (next === 'openai-compat' && !baseUrl) {
      setBaseUrl(BYOK_PROVIDERS['openai-compat'].defaultBaseUrl ?? '');
    }
    if (!BYOK_PROVIDERS[next].supportsRelay) setUseRelay(false);
    setTestResult(null);
    setFormError(null);
  };

  const buildDraftConfig = (): ByokConfig => ({
    provider,
    model: model.trim(),
    apiKey: apiKey.trim(),
    ...(provider === 'openai-compat' ? { baseUrl: baseUrl.trim() } : {}),
    rememberDevice: vault.rememberDevice,
    useRelay: meta.supportsRelay ? useRelay : false
  });

  const handleTest = async () => {
    setFormError(null);
    setTestResult(null);
    setTesting(true);
    try {
      const res = await testByokConnection(buildDraftConfig(), en);
      setTestResult({ ok: res.ok, msg: res.message });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveConnection = () => {
    setFormError(null);
    const res = saveByokConnection(
      {
        ...(editingId ? { id: editingId } : {}),
        label: label.trim() || meta.shortLabel,
        provider,
        model: model.trim(),
        apiKey: apiKey.trim(),
        ...(provider === 'openai-compat' ? { baseUrl: baseUrl.trim(), supportsVision: customVision } : {}),
        useRelay: meta.supportsRelay ? useRelay : false
      },
      { assignCompatible: !editingId && assignCompatible, rememberDevice: vault.rememberDevice }
    );
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    resetForm('gemini');
    setShowForm(false);
  };

  const handleDeleteConnection = (id: string) => {
    deleteByokConnection(id);
    if (editingId === id) {
      resetForm('gemini');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-2 sm:p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="byok-modal-title"
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="sf-modal-header flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="byok-modal-title" className="truncate text-sm font-bold text-slate-900 sm:text-base">
                {en ? 'My APIs & Routing (BYOK)' : 'Minhas APIs e Roteamento (BYOK)'}
              </h2>
              <p className="hidden text-xs text-slate-500 sm:block">
                {en
                  ? 'Connect multiple APIs and pick which AI handles each area (e.g., DeepSeek for text, Groq/Gemini for vision).'
                  : 'Conecte várias APIs e escolha qual IA cuida de cada área (ex.: DeepSeek p/ texto, Groq/Gemini p/ visão).'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={en ? 'Close' : 'Fechar'}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="sf-modal-body min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {/* Honest security banner */}
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] leading-relaxed text-amber-950">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <strong>{en ? 'Security notice:' : 'Segurança das chaves:'}</strong>{' '}
              {en
                ? 'Keys stay only in this browser (sessionStorage by default, wiped on tab close) and go straight to each provider — never saved in .scifig, backups, or #fig= links. Use dedicated quota-limited keys.'
                : 'As chaves ficam apenas neste navegador (sessionStorage por padrão, apagadas ao fechar a aba) e vão direto para cada provedor — nunca em .scifig, backups ou links #fig=. Use chaves dedicadas com limite de cota.'}
            </div>
          </div>

          {/* Section 1: Per-area routing matrix */}
          <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                {en ? '1. Which AI handles each area' : '1. Qual IA cuida de cada área'}
              </h3>
              {vault.connections.length > 0 && (
                <button
                  type="button"
                  onClick={() => autoAssignCompatibleRoutes()}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-teal-800 hover:bg-teal-50"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {en ? 'Auto-assign compatible' : 'Distribuir compatíveis'}
                </button>
              )}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {AI_MODES.map((m: AiMode) => {
                const info = AI_MODE_META[m];
                const target = vault.routes[m] ?? 'site';
                const assignedConn = target === 'site' ? null : vault.connections.find((c) => c.id === target) ?? null;
                const visionMismatch = Boolean(assignedConn && info.requiresVision && !assignedConn.supportsVision);

                return (
                  <div
                    key={m}
                    className={`rounded-xl border bg-white p-2.5 ${
                      visionMismatch ? 'border-amber-400 ring-1 ring-amber-200' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-slate-900">
                        {en ? info.labelEn : info.labelPt}
                      </span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                          info.requiresVision
                            ? 'bg-sky-50 text-sky-800 ring-1 ring-sky-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {info.requiresVision ? (en ? 'Vision' : 'Visão') : en ? 'Text' : 'Texto'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-500">{en ? info.descEn : info.descPt}</p>
                    <select
                      aria-label={en ? info.labelEn : info.labelPt}
                      value={assignedConn ? assignedConn.id : 'site'}
                      onChange={(e) => setAiRoute(m, e.target.value)}
                      className="sf-focus mt-2 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-800"
                    >
                      <option value="site">{en ? 'Site API (free)' : 'API do site (gratuita)'}</option>
                      {vault.connections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} · {c.model}
                          {!c.supportsVision ? (en ? ' (text only)' : ' (só texto)') : ''}
                        </option>
                      ))}
                    </select>
                    {visionMismatch && (
                      <p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-amber-800">
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {en
                          ? 'This API is text-only and will fail on images.'
                          : 'Esta API é só texto e falhará ao receber imagem.'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-500">
              {en
                ? 'Failover applies ONLY between your own connected APIs in the priority order below — SciRender never silently falls back to the site API.'
                : 'O fallback automático usa APENAS suas outras APIs conectadas na ordem de prioridade abaixo — o SciRender nunca volta para a API do site sem você escolher.'}
            </p>
          </section>

          {/* Section 2: Connected APIs */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-slate-900">
                {en
                  ? `2. Connected APIs (${vault.connections.length})`
                  : `2. APIs conectadas (${vault.connections.length})`}
              </h3>
              {!showForm && (
                <button
                  type="button"
                  onClick={() => {
                    resetForm('groq');
                    setShowForm(true);
                  }}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-700"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {en ? 'Add API' : 'Adicionar API'}
                </button>
              )}
            </div>

            {vault.connections.length > 0 && (
              <div className="space-y-1.5">
                {vault.connections.length > 1 && (
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/40 px-3 py-2 text-[11px] text-teal-950">
                    <input
                      type="checkbox"
                      checked={vault.autoFailover !== false}
                      onChange={(e) => setByokAutoFailover(e.target.checked)}
                      className="h-3.5 w-3.5 accent-teal-600"
                    />
                    <span>
                      <strong>{en ? 'Automatic failover by priority' : 'Fallback automático por prioridade'}</strong>{' '}
                      <span className="text-teal-800/80">
                        {en
                          ? '(if one API fails, try the next compatible one below)'
                          : '(se uma falhar, tenta automaticamente a próxima compatível abaixo)'}
                      </span>
                    </span>
                  </label>
                )}
                {vault.connections.map((conn, idx) => {
                  const pMeta = BYOK_PROVIDERS[conn.provider];
                  const usedIn = AI_MODES.filter((m) => vault.routes[m] === conn.id);
                  return (
                    <div
                      key={conn.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {vault.connections.length > 1 && (
                            <span
                              title={en ? 'Fallback priority' : 'Ordem de prioridade no fallback'}
                              className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-md bg-teal-600 px-1 text-[10px] font-bold text-white"
                            >
                              {idx + 1}º
                            </span>
                          )}
                          <span className="text-xs font-bold text-slate-900">{conn.label}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">
                            {pMeta.shortLabel} · {conn.model}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                              conn.supportsVision
                                ? 'bg-sky-50 text-sky-800'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {conn.supportsVision ? (en ? 'Vision' : 'Visão') : en ? 'Text only' : 'Só texto'}
                          </span>
                          <span className="font-mono text-[9px] text-slate-400">
                            {maskApiKey(conn.apiKey)}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-500">
                          {usedIn.length > 0
                            ? `${en ? 'Assigned to: ' : 'Atribuída a: '}${usedIn
                                .map((m) => (en ? AI_MODE_META[m].labelEn : AI_MODE_META[m].labelPt))
                                .join(', ')}`
                            : en
                            ? 'Standby / fallback only.'
                            : 'Em espera (usada como fallback).'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {vault.connections.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveByokConnection(conn.id, 'up')}
                              aria-label={en ? 'Move priority up' : 'Subir prioridade'}
                              title={en ? 'Higher priority' : 'Aumentar prioridade'}
                              className="sf-focus flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === vault.connections.length - 1}
                              onClick={() => moveByokConnection(conn.id, 'down')}
                              aria-label={en ? 'Move priority down' : 'Descer prioridade'}
                              title={en ? 'Lower priority' : 'Diminuir prioridade'}
                              className="sf-focus flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleEdit(conn)}
                          aria-label={en ? 'Edit' : 'Editar'}
                          className="sf-focus flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteConnection(conn.id)}
                          aria-label={en ? 'Delete' : 'Apagar'}
                          className="sf-focus flex h-7 w-7 items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add / Edit Connection Form */}
            {showForm && (
              <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/20 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900">
                    {editingId
                      ? en ? 'Edit API connection' : 'Editar conexão'
                      : en ? 'Add new API connection' : 'Adicionar nova API'}
                  </span>
                  {vault.connections.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowForm(false)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                    >
                      {en ? 'Cancel' : 'Cancelar'}
                    </button>
                  )}
                </div>

                {/* Provider cards */}
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {PROVIDER_ORDER.map((id) => {
                    const p = BYOK_PROVIDERS[id];
                    const selected = provider === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleProviderChange(id)}
                        className={`sf-focus rounded-xl border px-2.5 py-2 text-left ${
                          selected
                            ? 'border-teal-600 bg-teal-50 text-teal-950 ring-1 ring-teal-500/30'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-bold">{p.shortLabel}</span>
                          <div className="flex shrink-0 items-center gap-1">
                            {p.freeTier && (
                              <span className="rounded bg-emerald-100 px-1 py-0.5 text-[8px] font-bold text-emerald-800">
                                {en ? 'FREE' : 'GRÁTIS'}
                              </span>
                            )}
                            {!p.supportsVision && (
                              <span className="rounded bg-amber-100 px-1 py-0.5 text-[8px] font-bold text-amber-800">
                                {en ? 'TXT' : 'TXT'}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[9px] text-slate-500">
                          {en ? p.keyHintEn : p.keyHintPt}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Label & Model */}
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="byok-label" className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {en ? 'Nickname (optional)' : 'Nome / apelido (opcional)'}
                    </label>
                    <input
                      id="byok-label"
                      type="text"
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      autoComplete="off"
                      placeholder={meta.shortLabel}
                      className="sf-focus w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="byok-model" className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {en ? 'Model' : 'Modelo'}
                    </label>
                    <input
                      id="byok-model"
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={meta.defaultModel}
                      className="sf-focus w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {meta.presets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setModel(preset)}
                      className={`sf-focus rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        model === preset
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                {/* Custom Endpoint URL */}
                {provider === 'openai-compat' && (
                  <div className="space-y-1.5">
                    <label htmlFor="byok-baseurl" className="block text-[11px] font-semibold text-slate-700">
                      {en ? 'Endpoint Base URL' : 'URL base do endpoint'}
                    </label>
                    <input
                      id="byok-baseurl"
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="https://api.openai.com/v1  ou  http://localhost:11434/v1"
                      className="sf-focus w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                    />
                    {urlCheck && !urlCheck.ok && baseUrl.trim().length > 0 && (
                      <p className="text-[10px] font-medium text-red-700">{urlCheck.error}</p>
                    )}
                    <label className="flex items-center gap-2 text-[11px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={customVision}
                        onChange={(e) => setCustomVision(e.target.checked)}
                        className="h-3.5 w-3.5 accent-teal-600"
                      />
                      {en ? 'This model supports image inputs (vision)' : 'Este modelo aceita imagens (visão)'}
                    </label>
                  </div>
                )}

                {/* API Key */}
                <div>
                  <label htmlFor="byok-apikey" className="mb-1 block text-[11px] font-semibold text-slate-700">
                    {en ? 'API Key' : 'Chave da API'}
                  </label>
                  <div className="relative">
                    <input
                      id="byok-apikey"
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      data-lpignore="true"
                      placeholder={meta.keyPlaceholder}
                      className="sf-focus w-full rounded-xl border border-slate-300 bg-white py-1.5 pl-3 pr-10 font-mono text-xs text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      aria-label={showKey ? (en ? 'Hide key' : 'Ocultar chave') : en ? 'Show key' : 'Mostrar chave'}
                      className="sf-focus absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                    >
                      {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Options */}
                <div className="space-y-1.5">
                  {!editingId && (
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={assignCompatible}
                        onChange={(e) => setAssignCompatible(e.target.checked)}
                        className="h-3.5 w-3.5 accent-teal-600"
                      />
                      {en
                        ? 'Auto-assign to free compatible areas (never overwrites APIs already assigned)'
                        : 'Atribuir às áreas livres compatíveis (não sobrescreve APIs já atribuídas)'}
                    </label>
                  )}
                  {meta.supportsRelay && (
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
                      <input
                        type="checkbox"
                        checked={useRelay}
                        onChange={(e) => setUseRelay(e.target.checked)}
                        className="h-3.5 w-3.5 accent-teal-600"
                      />
                      {en
                        ? 'Use stateless relay only if CORS is blocked (/api/ai/byok)'
                        : 'Usar relay sem log apenas se CORS for bloqueado (/api/ai/byok)'}
                    </label>
                  )}
                </div>

                {formError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{formError}</span>
                  </div>
                )}
                {testResult && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                      testResult.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" aria-hidden="true" />
                    )}
                    <span>{testResult.msg}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTest()}
                    className="sf-focus inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                  >
                    {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {en ? 'Test connection' : 'Testar conexão'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveConnection}
                    className="sf-focus rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-teal-700"
                  >
                    {editingId
                      ? en ? 'Update connection' : 'Atualizar conexão'
                      : en ? 'Save connection' : 'Salvar conexão'}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Storage persistence */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-800">
            <input
              type="checkbox"
              checked={vault.rememberDevice}
              onChange={(e) => setByokPersistence(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded accent-teal-600"
            />
            <span>
              <strong className="font-semibold">
                {en ? 'Remember keys on this device (localStorage)' : 'Lembrar chaves neste dispositivo (localStorage)'}
              </strong>
              <span className="block text-[10px] text-slate-500">
                {en
                  ? 'Off by default (sessionStorage clears all keys when you close the tab). Do NOT enable on shared computers.'
                  : 'Desmarcado por padrão (sessionStorage apaga todas as chaves ao fechar a aba). NÃO marque em computadores compartilhados.'}
              </span>
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="sf-modal-footer flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 sm:px-5">
          {vault.connections.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                clearAllByok();
                resetForm('gemini');
                setShowForm(true);
              }}
              className="sf-focus rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              {en ? 'Disconnect & wipe all keys' : 'Desconectar e apagar todas'}
            </button>
          ) : (
            <span className="text-[10px] text-slate-500">
              {en ? 'No keys saved — using free site API.' : 'Nenhuma chave salva — usando a API gratuita do site.'}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="sf-focus rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            {en ? 'Done' : 'Concluir'}
          </button>
        </div>
      </div>
    </div>
  );
}
