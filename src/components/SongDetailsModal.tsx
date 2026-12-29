import React, { useEffect, useRef, useState } from 'react';
import { Disc3, Film, Image as ImageIcon, Music2, Pause, Play, Sparkles, X } from 'lucide-react';
import type { MusicTrackInfo } from '../types';
import { useApp } from '../contexts/AppContext';
import { safeUrl } from '../lib/utils';

function formatSeconds(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const SongDetailsModal: React.FC<{
  track: MusicTrackInfo | null;
  onClose: () => void;
  onUseTrack: (mode: 'story' | 'post' | 'reel', track: MusicTrackInfo) => void;
}> = ({ track, onClose, onUseTrack }) => {
  const { pauseAllMedia } = useApp();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!track) return;
    // Pause background video/story/music when inspecting a song
    pauseAllMedia('song-details-modal');
    setPlaying(false);
    setProgress(0);
    setCurrentTime(0);
    setDuration(track.durationSec || 0);

    const preview = safeUrl(track.previewUrl);
    if (!preview) return;

    const audio = new Audio(preview);
    audio.volume = 0.75;
    audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    });
    audio.addEventListener('timeupdate', () => {
      setCurrentTime(audio.currentTime);
      if (audio.duration > 0) {
        setProgress((audio.currentTime / audio.duration) * 100);
      }
    });
    audio.addEventListener('ended', () => {
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
    });
    audioRef.current = audio;

    return () => {
      audio.pause();
      audioRef.current = null;
    };
  }, [track, pauseAllMedia]);

  if (!track) return null;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      pauseAllMedia('song-details-modal');
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const handleUse = (mode: 'story' | 'post' | 'reel') => {
    audioRef.current?.pause();
    setPlaying(false);
    onUseTrack(mode, track);
  };

  const art = safeUrl(track.artworkUrl);
  const isCustomUpload = track.trackId.startsWith('upload_') || track.artist.toLowerCase().includes('uploaded');

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="tc-card w-full max-w-sm p-5 space-y-5 shadow-2xl border border-[var(--tc-accent)]/35 relative"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3.5 right-3.5 p-1.5 rounded-full hover:bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
          aria-label="Close song details"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Song Header */}
        <div className="flex items-center gap-3.5 pr-7">
          <div className="relative w-16 h-16 rounded-2xl overflow-hidden bg-zinc-900 border border-[var(--tc-accent)]/40 shrink-0 flex items-center justify-center shadow-lg">
            {art ? (
              <img
                src={art}
                alt={track.title}
                className={`w-full h-full object-cover ${playing ? 'scale-105 transition-transform duration-300' : ''}`}
              />
            ) : (
              <Disc3 className={`w-8 h-8 text-[var(--tc-accent)] ${playing ? 'tc-disc-spin' : ''}`} />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-[var(--tc-accent)]">
              <Music2 className="w-3 h-3" />
              <span>{isCustomUpload ? 'Uploaded Audio' : 'Song Details'}</span>
            </div>
            <h3 className="font-display font-extrabold text-base leading-tight break-words line-clamp-2">
              {track.title}
            </h3>
            <p className="text-xs text-[var(--tc-muted)] truncate">
              {track.artist}
              {duration > 0 ? ` · ${formatSeconds(duration)}` : ''}
            </p>
          </div>
        </div>

        {/* Preview Player */}
        {track.previewUrl ? (
          <div className="rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3 flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              className="w-10 h-10 rounded-full bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] flex items-center justify-center shrink-0 hover:scale-105 transition shadow"
              aria-label={playing ? 'Pause preview' : 'Play preview'}
            >
              {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="h-1.5 rounded-full bg-black/40 overflow-hidden">
                <div
                  className="h-full bg-[var(--tc-accent)] transition-[width] duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono text-[var(--tc-muted)]">
                <span>{formatSeconds(currentTime) || '0:00'}</span>
                <span>{playing ? 'Playing preview' : 'Tap play to listen'}</span>
                <span>{formatSeconds(duration) || '--:--'}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3 text-center text-[11px] text-[var(--tc-muted)]">
            Audio preview is unavailable for this track, but you can still attach it to your post, story, or reel.
          </div>
        )}

        {/* Use this song prompt */}
        <div className="space-y-2.5 pt-1 border-t border-[var(--tc-border)]">
          <div className="text-xs font-bold text-center text-[var(--tc-ink)]">
            Use this song in your content?
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => handleUse('story')}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] font-extrabold text-[11px] hover:brightness-95 transition shadow"
            >
              <Sparkles className="w-4 h-4" />
              <span>Story</span>
            </button>
            <button
              type="button"
              onClick={() => handleUse('post')}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-ink)] font-bold text-[11px] transition"
            >
              <ImageIcon className="w-4 h-4 text-[var(--tc-accent)]" />
              <span>Post</span>
            </button>
            <button
              type="button"
              onClick={() => handleUse('reel')}
              className="flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[var(--tc-ink)] font-bold text-[11px] transition"
            >
              <Film className="w-4 h-4 text-[var(--tc-accent)]" />
              <span>Reel</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
