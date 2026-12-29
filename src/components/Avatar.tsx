import { useState } from 'react';
import { safeUrl } from '../lib/utils';
import { getVibeTier } from '../lib/vibeTiers';

export function Avatar({
  src,
  photoUrl,
  name,
  size = 40,
  ring = false,
  vibeScore = 0,
  isOnline = false,
  showBirthdayHat = false,
  className = '',
}: {
  src?: string;
  photoUrl?: string;
  name: string;
  size?: number;
  ring?: boolean;
  vibeScore?: number;
  isOnline?: boolean;
  showBirthdayHat?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const url = safeUrl(photoUrl || src);
  const initials = (name || 'TC')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const tier = getVibeTier(vibeScore);
  const isDiamondCube = tier.shape === 'diamond_cube';
  const isRounded = tier.shape === 'rounded';

  const hatNode = showBirthdayHat ? (
    <span
      className="absolute -top-3.5 -left-1 pointer-events-none tc-hat-bob drop-shadow-md z-10"
      style={{ fontSize: Math.max(16, Math.round(size * 0.44)), lineHeight: 1 }}
      title="Happy Birthday!"
      aria-label="Birthday hat"
    >
      🥳
    </span>
  ) : null;

  const outerRadius = isDiamondCube ? 'rounded-xl' : isRounded ? 'rounded-2xl' : 'rounded-full';
  const innerRadius = isDiamondCube ? 'rounded-[10px]' : isRounded ? 'rounded-[14px]' : 'rounded-full';
  const ringStyle = ring
    ? {
        boxShadow: `0 0 0 2px ${tier.id === 'starter' ? 'var(--tc-accent)' : tier.color}`,
      }
    : undefined;

  const mediaNode =
    url && !failed ? (
      <img
        src={url}
        alt={name}
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ width: size, height: size }}
        className={`object-cover bg-[var(--tc-surface-muted)] ${innerRadius} ${
          isDiamondCube ? '-rotate-45 scale-[1.35]' : ''
        }`}
      />
    ) : (
      <div
        style={{ width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) }}
        className={`flex items-center justify-center font-display font-semibold bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] select-none ${innerRadius} ${
          isDiamondCube ? '-rotate-45' : ''
        }`}
        aria-label={name}
      >
        {initials || 'TC'}
      </div>
    );

  if (isDiamondCube) {
    const innerSize = Math.round(size * 0.8);
    return (
      <div
        style={{ width: size, height: size }}
        className={`relative shrink-0 flex items-center justify-center ${className}`}
      >
        {hatNode}
        <div
          style={{
            width: innerSize,
            height: innerSize,
            boxShadow: `0 0 0 2.5px ${tier.color}, 0 0 12px ${tier.color}66`,
          }}
          className={`rotate-45 overflow-hidden bg-[var(--tc-surface)] flex items-center justify-center ${outerRadius}`}
        >
          {mediaNode}
        </div>
        {isOnline && (
          <span
            className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[var(--tc-accent)] border-2 border-[var(--tc-canvas)] shadow"
            title="Active now"
          />
        )}
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative shrink-0 ${className}`}
    >
      {hatNode}
      <div
        style={ringStyle}
        className={`w-full h-full overflow-hidden ${outerRadius}`}
      >
        {mediaNode}
      </div>
      {isOnline && (
        <span
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--tc-accent)] border-2 border-[var(--tc-canvas)] shadow"
          title="Active now"
        />
      )}
    </div>
  );
}
