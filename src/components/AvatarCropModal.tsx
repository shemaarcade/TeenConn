import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Move, RotateCw, SlidersHorizontal, Undo2, X, ZoomIn } from 'lucide-react';

interface AvatarCropModalProps {
  file: File;
  onCancel: () => void;
  onSave: (croppedFile: File) => Promise<void>;
}

type FilterPreset = {
  id: string;
  label: string;
  brightness: number;
  contrast: number;
  saturate: number;
  sepia: number;
};

const FILTER_PRESETS: FilterPreset[] = [
  { id: 'normal', label: 'Original', brightness: 100, contrast: 100, saturate: 100, sepia: 0 },
  { id: 'crisp', label: 'Crisp', brightness: 104, contrast: 118, saturate: 115, sepia: 0 },
  { id: 'warm', label: 'Warm', brightness: 105, contrast: 106, saturate: 112, sepia: 28 },
  { id: 'bw', label: 'Mono', brightness: 106, contrast: 120, saturate: 0, sepia: 0 },
  { id: 'vivid', label: 'Vivid', brightness: 103, contrast: 112, saturate: 145, sepia: 0 },
];

const VIEWPORT_SIZE = 240; // px preview circle size
const OUTPUT_SIZE = 512;   // px exported square avatar

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({ file, onCancel, onSave }) => {
  const [imageUrl, setImageUrl] = useState('');
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturate, setSaturate] = useState(100);
  const [sepia, setSepia] = useState(0);
  const [activePreset, setActivePreset] = useState('normal');
  const [showAdjust, setShowAdjust] = useState(false);
  const [saving, setSaving] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const effectiveSize = useCallback(
    (rot: number) => {
      const swapped = rot % 180 !== 0;
      return {
        ew: swapped ? natSize.h : natSize.w,
        eh: swapped ? natSize.w : natSize.h,
      };
    },
    [natSize]
  );

  // Base scale so the image always covers the circular viewport even at zoom = 1
  const getBaseScale = useCallback(
    (rot: number) => {
      const { ew, eh } = effectiveSize(rot);
      if (!ew || !eh) return 1;
      return Math.max(VIEWPORT_SIZE / ew, VIEWPORT_SIZE / eh);
    },
    [effectiveSize]
  );

  const clampOffset = useCallback(
    (x: number, y: number, z: number, rot: number) => {
      const { ew, eh } = effectiveSize(rot);
      if (!ew || !eh) return { x: 0, y: 0 };
      const scale = getBaseScale(rot) * z;
      const maxX = Math.max(0, (ew * scale - VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (eh * scale - VIEWPORT_SIZE) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      };
    },
    [effectiveSize, getBaseScale]
  );

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    setNatSize({ w: img.naturalWidth, h: img.naturalHeight });
    setOffset({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom, rotation));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleZoomChange = (nextZoom: number) => {
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom, rotation));
  };

  const handleRotate = () => {
    const nextRot = (rotation + 90) % 360;
    setRotation(nextRot);
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRot));
  };

  const applyPreset = (p: FilterPreset) => {
    setActivePreset(p.id);
    setBrightness(p.brightness);
    setContrast(p.contrast);
    setSaturate(p.saturate);
    setSepia(p.sepia);
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
    applyPreset(FILTER_PRESETS[0]);
  };

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img || !natSize.w || !natSize.h || saving) return;
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const ratio = OUTPUT_SIZE / VIEWPORT_SIZE;
      const scale = getBaseScale(rotation) * zoom * ratio;

      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) sepia(${sepia}%)`;
      ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(scale, scale);
      ctx.drawImage(img, -natSize.w / 2, -natSize.h / 2, natSize.w, natSize.h);
      ctx.restore();

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Could not export image');
      const croppedFile = new File([blob], 'profile-avatar.jpg', { type: 'image/jpeg' });
      await onSave(croppedFile);
    } finally {
      setSaving(false);
    }
  };

  const filterCss = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%) sepia(${sepia}%)`;
  const displayScale = getBaseScale(rotation) * zoom;

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md tc-card p-5 space-y-4 shadow-2xl border border-[var(--tc-accent)]/35 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display font-extrabold text-base leading-tight">Edit Profile Photo</h2>
            <p className="text-[11px] text-[var(--tc-muted)]">Drag to position inside the circle, zoom, or tune look</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-full hover:bg-[var(--tc-surface-muted)]"
            aria-label="Close photo editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Circular Crop Viewport */}
        <div className="flex flex-col items-center gap-2">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative rounded-2xl bg-[#070a06] border border-[var(--tc-border)] overflow-hidden touch-none cursor-grab active:cursor-grabbing select-none flex items-center justify-center"
            style={{ width: VIEWPORT_SIZE + 44, height: VIEWPORT_SIZE + 44 }}
          >
            {imageUrl && (
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Crop preview"
                draggable={false}
                onLoad={handleImageLoad}
                style={{
                  position: 'absolute',
                  width: natSize.w || undefined,
                  height: natSize.h || undefined,
                  maxWidth: 'none',
                  maxHeight: 'none',
                  transform: `translate(${offset.x}px, ${offset.y}px) rotate(${rotation}deg) scale(${displayScale})`,
                  transformOrigin: 'center center',
                  filter: filterCss,
                }}
              />
            )}

            {/* Dark vignette outside circular profile cut */}
            <div
              className="pointer-events-none absolute rounded-full border-2 border-[var(--tc-accent)]"
              style={{
                width: VIEWPORT_SIZE,
                height: VIEWPORT_SIZE,
                boxShadow: '0 0 0 999px rgba(0,0,0,0.62)',
              }}
            >
              {/* Subtle center alignment guides */}
              <div className="absolute inset-x-0 top-1/2 -translate-y-px h-px bg-white/20" />
              <div className="absolute inset-y-0 left-1/2 -translate-x-px w-px bg-white/20" />
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 text-[11px] text-[var(--tc-muted)]">
            <Move className="w-3.5 h-3.5 text-[var(--tc-accent)]" /> Drag image to set exact profile fit position
          </div>
        </div>

        {/* Zoom + Quick Actions */}
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <ZoomIn className="w-4 h-4 text-[var(--tc-accent)] shrink-0" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.02}
              value={zoom}
              onChange={(e) => handleZoomChange(Number(e.target.value))}
              className="flex-1 accent-[var(--tc-accent)]"
              aria-label="Zoom"
            />
            <span className="font-mono text-[11px] text-[var(--tc-muted)] w-9 text-right">
              {zoom.toFixed(1)}×
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRotate}
              className="tc-btn-ghost flex-1 py-2 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" /> Rotate 90°
            </button>
            <button
              type="button"
              onClick={() => setShowAdjust((v) => !v)}
              className={`flex-1 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition ${
                showAdjust
                  ? 'bg-[var(--tc-accent-soft)] border-[var(--tc-accent)] text-[var(--tc-accent)]'
                  : 'border-[var(--tc-border)] hover:bg-[var(--tc-surface-muted)] text-[var(--tc-ink)]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Tune Colors
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="tc-btn-ghost px-3 py-2 text-xs font-bold flex items-center justify-center gap-1"
              title="Reset adjustments"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Filter Presets */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {FILTER_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold border transition ${
                activePreset === p.id
                  ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] border-[var(--tc-accent)]'
                  : 'bg-[var(--tc-surface-muted)] border-[var(--tc-border)] text-[var(--tc-muted)] hover:text-[var(--tc-ink)]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Fine Adjustments */}
        {showAdjust && (
          <div className="rounded-2xl bg-[var(--tc-surface-muted)] border border-[var(--tc-border)] p-3 space-y-2.5 text-[11px]">
            <label className="flex items-center gap-3">
              <span className="w-20 font-semibold text-[var(--tc-muted)]">Brightness</span>
              <input
                type="range"
                min={60}
                max={150}
                value={brightness}
                onChange={(e) => {
                  setActivePreset('custom');
                  setBrightness(Number(e.target.value));
                }}
                className="flex-1 accent-[var(--tc-accent)]"
              />
              <span className="font-mono w-8 text-right">{brightness}%</span>
            </label>
            <label className="flex items-center gap-3">
              <span className="w-20 font-semibold text-[var(--tc-muted)]">Contrast</span>
              <input
                type="range"
                min={60}
                max={150}
                value={contrast}
                onChange={(e) => {
                  setActivePreset('custom');
                  setContrast(Number(e.target.value));
                }}
                className="flex-1 accent-[var(--tc-accent)]"
              />
              <span className="font-mono w-8 text-right">{contrast}%</span>
            </label>
            <label className="flex items-center gap-3">
              <span className="w-20 font-semibold text-[var(--tc-muted)]">Saturation</span>
              <input
                type="range"
                min={0}
                max={180}
                value={saturate}
                onChange={(e) => {
                  setActivePreset('custom');
                  setSaturate(Number(e.target.value));
                }}
                className="flex-1 accent-[var(--tc-accent)]"
              />
              <span className="font-mono w-8 text-right">{saturate}%</span>
            </label>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={saving}
            className="tc-btn-ghost px-4 py-2 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !natSize.w}
            className="tc-btn-primary px-5 py-2 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Check className="w-4 h-4" /> {saving ? 'Saving...' : 'Apply & Upload'}
          </button>
        </div>
      </div>
    </div>
  );
};
