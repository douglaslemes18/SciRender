import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FileText,
  Image as ImageIcon,
  Link2,
  Lock,
  Unlock,
  X
} from 'lucide-react';
import {
  buildCreditsReport,
  CITATION_STYLES,
  formatCreditsByStyle,
  toExportPx,
  type CitationStyle
} from '@scifig/editor-core';
import {
  buildSceneSvgReport,
  downloadGenericBlob,
  downloadPngBlob,
  downloadScifigFile,
  downloadSvgFile,
  exportSceneEps,
  exportScenePdfVector,
  exportScenePng,
  exportSceneTiff
} from '../export/exporters.js';
import { useI18n } from '../lib/i18n.js';
import { buildShareUrl, createShortShareUrl } from '../lib/share-link.js';
import { useModalA11y } from '../lib/useModalA11y.js';
import { useEditorStore } from '../store/editor-store.js';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  onExportSummary: (summary: string) => void;
}

export function ExportModal({ open, onClose, onExportSummary }: ExportModalProps) {
  const { locale, t } = useI18n();
  const en = locale === 'en';
  const doc = useEditorStore((s) => s.doc);
  const svgAssets = useEditorStore((s) => s.svgAssets);
  const setStatus = useEditorStore((s) => s.setStatus);

  const [pngDpi, setPngDpi] = useState<150 | 300 | 600>(300);
  const [pngSizePreset, setPngSizePreset] = useState<string>('page');
  const [customPngWInput, setCustomPngWInput] = useState<string>('1920');
  const [customPngHInput, setCustomPngHInput] = useState<string>('1080');
  const [lockPngAspect, setLockPngAspect] = useState<boolean>(true);
  const [lockedAspectRatio, setLockedAspectRatio] = useState<number | null>(null);
  const [tiffDpi, setTiffDpi] = useState<300 | 600>(600);
  const [epsColorMode, setEpsColorMode] = useState<'cmyk' | 'rgb'>('cmyk');
  const [transparent, setTransparent] = useState(false);
  const [includeAnnotations, setIncludeAnnotations] = useState(false);
  const [busy, setBusy] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>(() =>
    locale === 'en' ? 'legend-en' : 'legend-pt'
  );
  const [copied, setCopied] = useState(false);
  const [copiedAsset, setCopiedAsset] = useState<'png' | 'svg' | null>(null);
  const [shareState, setShareState] = useState<{
    url: string;
    mode: 'short' | 'hash';
    ratioPct?: number;
    expiresInDays?: number;
    tooLong?: boolean;
    embeddedAssetsCount?: number;
    omittedAssetsCount?: number;
    copied: boolean;
    error?: string;
  } | null>(null);
  const [shareBusy, setShareBusy] = useState<'short' | 'hash' | null>(null);
  const dialogRef = useModalA11y(open, onClose, busy);

  const credits = useMemo(() => buildCreditsReport(doc), [doc]);
  const formattedCredits = useMemo(
    () => formatCreditsByStyle(credits, citationStyle),
    [credits, citationStyle]
  );
  const shareAlikeWarnings = useMemo(
    () => credits.warnings.filter((w) => /sharealike|by-sa/i.test(w)),
    [credits]
  );
  const previewSrc = useMemo(() => {
    if (!open) return '';
    try {
      const report = buildSceneSvgReport(doc, svgAssets, {
        transparentBackground: transparent,
        includeAnnotations
      });
      return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(report.svg)}`;
    } catch {
      return '';
    }
  }, [open, doc, svgAssets, transparent, includeAnnotations]);
  const selectedStyleMeta = CITATION_STYLES.find((s) => s.id === citationStyle);
  const pageTargetW = toExportPx(doc.document.width, doc.document.unit, pngDpi);
  const pageTargetH = toExportPx(doc.document.height, doc.document.unit, pngDpi);
  const pageAspect = pageTargetH > 0 ? pageTargetW / pageTargetH : 1;
  const usingCustomPng = pngSizePreset !== 'page';
  const parsedCustomW = /^\d+$/.test(customPngWInput.trim()) ? Number(customPngWInput.trim()) : NaN;
  const parsedCustomH = /^\d+$/.test(customPngHInput.trim()) ? Number(customPngHInput.trim()) : NaN;
  const targetW = usingCustomPng ? parsedCustomW : pageTargetW;
  const targetH = usingCustomPng ? parsedCustomH : pageTargetH;
  const pngSizeError: string | null = usingCustomPng
    ? !Number.isFinite(targetW) || !Number.isFinite(targetH)
      ? en ? 'Enter width and height in pixels.' : 'Informe largura e altura em pixels.'
      : targetW <= 16 || targetH <= 16
      ? en ? 'Cannot generate 16×16 px or smaller.' : 'Não é possível gerar 16×16 px ou abaixo disso.'
      : targetW > 12000 || targetH > 12000
      ? en ? 'Maximum size is 12,000 px per side.' : 'O tamanho máximo é 12.000 px por lado.'
      : null
    : null;

  const PNG_PRESETS: ReadonlyArray<{ id: string; label: string; w: number; h: number }> = [
    { id: 'page', label: en ? 'Page size' : 'Página atual', w: pageTargetW, h: pageTargetH },
    { id: 'sq', label: '1080×1080', w: 1080, h: 1080 },
    { id: 'hd', label: '1920×1080', w: 1920, h: 1080 },
    { id: 'reel', label: '1080×1920', w: 1080, h: 1920 },
    { id: 'a4', label: 'A4 (300)', w: 2480, h: 3508 },
    { id: 'custom', label: en ? 'Custom' : 'Personalizado', w: Number.isFinite(targetW) ? targetW : pageTargetW, h: Number.isFinite(targetH) ? targetH : pageTargetH }
  ];

  const selectPngPreset = (presetId: string) => {
    setPngSizePreset(presetId);
    const p = PNG_PRESETS.find((x) => x.id === presetId);
    if (p && presetId !== 'page' && presetId !== 'custom') {
      setCustomPngWInput(String(p.w));
      setCustomPngHInput(String(p.h));
      setLockedAspectRatio(p.h > 0 ? p.w / p.h : pageAspect);
    } else if (presetId === 'custom') {
      const wVal = Number.isFinite(targetW) && targetW > 0 ? targetW : pageTargetW;
      const hVal = Number.isFinite(targetH) && targetH > 0 ? targetH : pageTargetH;
      setCustomPngWInput(String(wVal));
      setCustomPngHInput(String(hVal));
      setLockedAspectRatio(hVal > 0 ? wVal / hVal : pageAspect);
    } else {
      setLockedAspectRatio(pageAspect);
    }
  };

  const activeAspect =
    lockedAspectRatio && lockedAspectRatio > 0
      ? lockedAspectRatio
      : Number.isFinite(targetH) && targetH > 0 && Number.isFinite(targetW) && targetW > 0
      ? targetW / targetH
      : pageAspect;

  const handleCustomPngW = (raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '').slice(0, 6);
    if (!usingCustomPng) {
      setLockedAspectRatio(pageAspect);
      setCustomPngHInput(String(pageTargetH));
    }
    setPngSizePreset('custom');
    setCustomPngWInput(cleaned);
    const num = cleaned ? Number(cleaned) : NaN;
    if (lockPngAspect && activeAspect > 0 && Number.isFinite(num) && num > 0) {
      setCustomPngHInput(String(Math.round(num / activeAspect)));
    }
  };

  const handleCustomPngH = (raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '').slice(0, 6);
    if (!usingCustomPng) {
      setLockedAspectRatio(pageAspect);
      setCustomPngWInput(String(pageTargetW));
    }
    setPngSizePreset('custom');
    setCustomPngHInput(cleaned);
    const num = cleaned ? Number(cleaned) : NaN;
    if (lockPngAspect && activeAspect > 0 && Number.isFinite(num) && num > 0) {
      setCustomPngWInput(String(Math.round(num * activeAspect)));
    }
  };

  if (!open) return null;

  const handleSvg = () => {
    const report = buildSceneSvgReport(doc, svgAssets, {
      transparentBackground: transparent,
      includeAnnotations
    });
    downloadSvgFile(report.svg, `${doc.document.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'scifig'}.svg`);
    const summary = en
      ? `SVG exported: ${report.widthPhysical}×${report.heightPhysical} | ${report.uniqueIds} unique IDs | ${(report.bytes / 1024).toFixed(1)} KB`
      : `SVG exportado: ${report.widthPhysical}×${report.heightPhysical} | ${report.uniqueIds} IDs únicos | ${report.duplicateIds} colisões | ${(report.bytes / 1024).toFixed(1)} KB`;
    onExportSummary(summary);
    setStatus(en ? 'SVG export completed.' : 'Exportação SVG concluída.');
    onClose();
  };

  const handlePng = async () => {
    if (pngSizeError) return;
    setBusy(true);
    try {
      setStatus(en ? `Rendering PNG ${pngDpi} DPI via OffscreenCanvas…` : `Renderizando PNG ${pngDpi} DPI via OffscreenCanvas…`);
      const report = await exportScenePng(doc, svgAssets, pngDpi, {
        transparentBackground: transparent,
        includeAnnotations,
        ...(usingCustomPng ? { targetWidthPx: targetW, targetHeightPx: targetH } : {})
      });
      downloadPngBlob(
        report.blob,
        `${doc.document.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'scifig'}-${usingCustomPng ? `${report.widthPx}x${report.heightPx}` : `${pngDpi}dpi`}.png`
      );
      const summary = `PNG ${usingCustomPng ? 'custom' : `${pngDpi} DPI`}: ${report.widthPx}×${report.heightPx} px | transparent=${transparent}`;
      onExportSummary(summary);
      setStatus(en ? `PNG ${pngDpi} DPI export completed.` : `Exportação PNG ${pngDpi} DPI concluída.`);
      onClose();
    } catch (err) {
      setStatus(en ? `PNG export error: ${String(err)}` : `Erro na exportação PNG: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleTiff = async () => {
    setBusy(true);
    try {
      setStatus(locale === 'en' ? `Encoding TIFF ${tiffDpi} DPI…` : `Codificando TIFF ${tiffDpi} DPI…`);
      const report = await exportSceneTiff(doc, svgAssets, tiffDpi, { includeAnnotations });
      const base = doc.document.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'scifig';
      downloadGenericBlob(report.blob, `${base}-${tiffDpi}dpi.tiff`);
      onExportSummary(`TIFF ${tiffDpi} DPI: ${report.widthPx}×${report.heightPx} px (${(report.blob.size / (1024 * 1024)).toFixed(1)} MB)`);
      setStatus(locale === 'en' ? `TIFF ${tiffDpi} DPI exported.` : `TIFF ${tiffDpi} DPI exportado.`);
      onClose();
    } catch (err) {
      setStatus(`Erro TIFF: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleEps = async () => {
    setBusy(true);
    try {
      setStatus(locale === 'en' ? `Generating EPS (${epsColorMode.toUpperCase()})…` : `Gerando EPS (${epsColorMode.toUpperCase()})…`);
      const report = await exportSceneEps(doc, svgAssets, 300, epsColorMode, { includeAnnotations });
      const base = doc.document.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'scifig';
      downloadGenericBlob(report.blob, `${base}-${epsColorMode}.eps`);
      onExportSummary(`EPS (${epsColorMode.toUpperCase()}): ${report.widthPx}×${report.heightPx} px (300 DPI)`);
      setStatus(locale === 'en' ? `EPS (${epsColorMode.toUpperCase()}) exported.` : `EPS (${epsColorMode.toUpperCase()}) exportado.`);
      onClose();
    } catch (err) {
      setStatus(`Erro EPS: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePdf = () => {
    try {
      exportScenePdfVector(doc, svgAssets, {
        transparentBackground: transparent,
        includeAnnotations
      });
      const summary = en
        ? `Vector PDF opened for saving (${doc.document.width}×${doc.document.height} ${doc.document.unit}, sRGB).`
        : `PDF vetorial aberto para salvar (${doc.document.width}×${doc.document.height} ${doc.document.unit}, sRGB).`;
      onExportSummary(summary);
      setStatus(en ? 'Vector PDF export started.' : 'Exportação PDF iniciada.');
      onClose();
    } catch (err) {
      setStatus(en ? `PDF export error: ${String(err)}` : `Erro ao exportar PDF: ${String(err)}`);
    }
  };

  const handleScifig = () => {
    downloadScifigFile(doc);
    const summary = en
      ? `Native file "${doc.document.title}.scifig" saved.`
      : `Arquivo nativo "${doc.document.title}.scifig" salvo.`;
    onExportSummary(summary);
    setStatus(en ? '.scifig project downloaded.' : 'Projeto .scifig baixado.');
    onClose();
  };

  const handleCopySvg = async () => {
    try {
      const report = buildSceneSvgReport(doc, svgAssets, {
        transparentBackground: transparent,
        includeAnnotations
      });
      await navigator.clipboard.writeText(report.svg);
      setCopiedAsset('svg');
      setStatus(locale === 'en' ? 'SVG copied to clipboard.' : 'SVG copiado para a área de transferência.');
      setTimeout(() => setCopiedAsset(null), 1800);
    } catch {
      setStatus(locale === 'en' ? 'Could not copy SVG.' : 'Não foi possível copiar o SVG.');
    }
  };

  const handleCopyPng = async () => {
    setBusy(true);
    try {
      const report = await exportScenePng(doc, svgAssets, 300, {
        transparentBackground: transparent,
        includeAnnotations,
        ...(usingCustomPng ? { targetWidthPx: targetW, targetHeightPx: targetH } : {})
      });
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('ClipboardItem unsupported');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': report.blob })]);
      setCopiedAsset('png');
      setStatus(
        locale === 'en'
          ? 'PNG (300 DPI) copied — paste into Word/PowerPoint!'
          : 'PNG (300 DPI) copiado — cole direto no Word/PowerPoint!'
      );
      setTimeout(() => setCopiedAsset(null), 1800);
    } catch {
      setStatus(
        locale === 'en'
          ? 'Browser blocked image copy; use Download PNG.'
          : 'Navegador bloqueou cópia de imagem; use Baixar PNG.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedCredits);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus('Não foi possível copiar para a área de transferência.');
    }
  };

  const handleDownloadCredits = () => {
    const ext = selectedStyleMeta?.fileExt ?? 'txt';
    const base = doc.document.title.toLowerCase().replace(/[^a-z0-9-_]+/gi, '-') || 'scirender';
    const blob = new Blob([formattedCredits], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${base}-creditos-${citationStyle}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Citações exportadas (${selectedStyleMeta?.label ?? citationStyle}).`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-dialog-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_24px_60px_rgba(15,23,42,0.22)]"
      >
        <div className="sf-modal-header">
          <div className="min-w-0">
            <h2 id="export-dialog-title" className="truncate text-[14px] font-semibold text-slate-950 sm:text-base">
              {t('export.title')}
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums sm:text-xs">
              {doc.document.width} × {doc.document.height} {doc.document.unit} · {doc.nodeOrder.length} {t('export.elements')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="sf-focus flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="sf-modal-body sf-scroll space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-5">
          {/* Live Export Preview */}
          {previewSrc && (
            <div
              className="flex h-32 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 p-2"
              style={
                transparent
                  ? {
                      backgroundImage:
                        'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
                      backgroundSize: '14px 14px',
                      backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
                      backgroundColor: '#f8fafc'
                    }
                  : { backgroundColor: '#f8fafc' }
              }
            >
              <img
                src={previewSrc}
                alt={en ? 'Live export preview' : 'Prévia ao vivo da exportação'}
                width={320}
                height={120}
                className="max-h-full max-w-full rounded-sm object-contain shadow-xs"
              />
            </div>
          )}

          {/* Shared Options */}
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800">
              <span>{t('export.transparent')}</span>
              <input
                type="checkbox"
                checked={transparent}
                onChange={(e) => setTransparent(e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
            </label>
            {(doc.annotations ?? []).length > 0 && (
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                <span>
                  {locale === 'en'
                    ? `Include review note pins (${(doc.annotations ?? []).length})`
                    : `Incluir pinos de revisão (${(doc.annotations ?? []).length})`}
                </span>
                <input
                  type="checkbox"
                  checked={includeAnnotations}
                  onChange={(e) => setIncludeAnnotations(e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
              </label>
            )}
          </div>

          {/* Formats Grid */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleSvg}
              className="sf-focus flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-teal-500 hover:bg-teal-50/40"
            >
              <FileCode2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span className="mt-2 text-sm font-semibold text-slate-900">{t('export.svgTitle')}</span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                {t('export.svgDesc')}
              </span>
            </button>

            <button
              type="button"
              onClick={handlePdf}
              className="sf-focus flex flex-col items-start rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-teal-500 hover:bg-teal-50/40"
            >
              <FileText className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span className="mt-2 text-sm font-semibold text-slate-900">{t('export.pdfTitle')}</span>
              <span className="mt-0.5 text-[11px] text-slate-500">
                {t('export.pdfDesc')} ({doc.document.width}×{doc.document.height} {doc.document.unit})
              </span>
            </button>

            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <span className="text-sm font-semibold text-slate-900">{t('export.pngTitle')}</span>
                </div>
                <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] tabular-nums">
                  {([150, 300, 600] as const).map((dpi) => (
                    <button
                      key={dpi}
                      type="button"
                      onClick={() => {
                        setPngDpi(dpi);
                        if (pngSizePreset === 'custom') return;
                        setPngSizePreset('page');
                      }}
                      className={`sf-focus rounded-md px-2 py-0.5 font-medium transition-colors ${
                        !usingCustomPng && pngDpi === dpi ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {dpi} DPI
                    </button>
                  ))}
                </div>
              </div>

              {/* PNG page size presets & custom resize */}
              <div className="mt-2.5 space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5">
                <div className="flex flex-wrap gap-1">
                  {PNG_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPngPreset(p.id)}
                      className={`sf-focus rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                        pngSizePreset === p.id
                          ? 'border-teal-500 bg-teal-600 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300 hover:text-teal-900'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <label className="flex items-center gap-1 text-slate-600">
                    <span>{en ? 'W' : 'L'}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={usingCustomPng ? customPngWInput : String(pageTargetW)}
                      onChange={(e) => handleCustomPngW(e.target.value)}
                      aria-label={en ? 'PNG width in pixels' : 'Largura do PNG em pixels'}
                      placeholder="1080"
                      className={`sf-focus h-7 w-20 rounded-md border bg-white px-2 text-right font-medium text-slate-900 tabular-nums ${
                        pngSizeError ? 'border-amber-400' : 'border-slate-200'
                      }`}
                    />
                  </label>
                  <button
                    type="button"
                    aria-pressed={lockPngAspect}
                    onClick={() => {
                      setLockPngAspect((v) => {
                        const next = !v;
                        if (next && Number.isFinite(targetH) && targetH > 0 && Number.isFinite(targetW) && targetW > 0) {
                          setLockedAspectRatio(targetW / targetH);
                        }
                        return next;
                      });
                    }}
                    title={
                      lockPngAspect
                        ? en ? 'Aspect ratio locked' : 'Proporção travada'
                        : en ? 'Aspect ratio unlocked' : 'Proporção livre'
                    }
                    className={`sf-focus flex h-7 w-7 items-center justify-center rounded-md border ${
                      lockPngAspect
                        ? 'border-teal-300 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-500'
                    }`}
                  >
                    {lockPngAspect ? <Lock className="h-3 w-3" aria-hidden="true" /> : <Unlock className="h-3 w-3" aria-hidden="true" />}
                  </button>
                  <label className="flex items-center gap-1 text-slate-600">
                    <span>{en ? 'H' : 'A'}</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={usingCustomPng ? customPngHInput : String(pageTargetH)}
                      onChange={(e) => handleCustomPngH(e.target.value)}
                      aria-label={en ? 'PNG height in pixels' : 'Altura do PNG em pixels'}
                      placeholder="1080"
                      className={`sf-focus h-7 w-20 rounded-md border bg-white px-2 text-right font-medium text-slate-900 tabular-nums ${
                        pngSizeError ? 'border-amber-400' : 'border-slate-200'
                      }`}
                    />
                  </label>
                  <span className="text-[10px] text-slate-500">px</span>
                  {usingCustomPng && !pngSizeError && (
                    <span className="ml-auto text-[10px] text-teal-800">
                      {en ? 'Fits proportionally (no distortion)' : 'Ajusta sem distorcer'}
                    </span>
                  )}
                </div>
                {pngSizeError && (
                  <p role="alert" className="text-[10.5px] font-medium text-amber-800">
                    {pngSizeError}
                  </p>
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {pngSizeError ? (
                    <span className="text-amber-800">{en ? 'Invalid size' : 'Tamanho inválido'}</span>
                  ) : (
                    <>
                      {t('export.realOutput')} <b>{targetW} × {targetH} px</b> (OffscreenCanvas)
                    </>
                  )}
                </span>
                <button
                  type="button"
                  disabled={busy || Boolean(pngSizeError)}
                  onClick={() => void handlePng()}
                  className="sf-focus flex items-center gap-1.5 rounded-lg bg-[#0b6e66] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#085952] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {busy
                      ? t('export.generating')
                      : `${t('export.downloadPng')} ${usingCustomPng && !pngSizeError ? `${targetW}×${targetH}` : pngDpi}`}
                  </span>
                </button>
              </div>
            </div>

            {/* Editorial TIFF 300 / 600 DPI */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">TIFF 6.0</span>
                <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] tabular-nums">
                  {([300, 600] as const).map((dpi) => (
                    <button
                      key={dpi}
                      type="button"
                      onClick={() => setTiffDpi(dpi)}
                      className={`sf-focus rounded-md px-1.5 py-0.5 font-medium ${
                        tiffDpi === dpi ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {dpi} DPI
                    </button>
                  ))}
                </div>
              </div>
              <span className="mt-1 text-[10px] text-slate-500">
                {locale === 'en' ? 'RGB uncompressed with DPI tags (Nature/Elsevier)' : 'RGB sem perdas com metadados DPI (periódicos)'}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleTiff()}
                className="sf-focus mt-2.5 flex items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{locale === 'en' ? `Download TIFF ${tiffDpi}` : `Baixar TIFF ${tiffDpi}`}</span>
              </button>
            </div>

            {/* Editorial EPS (CMYK / RGB) */}
            <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">EPS</span>
                <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                  {(['cmyk', 'rgb'] as const).map((cm) => (
                    <button
                      key={cm}
                      type="button"
                      onClick={() => setEpsColorMode(cm)}
                      className={`sf-focus rounded-md px-1.5 py-0.5 font-medium uppercase ${
                        epsColorMode === cm ? 'bg-white text-teal-800 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {cm}
                    </button>
                  ))}
                </div>
              </div>
              <span className="mt-1 text-[10px] text-slate-500">
                {locale === 'en' ? 'PostScript Level 3 (300 DPI) for print/LaTeX' : 'PostScript Level 3 (300 DPI) p/ gráfica e LaTeX'}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleEps()}
                className="sf-focus mt-2.5 flex items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{locale === 'en' ? `Download EPS (${epsColorMode.toUpperCase()})` : `Baixar EPS (${epsColorMode.toUpperCase()})`}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCopyPng()}
              className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-300 bg-teal-50/70 px-3 py-2 text-xs font-medium text-teal-900 transition-colors hover:bg-teal-100 disabled:opacity-50"
            >
              {copiedAsset === 'png' ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{copiedAsset === 'png' ? (locale === 'en' ? 'PNG Copied!' : 'PNG Copiado!') : locale === 'en' ? 'Copy PNG (300 DPI)' : 'Copiar PNG (300 DPI)'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleCopySvg()}
              className="sf-focus flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-teal-400 hover:bg-teal-50/40"
            >
              {copiedAsset === 'svg' ? <Check className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{copiedAsset === 'svg' ? (locale === 'en' ? 'SVG Copied!' : 'SVG Copiado!') : locale === 'en' ? 'Copy SVG code' : 'Copiar código SVG'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleScifig}
            className="sf-focus flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100"
          >
            <span className="flex items-center gap-2">
              <FileJson className="h-4 w-4 text-slate-600" aria-hidden="true" />
              {t('export.saveScifig')}
            </span>
            <span className="text-[10px] text-slate-500">JSON v1</span>
          </button>

          {/* Share via link: short Cloudflare KV link + private serverless (#fig=) fallback */}
          <div className="space-y-2 rounded-xl border border-teal-200/80 bg-teal-50/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-teal-950">
                <Link2 className="h-3.5 w-3.5 text-teal-700" aria-hidden="true" />
                {en ? 'Share via link' : 'Compartilhar por link'}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={shareBusy !== null}
                  onClick={() => {
                    setShareBusy('short');
                    void createShortShareUrl(doc, svgAssets)
                      .then(async (res) => {
                        if (!res.ok) {
                          setShareState({
                            url: '',
                            mode: 'short',
                            copied: false,
                            error: res.error
                          });
                          setStatus(res.error);
                          return;
                        }
                        let copiedOk = false;
                        try {
                          await Promise.race([
                            navigator.clipboard.writeText(res.url).then(() => {
                              copiedOk = true;
                            }),
                            new Promise<void>((resolve) => setTimeout(resolve, 600))
                          ]);
                        } catch {
                          copiedOk = false;
                        }
                        setShareState({
                          url: res.url,
                          mode: 'short',
                          expiresInDays: res.expiresInDays,
                          embeddedAssetsCount: res.embeddedAssetsCount,
                          omittedAssetsCount: res.omittedAssets.length,
                          copied: copiedOk
                        });
                        setStatus(
                          copiedOk
                            ? en
                              ? `Short link copied (${res.url.length} chars, expires in ${res.expiresInDays}d).`
                              : `Link curto copiado (${res.url.length} chars, expira em ${res.expiresInDays} dias).`
                            : en
                            ? 'Short link created. Copy below.'
                            : 'Link curto criado. Copie abaixo.'
                        );
                      })
                      .finally(() => setShareBusy(null));
                  }}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg bg-[#0b6e66] px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-[#085952] disabled:opacity-50"
                >
                  {shareState?.mode === 'short' && shareState.copied ? <Check className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
                  <span>
                    {shareBusy === 'short'
                      ? en ? 'Creating...' : 'Gerando...'
                      : shareState?.mode === 'short' && shareState.copied
                      ? en ? 'Copied!' : 'Copiado!'
                      : en ? 'Short link' : 'Link curto'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={shareBusy !== null}
                  onClick={() => {
                    setShareBusy('hash');
                    void buildShareUrl(doc, svgAssets)
                      .then(async (res) => {
                        let copiedOk = false;
                        try {
                          await Promise.race([
                            navigator.clipboard.writeText(res.url).then(() => {
                              copiedOk = true;
                            }),
                            new Promise<void>((resolve) => setTimeout(resolve, 600))
                          ]);
                        } catch {
                          copiedOk = false;
                        }
                        setShareState({
                          url: res.url,
                          mode: 'hash',
                          ratioPct: res.ratioPct,
                          tooLong: res.tooLong,
                          embeddedAssetsCount: res.embeddedAssetsCount,
                          omittedAssetsCount: res.omittedAssets.length,
                          copied: copiedOk
                        });
                        setStatus(
                          copiedOk
                            ? en
                              ? `Private link copied (${res.url.length} chars, -${res.ratioPct}%).`
                              : `Link privado copiado (${res.url.length} chars, -${res.ratioPct}%).`
                            : en
                            ? 'Private link generated. Select and copy below.'
                            : 'Link privado gerado. Copie o endereço abaixo.'
                        );
                      })
                      .catch(() => {
                        setStatus(en ? 'Could not generate share link.' : 'Não foi possível gerar o link.');
                      })
                      .finally(() => setShareBusy(null));
                  }}
                  className="sf-focus inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-white px-2 py-1 text-[10px] font-semibold text-teal-900 hover:bg-teal-50 disabled:opacity-50"
                >
                  {shareState?.mode === 'hash' && shareState.copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>
                    {shareBusy === 'hash'
                      ? en ? 'Compressing...' : 'Compactando...'
                      : en ? 'Private (#fig=)' : 'Privado (#fig=)'}
                  </span>
                </button>
              </div>
            </div>
            <p className="text-[10px] leading-snug text-teal-900/80">
              {en
                ? 'Short link saves the figure for 90 days (/s/…). Private (#fig=) keeps everything inside the URL (zero server).'
                : 'Link curto salva a figura por 90 dias (/s/…). Privado (#fig=) mantém tudo na URL (zero servidor).'}
            </p>
            {shareState?.error && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-900">
                {shareState.error}
              </div>
            )}
            {shareState && shareState.url && (
              <div className="space-y-1">
                <input
                  type="text"
                  readOnly
                  value={shareState.url}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={en ? 'Shareable figure URL' : 'URL compartilhável da figura'}
                  className="sf-focus w-full rounded-md border border-teal-200 bg-white px-2 py-1 font-mono text-[10px] text-slate-700"
                />
                <div className="flex items-center justify-between text-[9.5px] text-teal-800">
                  <span>
                    {shareState.mode === 'short'
                      ? en
                        ? `${shareState.url.length} chars · expires in ${shareState.expiresInDays ?? 90}d`
                        : `${shareState.url.length} chars · expira em ${shareState.expiresInDays ?? 90} dias`
                      : `${shareState.url.length.toLocaleString()} chars · -${shareState.ratioPct ?? 0}%`}
                  </span>
                  {shareState.tooLong && (
                    <span className="font-semibold text-amber-700">
                      {en ? 'Large link — prefer Short link or .scifig' : 'Link grande — prefira Link curto ou .scifig'}
                    </span>
                  )}
                </div>
                {(shareState.omittedAssetsCount ?? 0) > 0 && (
                  <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] text-amber-900">
                    {en
                      ? `${shareState.omittedAssetsCount} large asset(s) were omitted from the link (catalog icons re-download automatically; for large pasted images use Short link or .scifig).`
                      : `${shareState.omittedAssetsCount} ativo(s) grande(s) ficaram fora do link (ícones do catálogo recarregam sozinhos; para imagens coladas grandes use Link curto ou .scifig).`}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Auto-generated Credits & Citations */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                {t('export.creditsTitle')} ({credits.entries.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="sf-focus flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copied ? <Check className="h-2.5 w-2.5 text-teal-700" /> : <Copy className="h-2.5 w-2.5" />}
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCredits}
                  className="sf-focus flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-800 hover:bg-teal-100"
                >
                  <Download className="h-2.5 w-2.5" />
                  .{selectedStyleMeta?.fileExt ?? 'txt'}
                </button>
              </div>
            </div>

            <select
              aria-label={t('export.citationFormat')}
              value={citationStyle}
              onChange={(e) => setCitationStyle(e.target.value as CitationStyle)}
              className="sf-focus w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:border-teal-400"
            >
              {(['Legenda pronta', 'Normas acadêmicas', 'Gerenciadores & Texto'] as const).map((group) => {
                const groupLabel =
                  locale === 'en'
                    ? group === 'Legenda pronta'
                      ? 'Ready-to-use legend'
                      : group === 'Normas acadêmicas'
                      ? 'Academic styles'
                      : 'Managers & Text'
                    : group;
                return (
                  <optgroup key={group} label={groupLabel}>
                    {CITATION_STYLES.filter((s) => s.group === group).map((s) => {
                      const optLabel =
                        locale === 'en'
                          ? s.id === 'legend-pt'
                            ? 'Figure legend (PT)'
                            : s.id === 'apa'
                            ? 'APA 7th ed.'
                            : s.id === 'acs'
                            ? 'ACS (Chemistry)'
                            : s.id === 'chicago'
                            ? 'Chicago (Author-Date)'
                            : s.id === 'mla'
                            ? 'MLA 9th ed.'
                            : s.id === 'plain'
                            ? 'Plain text'
                            : s.label
                          : s.label;
                      return (
                        <option key={s.id} value={s.id}>
                          {optLabel}
                        </option>
                      );
                    })}
                  </optgroup>
                );
              })}
            </select>

            {shareAlikeWarnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-snug text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                <span>
                  {t('export.saWarningPrefix')} <b>{shareAlikeWarnings.length}</b> {t('export.saWarningSuffix')}
                </span>
              </div>
            )}

            <pre className="sf-scroll max-h-28 overflow-y-auto whitespace-pre-wrap rounded bg-white p-2 text-[10px] leading-relaxed text-slate-600 ring-1 ring-slate-200/70">
              {formattedCredits}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
