import React, { useId } from 'react';

export function BrandLogoMark({
  size = 36,
  className = '',
  variant = 'pink',
}: {
  size?: number;
  className?: string;
  variant?: 'pink' | 'glass';
}) {
  const uid = useId().replace(/:/g, '');
  const bgId = `bm-bg-${uid}`;
  const roofId = `bm-roof-${uid}`;
  const waveId = `bm-wave-${uid}`;
  const sparkId = `bm-spark-${uid}`;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl animate-logo-float ${className}`}
      style={{
        width: size,
        height: size,
        boxShadow:
          variant === 'glass'
            ? '0 4px 18px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.32)'
            : '0 4px 14px -4px rgba(157, 23, 77, 0.55), inset 0 1px 0 rgba(255,255,255,0.28)',
      }}
      aria-hidden="true"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {variant === 'glass' ? (
            <linearGradient id={bgId} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="rgba(255,255,255,0.28)" />
              <stop offset="100%" stopColor="rgba(157,23,77,0.45)" />
            </linearGradient>
          ) : (
            <linearGradient id={bgId} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ec4899" />
              <stop offset="52%" stopColor="#be185d" />
              <stop offset="100%" stopColor="#701a42" />
            </linearGradient>
          )}
          <linearGradient id={roofId} x1="12" y1="12" x2="36" y2="22" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#fce7f3" />
          </linearGradient>
          <linearGradient id={waveId} x1="8" y1="35" x2="40" y2="39" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fbcfe8" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f9a8d4" stopOpacity="0.9" />
          </linearGradient>
          <radialGradient id={sparkId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff7ed" />
            <stop offset="100%" stopColor="#f9a8d4" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Rounded Emblem Surface */}
        <rect width="48" height="48" rx="12" fill={`url(#${bgId})`} />
        <rect
          x="1"
          y="1"
          width="46"
          height="46"
          rx="11"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1"
        />

        {/* Ambient sunrise glow behind BPKAD roof */}
        <circle
          cx="24"
          cy="17"
          r="9"
          fill={`url(#${sparkId})`}
          className="animate-logo-glow"
        />

        {/* Stylized Mamuju Government Building Roof (Pillar of Governance) */}
        <path
          d="M11 21.5L24 12.5L37 21.5H11Z"
          fill={`url(#${roofId})`}
        />
        {/* Clean Roof Trim Line */}
        <path
          d="M13 23.2H35"
          stroke="#fbcfe8"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Three Balanced Columns (PMD · Kaban · PPTK) */}
        <rect x="15.5" y="25" width="3.2" height="8" rx="1.2" fill="#ffffff" />
        <rect x="22.4" y="25" width="3.2" height="8" rx="1.2" fill="#fdf2f8" />
        <rect x="29.3" y="25" width="3.2" height="8" rx="1.2" fill="#ffffff" />

        {/* Flowing Mamuju Coastal Wave (Disbursement Stream) */}
        <g className="animate-logo-wave">
          <path
            d="M8.5 36.2C13 33.8 18 38.6 24 36.2C30 33.8 35 38.6 39.5 36.2"
            stroke={`url(#${waveId})`}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M12 40C16 38.2 20 41.4 24 40C28 38.6 32 41.4 36 40"
            stroke="rgba(255,255,255,0.55)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>

        {/* Subtle verified emblem dot on ridge */}
        <circle cx="24" cy="10.2" r="1.6" fill="#ffffff" />
      </svg>

      {/* Passing Specular Sheen */}
      <div
        className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-logo-sheen"
      />
    </div>
  );
}

export function BrandLogoLockup({
  size = 38,
  theme = 'dark',
}: {
  size?: number;
  theme?: 'dark' | 'light';
}) {
  const isLight = theme === 'light';
  return (
    <div className="flex items-center gap-3 min-w-0">
      <BrandLogoMark
        size={size}
        variant={isLight ? 'glass' : 'pink'}
      />
      <div className="min-w-0 leading-tight">
        <p
          className={`truncate font-display text-sm font-extrabold tracking-tight ${
            isLight ? 'text-white' : 'text-[#361f29]'
          }`}
        >
          Pencairan Desa
        </p>
        <p
          className={`truncate text-[11px] font-medium ${
            isLight ? 'text-pink-100/90' : 'text-[#8c5a70]'
          }`}
        >
          BPKAD Kab. Mamuju
        </p>
      </div>
    </div>
  );
}
