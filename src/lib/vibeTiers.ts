export interface VibeTier {
  id: 'starter' | 'bronze' | 'silver' | 'emerald' | 'diamond' | 'platinum' | 'gold';
  label: string;
  minScore: number;
  nextScore: number | null;
  color: string;
  gradient: string;
  shape: 'circle' | 'rounded' | 'diamond_cube';
  badgeText: string;
  description: string;
}

export const VIBE_TIERS: VibeTier[] = [
  {
    id: 'starter',
    label: 'Member',
    minScore: 0,
    nextScore: 1000,
    color: '#a3e635',
    gradient: 'linear-gradient(135deg, #1a2e05 0%, #3f6212 100%)',
    shape: 'circle',
    badgeText: '',
    description: 'Post, react, and connect to reach 1K vibeScore.',
  },
  {
    id: 'bronze',
    label: 'Bronze',
    minScore: 1000,
    nextScore: 10000,
    color: '#f59e0b',
    gradient: 'linear-gradient(135deg, #78350f 0%, #d97706 100%)',
    shape: 'circle',
    badgeText: '1K',
    description: 'Bronze creator card unlocked at 1K vibeScore.',
  },
  {
    id: 'silver',
    label: 'Silver',
    minScore: 10000,
    nextScore: 50000,
    color: '#cbd5e1',
    gradient: 'linear-gradient(135deg, #334155 0%, #94a3b8 100%)',
    shape: 'circle',
    badgeText: '10K',
    description: 'Silver card & badge unlocked at 10K vibeScore.',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    minScore: 50000,
    nextScore: 100000,
    color: '#10b981',
    gradient: 'linear-gradient(135deg, #064e3b 0%, #10b981 100%)',
    shape: 'rounded',
    badgeText: '50K',
    description: 'Emerald card & rounded frame unlocked at 50K.',
  },
  {
    id: 'diamond',
    label: 'Diamond',
    minScore: 100000,
    nextScore: 1000000,
    color: '#38bdf8',
    gradient: 'linear-gradient(135deg, #0c4a6e 0%, #38bdf8 55%, #bae6fd 100%)',
    shape: 'diamond_cube',
    badgeText: '100K',
    description: 'Diamond verified badge & crystal frame unlocked.',
  },
  {
    id: 'platinum',
    label: 'Platinum',
    minScore: 1000000,
    nextScore: 10000000,
    color: '#e879f9',
    gradient: 'linear-gradient(135deg, #4a044e 0%, #c084fc 50%, #e0f2fe 100%)',
    shape: 'diamond_cube',
    badgeText: '1M',
    description: 'Platinum elite card & luminous cube frame unlocked.',
  },
  {
    id: 'gold',
    label: 'Gold Crown',
    minScore: 10000000,
    nextScore: null,
    color: '#facc15',
    gradient: 'linear-gradient(135deg, #422006 0%, #ca8a04 45%, #fef08a 100%)',
    shape: 'diamond_cube',
    badgeText: '10M',
    description: 'Legend tier — Gold verification & diamond-cube avatar!',
  },
];

export function getVibeTier(score = 0): VibeTier {
  const s = Number(score) || 0;
  let current = VIBE_TIERS[0];
  for (const tier of VIBE_TIERS) {
    if (s >= tier.minScore) current = tier;
  }
  return current;
}

export function formatCompactScore(score = 0): string {
  const s = Number(score) || 0;
  if (s >= 1000000) return `${(s / 1000000).toFixed(s >= 10000000 ? 0 : 1)}M`;
  if (s >= 1000) return `${(s / 1000).toFixed(s >= 10000 ? 0 : 1)}K`;
  return String(s);
}
