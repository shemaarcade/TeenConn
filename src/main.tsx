import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

function showBootFallback(message: string) {
  const root = document.getElementById('root');
  if (!root || root.childElementCount > 0) return;
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#080a08;color:#f4f4f5;font-family:system-ui,-apple-system,sans-serif;';
  const card = document.createElement('div');
  card.style.cssText =
    'max-width:420px;width:100%;background:#111510;border:1px solid rgba(163,230,53,0.35);border-radius:20px;padding:24px;text-align:center;';
  const title = document.createElement('h1');
  title.textContent = 'teenConn had trouble loading';
  title.style.cssText = 'margin:0 0 8px;font-size:18px;font-weight:700;color:#fff;';
  const desc = document.createElement('p');
  desc.textContent = message || 'Please refresh the page to clear cached files and try again.';
  desc.style.cssText = 'margin:0 0 16px;font-size:13px;line-height:1.5;color:#a1a1aa;word-break:break-word;';
  const btn = document.createElement('button');
  btn.textContent = 'Reload App';
  btn.style.cssText =
    'border:none;border-radius:9999px;padding:10px 22px;background:#a3e635;color:#050605;font-size:13px;font-weight:700;cursor:pointer;';
  btn.onclick = () => {
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then((regs) => {
          Promise.all(regs.map((r) => r.unregister())).finally(() => window.location.reload());
        });
        return;
      }
    } catch {
      // ignore
    }
    window.location.reload();
  };
  card.append(title, desc, btn);
  wrap.append(card);
  root.replaceChildren(wrap);
}

// Guard against blank screen when a stale cached HTML/Service Worker requests an old JS/CSS bundle hash
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    showBootFallback(event?.message || 'A startup script error occurred.');
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = (event?.reason as Error)?.message || String(event?.reason || '');
    showBootFallback(reason || 'A startup error occurred.');
  });
  window.addEventListener('vite:preloadError', () => {
    try {
      const key = 'tc_chunk_reload_once';
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1');
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistrations().then((regs) => {
            Promise.all(regs.map((r) => r.unregister())).finally(() => window.location.reload());
          });
          return;
        }
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });

  // Preview/local hosts should clear old service workers & workbox caches so updates appear immediately
  const host = window.location.hostname;
  const isPreviewOrLocal =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('ais-dev-') ||
    host.startsWith('ais-pre-');

  if ('serviceWorker' in navigator) {
    if (isPreviewOrLocal || !import.meta.env.PROD) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister().catch(() => {}));
      }).catch(() => {});
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys.forEach((k) => {
            if (/workbox|vite-pwa|precache|teenconn/i.test(k)) {
              caches.delete(k).catch(() => {});
            }
          });
        }).catch(() => {});
      }
    } else {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('/sw.js', { scope: '/', type: 'classic' })
          .then((reg) => reg.update().catch(() => {}))
          .catch(() => {});
      });
    }
  }
}

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('Missing #root container.');
  }
  createRoot(rootEl).render(<App />);
} catch (err) {
  showBootFallback((err as Error)?.message || 'Failed to mount teenConn.');
}
