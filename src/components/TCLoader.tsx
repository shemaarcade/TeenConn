import React from 'react';
import { safeUrl } from '../lib/utils';

export function TCLoader({
  label,
  fullScreen = false,
  size = 'md',
  logoUrl,
}: {
  label?: string;
  fullScreen?: boolean;
  size?: 'sm' | 'md' | 'lg';
  logoUrl?: string;
}) {
  const dim = size === 'sm' ? 42 : size === 'lg' ? 88 : 64;
  const innerDim = size === 'sm' ? 24 : size === 'lg' ? 48 : 36;
  const safeLogo = safeUrl(logoUrl);

  const body = (
    <div className="flex flex-col items-center justify-center gap-3.5 py-6 select-none" role="status" aria-live="polite">
      <div className="relative flex items-center justify-center" style={{ width: dim, height: dim }}>
        {/* Outer orbiting lime arc */}
        <svg
          className="absolute inset-0 tc-loader-orbit"
          viewBox="0 0 64 64"
          fill="none"
        >
          <circle
            cx="32"
            cy="32"
            r="29"
            stroke="rgba(163,230,53,0.16)"
            strokeWidth="3"
          />
          <path
            d="M32 3 A29 29 0 0 1 61 32"
            stroke="var(--tc-accent)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>

        {/* Inner counter-rotating subtle ring */}
        <svg
          className="absolute inset-1.5 tc-loader-orbit-rev opacity-70"
          viewBox="0 0 52 52"
          fill="none"
        >
          <path
            d="M26 48 A22 22 0 0 1 4 26"
            stroke="var(--tc-accent-bright)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="6 6"
          />
        </svg>

        {/* Pulsing TC monogram core */}
        <div
          className="tc-loader-core rounded-xl flex items-center justify-center overflow-hidden bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] font-display font-extrabold tracking-tight shadow-lg"
          style={{ width: innerDim, height: innerDim, fontSize: Math.round(innerDim * 0.48) }}
        >
          {safeLogo ? (
            <img src={safeLogo} alt="Logo" className="w-full h-full object-cover" />
          ) : (
            'TC'
          )}
        </div>
      </div>

      {/* Shimmering linear progress track */}
      <div className="w-28 h-1 rounded-full bg-[var(--tc-surface-muted)] overflow-hidden relative">
        <div className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-transparent via-[var(--tc-accent)] to-transparent tc-loader-shimmer" />
      </div>

      {label && (
        <span className="text-[11px] font-semibold tracking-wide text-[var(--tc-muted)]">
          {label}
        </span>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="min-h-screen bg-[var(--tc-canvas)] flex items-center justify-center">
        {body}
      </div>
    );
  }
  return body;
}
