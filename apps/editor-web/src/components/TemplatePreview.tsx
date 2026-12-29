import { useMemo } from 'react';
import { serializeSceneToSvg, type SceneGraph } from '@scifig/editor-core';

const svgDataUrlCache = new Map<string, string>();

interface TemplatePreviewProps {
  templateId: string;
  buildDoc: () => SceneGraph;
  alt: string;
  className?: string;
}

/**
 * Generates and caches a crisp, isolated vector SVG preview thumbnail
 * directly from a real `SceneGraph` template definition (zero network requests,
 * zero ID collisions because each preview renders inside an `<img>` data URI).
 */
export function TemplatePreview({ templateId, buildDoc, alt, className = '' }: TemplatePreviewProps) {
  const src = useMemo(() => {
    const cached = svgDataUrlCache.get(templateId);
    if (cached) return cached;
    try {
      const doc = buildDoc();
      const svg = serializeSceneToSvg(doc, {}, {
        includeBackground: true,
        includePanels: true,
        includeMetadata: false,
        includeAnnotations: false
      });
      const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      svgDataUrlCache.set(templateId, uri);
      return uri;
    } catch {
      return '';
    }
  }, [templateId, buildDoc]);

  if (!src) {
    return (
      <div
        className={`flex h-20 w-full items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[10px] text-slate-400 ${className}`}
      >
        SVG
      </div>
    );
  }

  return (
    <div className={`overflow-hidden rounded-lg border border-slate-200/90 bg-white p-1 ${className}`}>
      <img
        src={src}
        alt={alt}
        width={240}
        height={140}
        loading="lazy"
        className="block h-full w-full object-contain"
      />
    </div>
  );
}
