import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Guard against blank screen when a stale cached HTML/Service Worker requests an old JS/CSS bundle hash
if (typeof window !== 'undefined') {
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
}

// Register Service Worker so browsers recognize teenConn as an installable PWA (production only)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', type: 'classic' })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
