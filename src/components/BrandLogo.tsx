import { safeUrl } from '../lib/utils';

export function BrandLogo({
  size = 32,
  showWordmark = true,
  appName = 'teenConn',
  logoUrl,
}: {
  size?: number;
  showWordmark?: boolean;
  appName?: string;
  logoUrl?: string;
}) {
  const customLogo = safeUrl(logoUrl);
  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      {customLogo ? (
        <img
          src={customLogo}
          alt={appName}
          width={size}
          height={size}
          className="rounded-xl object-cover shrink-0 border border-[var(--tc-border)]"
          style={{ width: size, height: size }}
        />
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 40 40"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="TC Logo"
          className="shrink-0"
        >
          <rect width="40" height="40" rx="11" fill="var(--tc-accent)" />
          <text
            x="50%"
            y="54%"
            dominantBaseline="middle"
            textAnchor="middle"
            fill="var(--tc-accent-ink)"
            fontFamily="'Bricolage Grotesque', system-ui, sans-serif"
            fontWeight="800"
            fontSize="19"
            letterSpacing="-0.8"
          >
            TC
          </text>
        </svg>
      )}
      {showWordmark && (
        <span className="font-display font-extrabold tracking-tight text-xl text-[var(--tc-ink)]">
          {appName}
        </span>
      )}
    </span>
  );
}
