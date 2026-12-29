import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  Music2,
  SlidersHorizontal,
  Type,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  Check,
  FlipHorizontal,
  X,
  Crop,
  Sparkles,
  Minus,
  Plus,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { enqueueOfflineAction } from '../lib/offlineQueue';
import {
  CATEGORIES,
  DEFAULT_IMAGE_EDIT,
  IMAGE_FILTER_PRESETS,
  MOOD_GRADIENTS,
  buildImageFilterCss,
  isMobileDevice,
  uploadDataUrl,
  uploadMediaFile,
} from '../lib/utils';
import type { ImageEditState, MusicTrackInfo, TextAnimationType, TextOverlay, UserProfile } from '../types';
import { MusicPickerModal } from '../components/MusicPickerModal';

type CreateMode = 'post' | 'story' | 'reel';
type ActiveTool = 'none' | 'edit' | 'text';

const CROP_OPTIONS: Array<{ id: NonNullable<ImageEditState['cropAspect']>; label: string; cssAspect?: string }> = [
  { id: 'original', label: 'Original' },
  { id: '1:1', label: '1:1', cssAspect: '1 / 1' },
  { id: '4:5', label: '4:5', cssAspect: '4 / 5' },
  { id: '9:16', label: '9:16', cssAspect: '9 / 16' },
  { id: '16:9', label: '16:9', cssAspect: '16 / 9' },
];

const TEXT_ANIMATIONS: Array<{ id: TextAnimationType; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'slide', label: 'Slide' },
  { id: 'glow', label: 'Glow' },
];

