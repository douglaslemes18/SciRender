interface SciRenderLogoProps {
  size?: number;
  className?: string;
}

/**
 * Consistent SciRender brand mark:
 * Teal-to-deep-emerald rounded tile combining a scientific benzene hexagon,
 * precision orbital arc, and glowing vector anchor node.
 */
export function SciRenderLogo({ size = 24, className = '' }: SciRenderLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id="scirender-bg" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0f766e" />
          <stop offset="100%" stopColor="#064e4b" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#scirender-bg)" />
      {/* Precision orbital arc */}
      <ellipse
        cx="16"
        cy="16"
        rx="11"
        ry="4.8"
        stroke="#5eead4"
        strokeWidth="1.5"
        strokeOpacity="0.85"
        transform="rotate(-30 16 16)"
      />
      {/* Molecular hexagon core */}
      <polygon
        points="16,8.2 22.8,12.1 22.8,19.9 16,23.8 9.2,19.9 9.2,12.1"
        stroke="#ffffff"
        strokeWidth="1.8"
        strokeLinejoin="round"
        fill="#0b6e66"
        fillOpacity="0.5"
      />
      {/* Inner anchor vertices (vector render motif) */}
      <circle cx="16" cy="16" r="2.6" fill="#ffffff" />
      <circle cx="22.8" cy="12.1" r="1.7" fill="#99f6e4" />
      <circle cx="9.2" cy="19.9" r="1.7" fill="#99f6e4" />
    </svg>
  );
}

export function SciRenderWordmark({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const cls =
    size === 'md'
      ? 'text-[23px] leading-none tracking-[-0.035em]'
      : 'text-[19px] leading-none tracking-[-0.03em]';
  return (
    <span
      className={`${cls} font-bold text-slate-950 select-none`}
      style={{ fontFamily: "'Space Grotesk', 'Segoe UI', system-ui, sans-serif" }}
      translate="no"
    >
      Sci<span className="sf-wordmark-accent font-semibold text-[#0b6e66]">Render</span>
    </span>
  );
}
