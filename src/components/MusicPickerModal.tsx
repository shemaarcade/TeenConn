import { useEffect, useRef, useState } from 'react';
import { Music2, Search, Play, Pause, X, Check } from 'lucide-react';
import type { MusicTrackInfo } from '../types';
import { apiFetch } from '../lib/api';

const QUICK_GENRES = ['pop hits', 'afrobeats', 'hip hop', 'indie chill', 'lofi beats', 'electronic'];

export function MusicPickerModal({
  open,
  onClose,
  selectedTrack,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  selectedTrack?: MusicTrackInfo | null;
  onSelect: (track: MusicTrackInfo | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<MusicTrackInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  const searchTracks = async (q: string) => {
    setLoading(true);
    setError('');
    stopAudio();
    try {
      const data = await apiFetch<{ tracks: MusicTrackInfo[] }>(
        `/api/music/search?q=${encodeURIComponent(q || 'pop hits')}`
      );
      setTracks(data.tracks || []);
    } catch (err: any) {
      setError(err?.message || 'Could not reach the music catalog.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      stopAudio();
      return;
    }
    const timer = setTimeout(() => {
      searchTracks(query.trim() || 'top hits');
    }, 320);
    return () => {
      clearTimeout(timer);
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query]);

  const togglePreview = (track: MusicTrackInfo) => {
    if (!track.previewUrl) return;
    if (playingId === track.trackId) {
      stopAudio();
      return;
    }
    stopAudio();
    const audio = new Audio(track.previewUrl);
    audio.volume = 0.7;
    audio.onended = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
    audioRef.current = audio;
    setPlayingId(track.trackId);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="tc-card w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--tc-border)]">
          <div className="flex items-center gap-2.5">
            <Music2 className="w-5 h-5 text-[var(--tc-accent)]" />
            <div>
              <h3 className="font-display font-bold text-base">Add Music</h3>
              <p className="text-[11px] text-[var(--tc-muted)]">Search real songs & preview before attaching</p>
            </div>
          </div>
          <button
            onClick={() => {
              stopAudio();
              onClose();
            }}
            className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close music picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-[var(--tc-border)] space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              searchTracks(query.trim() || 'top hits');
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--tc-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search song title or artist..."
                className="tc-input w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <button type="submit" className="tc-btn-primary px-4 py-2 text-xs font-bold shrink-0">
              Search
            </button>
          </form>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_GENRES.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setQuery(g);
                  searchTracks(g);
                }}
                className="px-2.5 py-1 rounded-full bg-[var(--tc-surface-muted)] hover:text-[var(--tc-accent)] text-[11px] font-medium whitespace-nowrap capitalize"
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {selectedTrack && (
            <button
              type="button"
              onClick={() => {
                stopAudio();
                onSelect(null);
                onClose();
              }}
              className="w-full text-left px-3 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 text-xs font-medium mb-2"
            >
              Remove attached song ({selectedTrack.title})
            </button>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-[var(--tc-muted)]">Searching music library...</div>
          ) : error ? (
            <div className="py-8 text-center text-xs text-red-400">{error}</div>
          ) : tracks.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--tc-muted)]">No songs found. Try another search.</div>
          ) : (
            tracks.map((track) => {
              const isSelected = selectedTrack?.trackId === track.trackId;
              const isPlaying = playingId === track.trackId;
              return (
                <div
                  key={track.trackId}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)]'
                      : 'border-transparent hover:bg-[var(--tc-surface-muted)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => togglePreview(track)}
                    disabled={!track.previewUrl}
                    className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-[var(--tc-surface-muted)] flex items-center justify-center disabled:opacity-50"
                    aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                  >
                    {track.artworkUrl ? (
                      <img src={track.artworkUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <Music2 className="w-5 h-5 text-[var(--tc-accent)]" />
                    )}
                    <span className="absolute inset-0 bg-black/45 flex items-center justify-center">
                      {isPlaying ? (
                        <Pause className="w-4 h-4 text-[var(--tc-accent)]" />
                      ) : (
                        <Play className="w-4 h-4 text-white ml-0.5" />
                      )}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{track.title}</div>
                    <div className="text-[11px] text-[var(--tc-muted)] truncate">{track.artist}</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      stopAudio();
                      onSelect(track);
                      onClose();
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0 flex items-center gap-1 ${
                      isSelected
                        ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                        : 'bg-[var(--tc-surface-muted)] text-[var(--tc-ink)] hover:bg-[var(--tc-accent)] hover:text-[var(--tc-accent-ink)]'
                    }`}
                  >
                    {isSelected && <Check className="w-3 h-3" />}
                    {isSelected ? 'Selected' : 'Use'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
