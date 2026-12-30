import React, { useState } from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageCircle,
  MessageSquare,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';

const DEFAULT_PUBLIC_APP_URL = 'https://ais-pre-sawujk5izy5ktgjphj2bfu-1059558555854.asia-east1.run.app';

export const ShareAppModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { settings, showToast, rewardShareApp } = useApp();
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const appName = settings.appName || 'teenConn';
  const shareUrl = settings.publicAppUrl || DEFAULT_PUBLIC_APP_URL;
  const shareText = `Join me on ${appName} — Daily Drops, Reels, Face-Off polls, Games, and real-time chat. Install it right on your phone or PC!`;
  const fullMessage = `${shareText}\n${shareUrl}`;

  const handleReward = () => {
    rewardShareApp().catch(() => {});
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      showToast(`${appName} link copied!`, 'success');
      handleReward();
      setTimeout(() => setCopied(false), 2400);
    } catch {
      showToast(shareUrl, 'info');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: appName,
          text: shareText,
          url: shareUrl,
        });
        showToast('Thanks for sharing!', 'success');
        handleReward();
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(fullMessage)}`;
  const emailHref = `mailto:?subject=${encodeURIComponent(`Join me on ${appName}`)}&body=${encodeURIComponent(fullMessage)}`;
  const smsHref = `sms:?&body=${encodeURIComponent(fullMessage)}`;

  return (
    <div
      className="fixed inset-0 z-[125] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-[var(--tc-surface)] border border-[var(--tc-accent)]/45 p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/pwa-96x96.png" alt={appName} className="w-10 h-10 rounded-xl border border-[var(--tc-border)] shrink-0" />
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base truncate">Share {appName}</h3>
              <p className="text-[11px] text-[var(--tc-muted)] truncate">
                Invite friends on Phone or PC
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Copyable Link Box */}
        <div className="rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-2.5 flex items-center gap-2">
          <div className="flex-1 min-w-0 text-[11px] font-mono text-[var(--tc-ink)] truncate select-all">
            {shareUrl}
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-lg bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] text-xs font-extrabold flex items-center gap-1 shrink-0 hover:brightness-95 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {/* Share Channels */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleNativeShare}
            className="col-span-2 tc-btn-primary py-2.5 text-xs font-extrabold flex items-center justify-center gap-2"
          >
            <Share2 className="w-4 h-4" />
            {typeof navigator !== 'undefined' && typeof navigator.share === 'function'
              ? 'Share via Device Sheet'
              : 'Copy Share Link'}
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleReward}
            className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 hover:border-emerald-400 text-emerald-300 text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <MessageCircle className="w-4 h-4" /> WhatsApp
          </a>

          <a
            href={emailHref}
            onClick={handleReward}
            className="p-3 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-ink)] text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <Mail className="w-4 h-4 text-[var(--tc-accent)]" /> Email
          </a>

          <a
            href={smsHref}
            onClick={handleReward}
            className="col-span-2 p-2.5 rounded-xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-ink)] text-xs font-bold flex items-center justify-center gap-2 transition"
          >
            <MessageSquare className="w-4 h-4 text-[var(--tc-accent)]" /> Send via SMS / Text Message
          </a>
        </div>

        {/* Honest cross-device note */}
        <div className="rounded-xl bg-[var(--tc-surface-muted)]/70 border border-[var(--tc-border)] px-3 py-2.5 flex items-start gap-2 text-[11px] text-[var(--tc-muted)]">
          <Smartphone className="w-4 h-4 text-[var(--tc-accent)] shrink-0 mt-0.5" />
          <span>
            Friends open the link in their browser first, then tap <strong className="text-[var(--tc-ink)]">Install App</strong> to add {appName} on Android, iPhone, Windows, or Mac.
          </span>
        </div>
      </div>
    </div>
  );
};
