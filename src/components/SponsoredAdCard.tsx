import React from 'react';
import { ExternalLink, Megaphone, X } from 'lucide-react';
import type { AdOrderItem } from '../types';
import { safeUrl } from '../lib/utils';

interface SponsoredAdCardProps {
  ad: AdOrderItem;
  variant?: 'card' | 'reel' | 'compact' | 'story';
  onDismiss?: () => void;
}

function isVideoAd(ad: AdOrderItem): boolean {
  if (ad.mediaType === 'video') return true;
  if (ad.mediaType === 'image') return false;
  return Boolean(ad.mediaUrl && /\.(mp4|webm|mov|m4v|ogg)(\?|$)/i.test(ad.mediaUrl));
}

export const SponsoredAdCard: React.FC<SponsoredAdCardProps> = ({
  ad,
  variant = 'card',
  onDismiss,
}) => {
  const href = safeUrl(ad.targetUrl);
  const media = safeUrl(ad.mediaUrl);
  const video = isVideoAd(ad);

  if (variant === 'story') {
    return (
      <div className="absolute inset-0 z-40 bg-zinc-950/95 backdrop-blur-md flex flex-col justify-between p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-[10px] font-extrabold uppercase tracking-wider">
            <Megaphone className="w-3 h-3" /> Sponsored
          </div>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition"
            >
              Skip Ad <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-4 my-4 min-h-0">
          {media && (
            <div className="w-full max-h-[55%] rounded-2xl overflow-hidden border border-white/15 bg-black flex items-center justify-center">
              {video ? (
                <video
                  src={media}
                  className="w-full max-h-full object-contain"
                  autoPlay
                  muted
                  loop
                  playsInline
                  controls
                />
              ) : (
                <img src={media} alt={ad.title} className="w-full max-h-full object-contain" />
              )}
            </div>
          )}

          <div className="text-center space-y-2 max-w-xs">
            <div className="text-[11px] font-bold text-[var(--tc-accent)]">@{ad.ownerUsername}</div>
            <h3 className="font-display text-xl font-extrabold text-white leading-snug">{ad.title}</h3>
            <p className="text-xs text-white/80 leading-relaxed">{ad.body}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="tc-btn-primary flex-1 py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5"
            >
              Learn More <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="tc-btn-ghost flex-1 py-2.5 text-xs font-bold text-white border border-white/20"
            >
              Continue Stories
            </button>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <div className="tc-card p-3.5 border border-[var(--tc-accent)]/30 bg-[var(--tc-surface)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
            <Megaphone className="w-3 h-3" /> Sponsored · @{ad.ownerUsername}
          </div>
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-bold text-[var(--tc-accent)] hover:underline inline-flex items-center gap-1"
            >
              Visit <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        <div className="flex items-center gap-3">
          {media && (
            <div className="w-20 h-20 rounded-xl overflow-hidden bg-black shrink-0 border border-[var(--tc-border)]">
              {video ? (
                <video src={media} className="w-full h-full object-cover" muted loop playsInline autoPlay />
              ) : (
                <img src={media} alt={ad.title} className="w-full h-full object-cover" />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <h4 className="font-display font-bold text-sm leading-tight truncate">{ad.title}</h4>
            <p className="text-xs text-[var(--tc-muted)] line-clamp-2">{ad.body}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`tc-card overflow-hidden border border-[var(--tc-accent)]/35 bg-[var(--tc-surface)] ${
        variant === 'reel' ? 'p-4 space-y-3' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40 text-[var(--tc-accent)] text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            <Megaphone className="w-3 h-3" /> Sponsored
          </span>
          <span className="text-xs text-[var(--tc-muted)] truncate">@{ad.ownerUsername}</span>
        </div>
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-[var(--tc-accent)] hover:underline inline-flex items-center gap-1 shrink-0"
          >
            Learn More <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {media && (
        <div className="rounded-2xl overflow-hidden border border-[var(--tc-border)] bg-black max-h-96 flex items-center justify-center">
          {video ? (
            <video
              src={media}
              className="w-full max-h-96 object-cover"
              controls
              muted
              loop
              playsInline
            />
          ) : (
            <img src={media} alt={ad.title} className="w-full max-h-96 object-cover" />
          )}
        </div>
      )}

      <div className="space-y-1">
        <h3 className="font-display font-extrabold text-base">{ad.title}</h3>
        <p className="text-xs text-[var(--tc-muted)] leading-relaxed">{ad.body}</p>
      </div>

      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="tc-btn-primary w-full py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
        >
          Open Link <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </div>
  );
};