export function CreatePage() {
  const {
    setActiveSection,
    showToast,
    storyDraft,
    setStoryDraft,
    refreshActiveStoryAuthors,
    createMode,
    setCreateMode,
    musicDraft,
    setMusicDraft,
  } = useApp();
  const mobile = isMobileDevice();
  const reelOnly = createMode === 'reel' && !storyDraft;

  const [mode, setMode] = useState<CreateMode>(storyDraft ? 'story' : createMode || 'post');
  const [step, setStep] = useState<'media' | 'details'>('media');
  const [mediaUrl, setMediaUrl] = useState(storyDraft?.mediaUrl || '');
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video'>(storyDraft?.mediaType || 'none');
  const [dailyDropTheme, setDailyDropTheme] = useState<string>(storyDraft?.dailyDropTheme || '');
  const [uploading, setUploading] = useState(false);

  // Camera state (default live camera access on mobile, optional webcam on PC)
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const camInputRef = useRef<HTMLInputElement | null>(null);

  // Creative tools
  const [activeTool, setActiveTool] = useState<ActiveTool>('none');
  const [musicOpen, setMusicOpen] = useState(false);
  const [selectedMusic, setSelectedMusic] = useState<MusicTrackInfo | null>(storyDraft?.music || musicDraft || null);
  const [imageEdit, setImageEdit] = useState<ImageEditState>(storyDraft?.imageEdit || DEFAULT_IMAGE_EDIT);
  const [gradient, setGradient] = useState<string>(MOOD_GRADIENTS[0].css);

  // Story text overlay (draggable X/Y, numeric fontSize, animation)
  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [overlayBg, setOverlayBg] = useState<'none' | 'dark' | 'lime' | 'light'>('lime');
  const [overlayXPct, setOverlayXPct] = useState(50);
  const [overlayYPct, setOverlayYPct] = useState(50);
  const [overlayFontSize, setOverlayFontSize] = useState(26);
  const [overlayAnimation, setOverlayAnimation] = useState<TextAnimationType>('none');
  const [isDraggingOverlay, setIsDraggingOverlay] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Story auto-lyrics (fetched automatically from server) + style editor
  const [includeLyrics, setIncludeLyrics] = useState(false);
  const [lyricsSnippet, setLyricsSnippet] = useState('');
  const [fetchedLyricsLines, setFetchedLyricsLines] = useState<string[]>([]);
  const [selectedLyricIdx, setSelectedLyricIdx] = useState(0);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [lyricsError, setLyricsError] = useState('');
  const [lyricsColor, setLyricsColor] = useState('#ffffff');
  const [lyricsBg, setLyricsBg] = useState<'dark' | 'lime' | 'light' | 'none'>('dark');
  const [lyricsFontSize, setLyricsFontSize] = useState(14);
  const [lyricsAnimation, setLyricsAnimation] = useState<TextAnimationType>('fade');
  const [lyricsYPct, setLyricsYPct] = useState(78);
  const [lyricsFontStyle, setLyricsFontStyle] = useState<'italic' | 'normal'>('italic');

  // @mention autocomplete users
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);

  // Step 2 Post caption/details (displayed below the post)
  const [caption, setCaption] = useState(storyDraft?.caption || '');
  const [tagsInput, setTagsInput] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [visibility, setVisibility] = useState<'public' | 'followers' | 'private'>('public');
  const [allowDownload, setAllowDownload] = useState(true);
  const [publishing, setPublishing] = useState(false);

  // Consume one-shot storyDraft / musicDraft and load users for @mentions
  useEffect(() => {
    if (storyDraft) {
      setMode('story');
      if (storyDraft.mediaType !== 'none') setActiveTool('edit');
      setStoryDraft(null);
    } else if (createMode) {
      setMode(createMode);
    }
    if (musicDraft) {
      setSelectedMusic(musicDraft);
      showToast(`Attached "${musicDraft.title}" to your ${createMode || 'post'}!`, 'success');
      setMusicDraft(null);
    }
    apiFetch<{ users: UserProfile[] }>('/api/users')
      .then((res) => setAllUsers(res.users || []))
      .catch(() => {});
    return () => {
      if (createMode === 'reel') setCreateMode('post');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically fetch real lyrics whenever a song is attached to a Story
  useEffect(() => {
    if (mode !== 'story' || !selectedMusic?.title) {
      setFetchedLyricsLines([]);
      setLyricsError('');
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    setLyricsError('');
    setFetchedLyricsLines([]);
    setSelectedLyricIdx(0);
    apiFetch<{ found: boolean; source?: string; lines?: string[]; snippet?: string }>(
      `/api/music/lyrics?title=${encodeURIComponent(selectedMusic.title)}&artist=${encodeURIComponent(selectedMusic.artist || '')}`
    )
      .then((res) => {
        if (cancelled) return;
        const lines = (res.lines || []).map((l) => l.trim()).filter(Boolean);
        if (res.found && (lines.length > 0 || res.snippet)) {
          setFetchedLyricsLines(lines);
          const autoSnippet = lines.slice(0, 2).join('\n') || res.snippet || '';
          setLyricsSnippet(autoSnippet);
          setIncludeLyrics(true);
        } else {
          setLyricsSnippet('');
          setIncludeLyrics(false);
          setLyricsError('No synced lyrics found for this track.');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyricsSnippet('');
          setIncludeLyrics(false);
          setLyricsError('Could not load lyrics for this song right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, selectedMusic?.trackId, selectedMusic?.title, selectedMusic?.artist]);

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingOverlay || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(10, Math.min(90, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setOverlayXPct(x);
    setOverlayYPct(y);
  };

  const extractMentions = (text: string) =>
    Array.from(new Set((text.match(/@([a-zA-Z0-9_]+)/g) || []).map((m) => m.slice(1).toLowerCase())));

  const mentionMatch = caption.match(/@([a-zA-Z0-9_]*)$/);
  const mentionSuggestions = mentionMatch
    ? allUsers
        .filter((u) => u.username.toLowerCase().startsWith(mentionMatch[1].toLowerCase()))
        .slice(0, 5)
    : [];

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const openCamera = async (facing: 'environment' | 'user' = facingMode) => {
    try {
      stopCamera();
      if (!navigator.mediaDevices?.getUserMedia) {
        camInputRef.current?.click();
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      // Fallback to native file camera picker on mobile
      camInputRef.current?.click();
    }
  };

  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1080;
    canvas.height = video.videoHeight || 1350;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    stopCamera();
    setUploading(true);
    try {
      const url = await uploadDataUrl(dataUrl, 'image/jpeg');
      setMediaUrl(url);
      setMediaType('image');
      setActiveTool('edit');
      showToast('Photo captured! Edit, add music, or tap Next.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save captured photo.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadMediaFile(file);
      if (res.mediaType !== 'image' && res.mediaType !== 'video') {
        showToast('Please select an image or video file.', 'error');
        return;
      }
      setMediaUrl(res.url);
      setMediaType(res.mediaType);
      setActiveTool('edit');
      showToast('Media uploaded!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const buildOverlay = (): TextOverlay | null => {
    if (!overlayText.trim()) return null;
    const sizeBucket: 'sm' | 'md' | 'lg' = overlayFontSize < 20 ? 'sm' : overlayFontSize > 34 ? 'lg' : 'md';
    return {
      text: overlayText.trim(),
      color: overlayColor,
      bg: overlayBg,
      xPct: overlayXPct,
      yPct: overlayYPct,
      size: sizeBucket,
      fontSize: overlayFontSize,
      animation: overlayAnimation,
    };
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      if (mode === 'story') {
        if (mediaType === 'none' && !overlayText.trim() && !caption.trim()) {
          showToast('Add text, a song, or media for your Daily Drop.', 'error');
          setPublishing(false);
          return;
        }
        const mentions = extractMentions(`${caption} ${overlayText}`);
        const storyPayload = {
          mediaUrl: mediaUrl || undefined,
          mediaType: mediaType === 'none' ? 'text' : mediaType,
          caption: caption.trim() || (mediaType === 'none' && !overlayText.trim() ? '' : mediaType === 'none' ? overlayText.trim() : ''),
          gradient,
          imageEdit,
          textOverlay: buildOverlay(),
          music: selectedMusic,
          includeLyrics: Boolean(selectedMusic && includeLyrics && lyricsSnippet.trim()),
          lyricsSnippet: selectedMusic && includeLyrics ? lyricsSnippet.trim() : undefined,
          lyricsStyle:
            selectedMusic && includeLyrics && lyricsSnippet.trim()
              ? {
                  color: lyricsColor,
                  bg: lyricsBg,
                  fontSize: lyricsFontSize,
                  animation: lyricsAnimation,
                  yPct: lyricsYPct,
                  fontStyle: lyricsFontStyle,
                }
              : null,
          mentions,
          dailyDropTheme: dailyDropTheme || undefined,
          isDailyDrop: Boolean(dailyDropTheme),
          visibility: visibility === 'private' ? 'followers' : visibility,
        };
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          if (storyPayload.mediaType !== 'text') {
            showToast('Media Daily Drops require an internet connection to upload.', 'error');
            setPublishing(false);
            return;
          }
          const dedupeKey = `story:${Date.now()}:${storyPayload.caption.slice(0, 40)}`;
          await enqueueOfflineAction({
            dedupeKey,
            label: 'Daily Drop',
            endpoint: '/api/stories',
            method: 'POST',
            body: storyPayload,
          });
          showToast('Saved offline! Your Daily Drop will sync when you reconnect.', 'info');
          setDailyDropTheme('');
          setActiveSection('home');
          return;
        }
        await apiFetch('/api/stories', {
          method: 'POST',
          body: JSON.stringify(storyPayload),
        });
        await refreshActiveStoryAuthors();
        showToast(dailyDropTheme ? 'Added to The Daily Drop!' : 'Daily Drop published! Plays for 8 seconds per frame.', 'success');
        setDailyDropTheme('');
        setActiveSection('home');
      } else {
        if (mediaType === 'none' && !caption.trim()) {
          showToast('Write a caption or add media first.', 'error');
          setPublishing(false);
          return;
        }
        const tags = tagsInput
          .split(/[,\s]+/)
          .map((t) => t.replace(/^#/, '').trim())
          .filter(Boolean);
        const postPayload = {
          kind: mode,
          content: caption.trim(),
          mediaUrl: mediaUrl || undefined,
          mediaType,
          imageEdit,
          music: selectedMusic,
          category,
          visibility,
          allowDownload,
          tags,
        };
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          if (postPayload.mediaType !== 'none') {
            showToast('Photo and video posts require an internet connection to upload.', 'error');
            setPublishing(false);
            return;
          }
          const dedupeKey = `post:${Date.now()}:${postPayload.content.slice(0, 40)}`;
          await enqueueOfflineAction({
            dedupeKey,
            label: mode === 'reel' ? 'Reel draft' : 'Post draft',
            endpoint: '/api/posts',
            method: 'POST',
            body: postPayload,
          });
          showToast('Saved offline! Your post will sync automatically when online.', 'info');
          setActiveSection('home');
          return;
        }
        await apiFetch('/api/posts', {
          method: 'POST',
          body: JSON.stringify(postPayload),
        });
        showToast(mode === 'reel' ? 'Reel published!' : 'Post published to teenConn!', 'success');
        setActiveSection(mode === 'reel' ? 'reels' : 'home');
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not publish.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const overlayBgClass =
    overlayBg === 'lime'
      ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] px-3 py-1 rounded-xl'
      : overlayBg === 'dark'
      ? 'bg-black/75 text-white px-3 py-1 rounded-xl'
      : overlayBg === 'light'
      ? 'bg-white/90 text-black px-3 py-1 rounded-xl'
      : 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]';

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Header + Mode Switcher (Reel-only environment when opened from Reels + icon) */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          {reelOnly && (
            <button
              type="button"
              onClick={() => {
                setCreateMode('post');
                setActiveSection('reels');
              }}
              className="p-2 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)]"
              aria-label="Back to Reels"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight">
              {reelOnly ? 'Create Reel' : 'Create'}
            </h1>
            <p className="text-xs text-[var(--tc-muted)]">
              {reelOnly
                ? 'Dedicated Reel studio — shoot or upload, add music, and publish straight to Reels.'
                : mobile
                ? 'Start with a vibe, text, song, or snap with your camera.'
                : 'Share a thought, colored story with music, photo, or video.'}
            </p>
          </div>
        </div>

        {!reelOnly && (
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)]">
            {(['post', 'story', 'reel'] as CreateMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setStep('media');
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                  mode === m
                    ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                    : 'text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
                }`}
              >
                {m === 'story' ? 'Daily Drop' : m}
              </button>
            ))}
          </div>
        )}
      </div>

      {dailyDropTheme && mode === 'story' && (
        <div className="px-4 py-2.5 rounded-2xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40 flex items-center justify-between gap-2 text-xs">
          <div className="space-y-0.5">
            <div>
              <span className="font-extrabold text-[var(--tc-accent)]">Daily Drop:</span>{' '}
              <span className="font-semibold">{dailyDropTheme}</span>
            </div>
            <div className="text-[11px] text-[var(--tc-muted)]">
              Uploads straight to today&apos;s Daily Drop ring (live 24h, 8s per frame).
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDailyDropTheme('')}
            className="p-1 rounded-full hover:bg-black/20"
            title="Remove Daily Drop tag"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/mp4,video/webm"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={camInputRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />

      {step === 'media' ? (
        <div className="tc-card overflow-hidden">
          {/* Canvas / Camera / Upload Preview Stage */}
          <div
            ref={stageRef}
            onPointerMove={handleStagePointerMove}
            onPointerUp={() => setIsDraggingOverlay(false)}
            onPointerLeave={() => setIsDraggingOverlay(false)}
            onPointerCancel={() => setIsDraggingOverlay(false)}
            className={`relative bg-zinc-950 flex items-center justify-center overflow-hidden mx-auto ${
              mode === 'story' || mode === 'reel' ? 'aspect-[4/5] sm:aspect-[16/13]' : 'aspect-[4/5] sm:aspect-[16/13]'
            }`}
            style={{
              ...(mode === 'story' && mediaType === 'none' && !cameraOpen ? { background: gradient } : {}),
              ...(imageEdit.cropAspect && imageEdit.cropAspect !== 'original' && mediaUrl
                ? { aspectRatio: CROP_OPTIONS.find((c) => c.id === imageEdit.cropAspect)?.cssAspect }
                : {}),
            }}
          >
            {cameraOpen ? (
              <>
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                <div className="absolute bottom-5 inset-x-0 flex items-center justify-center gap-6 z-20">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="w-11 h-11 rounded-full bg-black/60 text-white flex items-center justify-center"
                    aria-label="Cancel camera"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="w-16 h-16 rounded-full border-4 border-[var(--tc-accent)] bg-white/95 active:scale-95 transition-transform shadow-xl"
                    aria-label="Capture photo"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'environment' ? 'user' : 'environment';
                      setFacingMode(next);
                      openCamera(next);
                    }}
                    className="w-11 h-11 rounded-full bg-black/60 text-white flex items-center justify-center"
                    aria-label="Flip camera"
                  >
                    <FlipHorizontal className="w-5 h-5" />
                  </button>
                </div>
              </>
            ) : mediaUrl && mediaType === 'image' ? (
              <img
                src={mediaUrl}
                alt="Preview"
                className="w-full h-full object-cover transition-transform duration-150"
                style={{
                  filter: buildImageFilterCss(imageEdit),
                  transform: imageEdit.cropZoom && imageEdit.cropZoom > 1 ? `scale(${imageEdit.cropZoom})` : undefined,
                }}
                draggable={false}
              />
            ) : mediaUrl && mediaType === 'video' ? (
              <video
                src={mediaUrl}
                controls
                playsInline
                className="w-full h-full object-cover transition-transform duration-150"
                style={{
                  filter: buildImageFilterCss(imageEdit),
                  transform: imageEdit.cropZoom && imageEdit.cropZoom > 1 ? `scale(${imageEdit.cropZoom})` : undefined,
                }}
              />
            ) : mode === 'story' ? (
              <div className="text-center px-6 space-y-4 z-10 w-full">
                {!overlayText.trim() && (
                  <p className="font-display font-bold text-2xl text-white drop-shadow">
                    Color &amp; Music Daily Drop
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveTool('text')}
                    className="tc-btn-primary px-4 py-2.5 text-xs font-bold flex items-center gap-2"
                  >
                    <Type className="w-4 h-4" /> Write Text
                  </button>
                  <button
                    type="button"
                    onClick={() => setMusicOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-black/55 text-white border border-white/25 text-xs font-bold flex items-center gap-2 hover:border-[var(--tc-accent)]"
                  >
                    <Music2 className="w-4 h-4 text-[var(--tc-accent)]" /> {selectedMusic ? 'Change Song' : 'Add Song'}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-xl bg-black/45 text-white border border-white/20 text-xs font-bold flex items-center gap-2"
                  >
                    <Upload className="w-4 h-4" /> Media (optional)
                  </button>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {MOOD_GRADIENTS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGradient(g.css)}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        gradient === g.css ? 'border-[var(--tc-accent)] scale-110' : 'border-white/30'
                      }`}
                      style={{ background: g.css }}
                      title={g.label}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-center px-6 space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--tc-accent-soft)] flex items-center justify-center">
                  {mobile ? (
                    <Camera className="w-7 h-7 text-[var(--tc-accent)]" />
                  ) : (
                    <Upload className="w-7 h-7 text-[var(--tc-accent)]" />
                  )}
                </div>
                <div>
                  <h3 className="font-display font-bold text-lg text-white">
                    {mobile ? 'Capture with Camera' : 'Upload a photo or video'}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">
                    {mobile
                      ? 'Snap straight from your phone camera or pick from gallery.'
                      : 'PNG, JPEG, WebP, GIF, MP4, or WebM up to 9 MB.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {mobile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => openCamera('environment')}
                        disabled={uploading}
                        className="tc-btn-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
                      >
                        <Camera className="w-4 h-4" /> {uploading ? 'Saving...' : 'Open Camera'}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="px-4 py-2.5 rounded-xl bg-white/10 text-white text-xs font-semibold flex items-center gap-2 hover:bg-white/20"
                      >
                        <Upload className="w-4 h-4" /> Upload
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                        className="tc-btn-primary px-5 py-2.5 text-xs font-bold flex items-center gap-2"
                      >
                        <Upload className="w-4 h-4" /> {uploading ? 'Uploading...' : 'Choose File'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openCamera('user')}
                        disabled={uploading}
                        className="px-4 py-2.5 rounded-xl bg-white/10 text-white text-xs font-semibold flex items-center gap-2 hover:bg-white/20"
                      >
                        <Camera className="w-4 h-4" /> Camera
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Draggable Story Text Overlay Preview (works on BOTH colored canvas & media!) */}
            {mode === 'story' && overlayText.trim() && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
                  setIsDraggingOverlay(true);
                }}
                className="absolute max-w-[85%] flex justify-center z-20 cursor-grab active:cursor-grabbing touch-none select-none"
                style={{
                  left: `${overlayXPct}%`,
                  top: `${overlayYPct}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                title="Drag anywhere on the story"
              >
                <span
                  className={`font-display font-bold text-center break-words leading-tight ${
                    overlayAnimation !== 'none' ? `tc-anim-${overlayAnimation}` : ''
                  } ${overlayBgClass}`}
                  style={{
                    fontSize: `${overlayFontSize}px`,
                    ...(overlayBg === 'none' ? { color: overlayColor } : {}),
                  }}
                >
                  {overlayText}
                </span>
              </div>
            )}

            {/* Live styled auto-lyrics preview */}
            {mode === 'story' && selectedMusic && includeLyrics && lyricsSnippet.trim() && (() => {
              const bgCls =
                lyricsBg === 'lime'
                  ? 'bg-[var(--tc-accent)] text-zinc-950 border-transparent'
                  : lyricsBg === 'light'
                  ? 'bg-white/90 text-zinc-950 border-white/40'
                  : lyricsBg === 'none'
                  ? 'bg-transparent border-transparent'
                  : 'bg-black/65 backdrop-blur-md border-[var(--tc-accent)]/40';
              const animCls = lyricsAnimation !== 'none' ? `tc-anim-${lyricsAnimation}` : '';
              return (
                <div
                  className="pointer-events-none absolute left-4 right-4 flex justify-center z-10"
                  style={{ top: `${lyricsYPct}%`, transform: 'translateY(-50%)' }}
                >
                  <div className={`px-3.5 py-2 rounded-xl border text-center max-w-[92%] ${bgCls} ${animCls}`}>
                    <p
                      className={`font-semibold leading-snug whitespace-pre-wrap ${
                        lyricsFontStyle === 'normal' ? 'not-italic' : 'italic'
                      } ${lyricsBg === 'none' ? 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]' : ''}`}
                      style={{
                        fontSize: `${lyricsFontSize}px`,
                        color: lyricsBg === 'lime' || lyricsBg === 'light' ? '#09090b' : lyricsColor,
                      }}
                    >
                      “{lyricsSnippet}”
                    </p>
                  </div>
                </div>
              );
            })()}

            {/* Attached Music Floating Pill */}
            {selectedMusic && !cameraOpen && (
              <button
                type="button"
                onClick={() => setMusicOpen(true)}
                className="absolute top-3 left-3 z-20 inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/70 backdrop-blur-md text-xs text-white border border-[var(--tc-accent)]/50"
              >
                <Music2 className="w-3.5 h-3.5 text-[var(--tc-accent)] tc-disc-spin" />
                <span className="font-semibold truncate max-w-[160px]">{selectedMusic.title}</span>
              </button>
            )}

            {/* Clear Media Button */}
            {mediaUrl && !cameraOpen && (
              <button
                type="button"
                onClick={() => {
                  setMediaUrl('');
                  setMediaType('none');
                  setImageEdit(DEFAULT_IMAGE_EDIT);
                }}
                className="absolute top-3 right-3 z-20 p-2 rounded-full bg-black/65 text-white hover:bg-red-500/80"
                aria-label="Remove media"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Creative Icon Toolbar: Music · Edit (Filters & Coloring) · Text (Stories) */}
          <div className="p-3.5 border-t border-[var(--tc-border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMusicOpen(true)}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                  selectedMusic
                    ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                    : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)]'
                }`}
              >
                <Music2 className="w-4 h-4" />
                <span>Music</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTool((t) => (t === 'edit' ? 'none' : 'edit'))}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                  activeTool === 'edit'
                    ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                    : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>Edit</span>
              </button>

              {mode === 'story' && (
                <button
                  type="button"
                  onClick={() => setActiveTool((t) => (t === 'text' ? 'none' : 'text'))}
                  className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                    activeTool === 'text'
                      ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                      : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)] hover:border-[var(--tc-accent)]'
                  }`}
                >
                  <Type className="w-4 h-4" />
                  <span>Text</span>
                </button>
              )}

              {mediaUrl && (
                <button
                  type="button"
                  onClick={() => (mobile ? openCamera('environment') : fileInputRef.current?.click())}
                  className="p-2 rounded-xl border border-[var(--tc-border)] bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
                  title="Replace media"
                >
                  {mobile ? <Camera className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                </button>
              )}
            </div>

            {mode === 'story' ? (
              <button
                type="button"
                onClick={handlePublish}
                disabled={publishing}
                className="tc-btn-primary px-5 py-2 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                {publishing ? 'Sharing...' : 'Share Daily Drop'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStep('details')}
                className="tc-btn-primary px-5 py-2 text-xs font-bold flex items-center gap-1.5"
              >
                <span>Next</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Automatic Song Lyrics & Style Editor when a song is selected in Story mode */}
          {mode === 'story' && selectedMusic && (
            <div className="px-4 py-3 border-t border-[var(--tc-border)] bg-[var(--tc-accent-soft)]/40 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Music2 className="w-3.5 h-3.5 text-[var(--tc-accent)]" />
                  {lyricsLoading
                    ? `Fetching lyrics for “${selectedMusic.title}”…`
                    : lyricsError
                    ? lyricsError
                    : `Auto-lyrics for “${selectedMusic.title}”`}
                </span>
                {!lyricsLoading && lyricsSnippet.trim() && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer shrink-0">
                    <span>Show</span>
                    <input
                      type="checkbox"
                      checked={includeLyrics}
                      onChange={(e) => setIncludeLyrics(e.target.checked)}
                      className="accent-[var(--tc-accent)] w-4 h-4"
                    />
                  </label>
                )}
              </div>

              {!lyricsLoading && includeLyrics && lyricsSnippet.trim() && (
                <div className="space-y-3">
                  {/* Pick which lines from the auto-fetched lyrics to display */}
                  {fetchedLyricsLines.length > 2 && (
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold text-[var(--tc-muted)]">Choose lyric lines</span>
                      <div className="flex gap-1.5 overflow-x-auto pb-1">
                        {Array.from({ length: Math.min(8, Math.ceil(fetchedLyricsLines.length / 2)) }).map((_, i) => {
                          const start = i * 2;
                          const pair = fetchedLyricsLines.slice(start, start + 2).join('\n');
                          const active = selectedLyricIdx === i;
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => {
                                setSelectedLyricIdx(i);
                                setLyricsSnippet(pair);
                              }}
                              className={`shrink-0 max-w-[190px] text-left px-2.5 py-1.5 rounded-xl border text-[10px] leading-snug transition ${
                                active
                                  ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] font-bold'
                                  : 'border-[var(--tc-border)] bg-[var(--tc-surface)] text-[var(--tc-ink)] hover:border-[var(--tc-accent)]/60'
                              }`}
                            >
                              <div className="line-clamp-2">{pair}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Style Editor: Background, Color, Size, Font Style, Animation, Vertical Position */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-[var(--tc-border)]/70">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[var(--tc-muted)]">Lyrics Backdrop</span>
                      <div className="flex items-center gap-1.5">
                        {(['dark', 'lime', 'light', 'none'] as const).map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setLyricsBg(b)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold capitalize border ${
                              lyricsBg === b
                                ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                                : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                            }`}
                          >
                            {b === 'none' ? 'Plain' : b}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[var(--tc-muted)]">Text Color &amp; Style</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['#ffffff', '#a3e635', '#facc15', '#38bdf8', '#fb7185'].map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setLyricsColor(c)}
                            className={`w-5 h-5 rounded-full border-2 ${
                              lyricsColor === c ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            style={{ backgroundColor: c }}
                            aria-label={`Lyrics color ${c}`}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => setLyricsFontStyle((s) => (s === 'italic' ? 'normal' : 'italic'))}
                          className="ml-1 px-2 py-0.5 rounded-lg border border-[var(--tc-border)] bg-[var(--tc-surface)] text-[10px] font-bold"
                        >
                          {lyricsFontStyle === 'italic' ? 'Italic' : 'Normal'}
                        </button>
                      </div>
                    </div>

                    <label className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                        <span>Lyrics Size</span>
                        <span className="font-mono font-bold text-[var(--tc-ink)]">{lyricsFontSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={11}
                        max={26}
                        value={lyricsFontSize}
                        onChange={(e) => setLyricsFontSize(Number(e.target.value))}
                        className="w-full accent-[var(--tc-accent)]"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                        <span>Vertical Position</span>
                        <span className="font-mono font-bold text-[var(--tc-ink)]">{lyricsYPct}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={88}
                        value={lyricsYPct}
                        onChange={(e) => setLyricsYPct(Number(e.target.value))}
                        className="w-full accent-[var(--tc-accent)]"
                      />
                    </label>

                    <div className="sm:col-span-2 space-y-1">
                      <span className="text-[11px] font-bold text-[var(--tc-muted)]">Lyrics Animation</span>
                      <div className="flex flex-wrap gap-1.5">
                        {TEXT_ANIMATIONS.map((anim) => (
                          <button
                            key={anim.id}
                            type="button"
                            onClick={() => setLyricsAnimation(anim.id)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                              lyricsAnimation === anim.id
                                ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                                : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                            }`}
                          >
                            {anim.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Story Caption with @mention autocomplete */}
          {mode === 'story' && (
            <div className="px-4 py-3 border-t border-[var(--tc-border)] space-y-2">
              <label className="block text-[11px] font-bold text-[var(--tc-muted)]">
                Story Caption (type @ to mention friends)
              </label>
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a caption or mention @friend..."
                className="tc-input w-full px-3.5 py-2 text-xs"
              />
              {mentionSuggestions.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {mentionSuggestions.map((u) => (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => setCaption((prev) => prev.replace(/@([a-zA-Z0-9_]*)$/, `@${u.username} `))}
                      className="px-2.5 py-1 rounded-full bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] text-[11px] font-semibold whitespace-nowrap hover:border-[var(--tc-accent)]"
                    >
                      @{u.username}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Edit Panel: Crop, Filters, Brightness, Contrast, Saturation, Warmth, Hue Coloring */}
          {activeTool === 'edit' && (
            <div className="p-4 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)]/50 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Crop, Filters &amp; Coloring</span>
                <button
                  type="button"
                  onClick={() => setImageEdit(DEFAULT_IMAGE_EDIT)}
                  className="text-[11px] text-[var(--tc-accent)] flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3 h-3" /> Reset
                </button>
              </div>

              {/* Crop Aspect Ratio & Zoom */}
              <div className="space-y-2 pb-2 border-b border-[var(--tc-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[var(--tc-muted)] flex items-center gap-1">
                    <Crop className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Crop Ratio
                  </span>
                  <span className="text-[11px] text-[var(--tc-muted)]">Zoom {(imageEdit.cropZoom || 1).toFixed(1)}×</span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {CROP_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setImageEdit({ ...imageEdit, cropAspect: c.id })}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        (imageEdit.cropAspect || 'original') === c.id
                          ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                          : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.05}
                  value={imageEdit.cropZoom || 1}
                  onChange={(e) => setImageEdit({ ...imageEdit, cropZoom: Number(e.target.value) })}
                  className="w-full accent-[var(--tc-accent)]"
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {IMAGE_FILTER_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setImageEdit({ ...DEFAULT_IMAGE_EDIT, ...preset.edit })}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap border transition-colors ${
                      imageEdit.filter === preset.id
                        ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                        : 'border-[var(--tc-border)] bg-[var(--tc-surface)] text-[var(--tc-ink)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Brightness</span>
                    <span>{imageEdit.brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    value={imageEdit.brightness}
                    onChange={(e) => setImageEdit({ ...imageEdit, filter: 'custom', brightness: Number(e.target.value) })}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Contrast</span>
                    <span>{imageEdit.contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    value={imageEdit.contrast}
                    onChange={(e) => setImageEdit({ ...imageEdit, filter: 'custom', contrast: Number(e.target.value) })}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Saturation</span>
                    <span>{imageEdit.saturate}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={imageEdit.saturate}
                    onChange={(e) => setImageEdit({ ...imageEdit, filter: 'custom', saturate: Number(e.target.value) })}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>

                <label className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Warmth</span>
                    <span>{imageEdit.warmth}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={60}
                    value={imageEdit.warmth}
                    onChange={(e) => setImageEdit({ ...imageEdit, filter: 'custom', warmth: Number(e.target.value) })}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Coloring (Hue Shift)</span>
                    <span>{imageEdit.hueRotate}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={imageEdit.hueRotate}
                    onChange={(e) => setImageEdit({ ...imageEdit, filter: 'custom', hueRotate: Number(e.target.value) })}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Text Tool Panel (for Stories — draggable, numeric size, animations, colors, backdrops) */}
          {mode === 'story' && activeTool === 'text' && (
            <div className="p-4 border-t border-[var(--tc-border)] bg-[var(--tc-surface-muted)]/50 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--tc-muted)]">Drag text on the canvas to position anywhere</span>
                <button
                  type="button"
                  onClick={() => {
                    setOverlayXPct(50);
                    setOverlayYPct(50);
                  }}
                  className="text-[11px] font-bold text-[var(--tc-accent)] hover:underline"
                >
                  Center
                </button>
              </div>

              <input
                type="text"
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Type text to place on your story..."
                className="tc-input w-full px-3.5 py-2 text-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {(['lime', 'dark', 'light', 'none'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setOverlayBg(b)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border ${
                        overlayBg === b
                          ? 'border-[var(--tc-accent)] bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                          : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                      }`}
                    >
                      {b === 'none' ? 'Plain' : b}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {['#ffffff', '#a3e635', '#facc15', '#38bdf8', '#fb7185'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => {
                        setOverlayColor(c);
                        if (overlayBg !== 'none') setOverlayBg('none');
                      }}
                      className={`w-6 h-6 rounded-full border-2 ${
                        overlayColor === c && overlayBg === 'none' ? 'border-white scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              </div>

              {/* Numeric Font Size Slider + +/- Stepper */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--tc-muted)]">
                  <span>Text Size</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOverlayFontSize((s) => Math.max(12, s - 2))}
                      className="w-6 h-6 rounded-md bg-[var(--tc-surface)] border border-[var(--tc-border)] flex items-center justify-center hover:border-[var(--tc-accent)]"
                      aria-label="Decrease text size"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="font-mono font-bold text-[var(--tc-ink)] w-10 text-center">{overlayFontSize}px</span>
                    <button
                      type="button"
                      onClick={() => setOverlayFontSize((s) => Math.min(72, s + 2))}
                      className="w-6 h-6 rounded-md bg-[var(--tc-surface)] border border-[var(--tc-border)] flex items-center justify-center hover:border-[var(--tc-accent)]"
                      aria-label="Increase text size"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={12}
                  max={72}
                  value={overlayFontSize}
                  onChange={(e) => setOverlayFontSize(Number(e.target.value))}
                  className="w-full accent-[var(--tc-accent)]"
                />
              </div>

              {/* Text Animation / Transition Picker */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-[var(--tc-muted)] flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Text Animation
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {TEXT_ANIMATIONS.map((anim) => (
                    <button
                      key={anim.id}
                      type="button"
                      onClick={() => setOverlayAnimation(anim.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        overlayAnimation === anim.id
                          ? 'border-[var(--tc-accent)] bg-[var(--tc-accent-soft)] text-[var(--tc-accent)]'
                          : 'border-[var(--tc-border)] bg-[var(--tc-surface)]'
                      }`}
                    >
                      {anim.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Horizontal (X)</span>
                    <span>{overlayXPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={92}
                    value={overlayXPct}
                    onChange={(e) => setOverlayXPct(Number(e.target.value))}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[var(--tc-muted)]">
                    <span>Vertical (Y)</span>
                    <span>{overlayYPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={overlayYPct}
                    onChange={(e) => setOverlayYPct(Number(e.target.value))}
                    className="w-full accent-[var(--tc-accent)]"
                  />
                </label>
              </div>

              {mediaType === 'none' && (
                <div>
                  <div className="text-[11px] text-[var(--tc-muted)] mb-1.5">Daily Drop Backdrop</div>
                  <div className="flex items-center gap-2">
                    {MOOD_GRADIENTS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setGradient(g.css)}
                        className={`w-8 h-8 rounded-full border-2 ${
                          gradient === g.css ? 'border-[var(--tc-accent)] scale-110' : 'border-transparent'
                        }`}
                        style={{ background: g.css }}
                        title={g.label}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* STEP 2 for Posts & Reels: Caption / Prompt displayed BELOW the post */
        <div className="tc-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep('media')}
              className="flex items-center gap-1.5 text-xs font-bold text-[var(--tc-muted)] hover:text-[var(--tc-ink)]"
            >
              <ArrowLeft className="w-4 h-4" /> Back to edit
            </button>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--tc-accent)]">
              Step 2 · Write caption
            </span>
          </div>

          {mediaUrl && (
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--tc-surface-muted)]">
              {mediaType === 'image' ? (
                <img
                  src={mediaUrl}
                  alt=""
                  className="w-16 h-16 rounded-lg object-cover shrink-0"
                  style={{ filter: buildImageFilterCss(imageEdit) }}
                />
              ) : (
                <video src={mediaUrl} className="w-16 h-16 rounded-lg object-cover shrink-0" />
              )}
              <div className="min-w-0 text-xs">
                <div className="font-bold">Ready to share</div>
                <div className="text-[var(--tc-muted)] truncate">
                  {selectedMusic ? `♪ ${selectedMusic.title} — ${selectedMusic.artist}` : 'No song attached'}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1.5">
              Caption / Prompt (shown below your post)
            </label>
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={4}
              placeholder="Write something about this moment, ask a question, or add your vibe..."
              className="tc-input w-full px-3.5 py-2.5 text-sm resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--tc-muted)] mb-1">Tags</label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="music, lime, vibes"
                className="tc-input w-full px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--tc-muted)] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="tc-input w-full px-3 py-2 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--tc-border)]">
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as any)}
              className="tc-input px-3 py-2 text-xs"
            >
              <option value="public">Public (Everyone)</option>
              <option value="followers">Followers only</option>
              <option value="private">Only me</option>
            </select>

            <label className="flex items-center gap-2 text-xs text-[var(--tc-muted)] cursor-pointer">
              <input
                type="checkbox"
                checked={allowDownload}
                onChange={(e) => setAllowDownload(e.target.checked)}
                className="accent-[var(--tc-accent)]"
              />
              <span>Allow downloads</span>
            </label>
          </div>

          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="tc-btn-primary w-full py-3 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            {publishing ? 'Publishing...' : `Publish ${mode === 'reel' ? 'Reel' : 'Post'}`}
          </button>
        </div>
      )}

      <MusicPickerModal
        open={musicOpen}
        onClose={() => setMusicOpen(false)}
        selectedTrack={selectedMusic}
        onSelect={setSelectedMusic}
      />
    </div>
  );
}
