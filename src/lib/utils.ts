import type { ImageEditState } from '../types';

export function formatRelativeTime(ts?: string | number | Date | null): string {
  if (ts === null || ts === undefined || ts === '') return 'just now';
  const date = ts instanceof Date ? ts : new Date(ts);
  if (Number.isNaN(date.getTime())) return 'just now';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (cleaned.length >= 3) return cleaned.slice(0, 30);
  return `user_${Math.random().toString(36).slice(2, 6)}`;
}

export function safeUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (trimmed.startsWith('/') || trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return undefined;
}

export function isMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

async function compressImageIfNeeded(file: File | Blob, mimeType: string): Promise<{ blob: Blob; mimeType: string }> {
  if (!mimeType.startsWith('image/') || mimeType === 'image/gif') {
    return { blob: file, mimeType };
  }
  // Only compress larger images or non-small files (> 350 KB)
  if (file.size < 350 * 1024 || typeof document === 'undefined') {
    return { blob: file, mimeType };
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const MAX_DIM = 1600;
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve({ blob: file, mimeType });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = mimeType === 'image/png' ? 'image/webp' : 'image/jpeg';
        canvas.toBlob(
          (compressed) => {
            URL.revokeObjectURL(objectUrl);
            if (compressed && compressed.size < file.size) {
              resolve({ blob: compressed, mimeType: outMime });
            } else {
              resolve({ blob: file, mimeType });
            }
          },
          outMime,
          0.82
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve({ blob: file, mimeType });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ blob: file, mimeType });
    };
    img.src = objectUrl;
  });
}

function postUploadWithXhr(
  payload: string,
  onProgress?: (pct: number) => void
): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload', true);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.withCredentials = true;
    xhr.timeout = 45000;
    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
    }
    xhr.onload = () => {
      let json: any = {};
      try {
        json = JSON.parse(xhr.responseText || '{}');
      } catch {
        json = {};
      }
      if (onProgress && xhr.status >= 200 && xhr.status < 300) onProgress(100);
      resolve({ status: xhr.status, json });
    };
    xhr.onerror = () => reject(new Error('Network error during upload.'));
    xhr.ontimeout = () => reject(new Error('Upload timed out.'));
    xhr.send(payload);
  });
}

export async function uploadMediaFile(
  file: File | Blob,
  fileName?: string,
  onProgress?: (pct: number) => void
): Promise<{ url: string; mediaType: 'image' | 'video' | 'audio' | 'document'; fileName?: string }> {
  const rawMime = (file.type || 'application/octet-stream').toLowerCase().split(';')[0].trim();
  const allowed = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'audio/webm',
    'audio/ogg',
    'audio/mpeg',
    'audio/mp4',
    'audio/aac',
    'audio/x-m4a',
    'audio/wav',
    'application/pdf',
    'text/plain',
    'application/json',
  ];
  const extFromName = (fileName || (file instanceof File ? file.name : '')).toLowerCase();
  const inferredAudio =
    extFromName.endsWith('.webm') && rawMime === 'application/octet-stream'
      ? 'audio/webm'
      : extFromName.endsWith('.m4a') || extFromName.endsWith('.mp4')
      ? 'audio/mp4'
      : extFromName.endsWith('.ogg')
      ? 'audio/ogg'
      : '';
  const candidateMime = rawMime === 'application/octet-stream' && inferredAudio ? inferredAudio : rawMime;
  const initialMime = allowed.includes(candidateMime) ? candidateMime : 'text/plain';

  const { blob: readyBlob, mimeType: effectiveMime } = await compressImageIfNeeded(file, initialMime);

  if (readyBlob.size > 9 * 1024 * 1024) {
    throw new Error('Please choose a file smaller than 9 MB.');
  }

  const dataBase64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(readyBlob);
  });

  const bodyStr = JSON.stringify({ mimeType: effectiveMime, dataBase64 });
  let result: { status: number; json: any };
  try {
    result = await postUploadWithXhr(bodyStr, onProgress);
    if (result.status >= 500) {
      result = await postUploadWithXhr(bodyStr, onProgress);
    }
  } catch {
    // One automatic retry on transient network glitch
    result = await postUploadWithXhr(bodyStr, onProgress);
  }

  if (result.status < 200 || result.status >= 300 || !result.json?.url) {
    throw new Error(result.json?.error || 'Upload failed.');
  }
  const mediaType = effectiveMime.startsWith('video/')
    ? 'video'
    : effectiveMime.startsWith('audio/')
    ? 'audio'
    : effectiveMime.startsWith('image/')
    ? 'image'
    : 'document';
  return {
    url: result.json.url as string,
    mediaType,
    fileName: fileName || (file instanceof File ? file.name : undefined),
  };
}

