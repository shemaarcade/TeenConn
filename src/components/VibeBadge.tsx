import React from 'react';
import { Award, Crown, Gem, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { getVibeTier } from '../lib/vibeTiers';

export function VibeBadge({
  vibeScore = 0,
  isVerified = false,
  size = 15,
  showLabel = false,
}: {
  vibeScore?: number;
  isVerified?: boolean;
  size?: number;
  showLabel?: boolean;
}) {
  const tier = getVibeTier(vibeScore);
  if (tier.id === 'starter' && !isVerified) return null;

  const iconProps = { style: { width: size, height: size, color: tier.id === 'starter' ? '#a3e635' : tier.color } };

  let IconNode: React.ReactNode = <ShieldCheck {...iconProps} />;
  let label = 'Verified';

  switch (tier.id) {
    case 'gold':
      IconNode = <Crown {...iconProps} className="fill-yellow-400/25 drop-shadow-[0_0_6px_rgba(250,204,21,0.75)]" />;
      label = 'Gold 10M';
      break;
    case 'platinum':
      IconNode = <Sparkles {...iconProps} className="drop-shadow-[0_0_6px_rgba(232,121,249,0.7)]" />;
      label = 'Platinum 1M';
      break;
    case 'diamond':
      IconNode = <Gem {...iconProps} className="fill-sky-400/25 drop-shadow-[0_0_6px_rgba(56,189,248,0.75)]" />;
      label = 'Diamond 100K';
      break;
    case 'emerald':
      IconNode = <Star {...iconProps} className="fill-emerald-400/25" />;
      label = 'Emerald 50K';
      break;
    case 'silver':
      IconNode = <Award {...iconProps} />;
      label = 'Silver 10K';
      break;
    case 'bronze':
      IconNode = <Award {...iconProps} />;
      label = 'Bronze 1K';
      break;
    default:
      IconNode = <ShieldCheck {...iconProps} />;
      label = 'Verified';
      break;
  }

  return (
    <span
      className={`inline-flex items-center gap-1 shrink-0 ${
        showLabel ? 'px-2 py-0.5 rounded-full bg-black/40 border border-white/15 text-[10px] font-extrabold' : ''
      }`}
      title={`${label} badge (${vibeScore.toLocaleString()} vibeScore)`}
      style={showLabel ? { color: tier.id === 'starter' ? '#a3e635' : tier.color } : undefined}
    >
      {IconNode}
      {showLabel && <span>{label}</span>}
    </span>
  );
}