export async function uploadDataUrl(dataUrl: string, mimeType = 'image/jpeg'): Promise<string> {
  const resp = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mimeType, dataBase64: dataUrl }),
  });
  const json = await resp.json();
  if (!resp.ok || !json.url) throw new Error(json.error || 'Upload failed.');
  return json.url as string;
}

export const DEFAULT_IMAGE_EDIT: ImageEditState = {
  filter: 'none',
  brightness: 100,
  contrast: 100,
  saturate: 100,
  hueRotate: 0,
  warmth: 0,
};

export const IMAGE_FILTER_PRESETS: Array<{ id: string; label: string; edit: Partial<ImageEditState> }> = [
  { id: 'none', label: 'Original', edit: { filter: 'none', brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, warmth: 0 } },
  { id: 'vivid', label: 'Vivid', edit: { filter: 'vivid', brightness: 104, contrast: 112, saturate: 135, hueRotate: 0, warmth: 0 } },
  { id: 'lime-glow', label: 'Lime Glow', edit: { filter: 'lime-glow', brightness: 104, contrast: 106, saturate: 115, hueRotate: 14, warmth: 5 } },
  { id: 'film', label: '35mm Film', edit: { filter: 'film', brightness: 102, contrast: 108, saturate: 90, hueRotate: -4, warmth: 18 } },
  { id: 'noir', label: 'Noir', edit: { filter: 'noir', brightness: 98, contrast: 122, saturate: 0, hueRotate: 0, warmth: 0 } },
  { id: 'cool', label: 'Twilight', edit: { filter: 'cool', brightness: 96, contrast: 108, saturate: 95, hueRotate: -16, warmth: 0 } },
  { id: 'sunset', label: 'Warm', edit: { filter: 'sunset', brightness: 105, contrast: 105, saturate: 118, hueRotate: -6, warmth: 26 } },
  { id: 'fade', label: 'Fade', edit: { filter: 'fade', brightness: 108, contrast: 86, saturate: 85, hueRotate: 0, warmth: 10 } },
];

export function buildImageFilterCss(edit?: ImageEditState | null): string {
  if (!edit) return 'none';
  return `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturate}%) hue-rotate(${edit.hueRotate}deg) sepia(${edit.warmth}%)`;
}

export const CATEGORIES = [
  'Lifestyle',
  'Music',
  'Fashion',
  'Creativity',
  'Entertainment',
  'Technology',
  'Sports',
  'Food',
  'Learning',
] as const;

export const MOOD_GRADIENTS = [
  { id: 'lime-night', label: 'Electric Lime', css: 'linear-gradient(135deg, #1a2e05 0%, #65a30d 100%)' },
  { id: 'neon-acid', label: 'Acid Lime', css: 'linear-gradient(135deg, #0f172a 0%, #84cc16 100%)' },
  { id: 'emerald-glow', label: 'Emerald', css: 'linear-gradient(135deg, #064e3b 0%, #10b981 100%)' },
  { id: 'ocean-glass', label: 'Ocean', css: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 100%)' },
  { id: 'sunset-film', label: 'Sunset', css: 'linear-gradient(135deg, #881337 0%, #e11d48 100%)' },
  { id: 'slate-minimal', label: 'Noir', css: 'linear-gradient(135deg, #090b08 0%, #27272a 100%)' },
] as const;

export const DEFAULT_MOOD_PRESETS = [
  'Main character energy',
  'Just vibing',
  'Feeling myself',
  'Missing someone',
  'Good vibes only',
  'No words today',
  'Deep focus mode',
  'Late night playlist',
] as const;
