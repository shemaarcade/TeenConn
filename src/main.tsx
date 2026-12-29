import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register Service Worker so browsers recognize teenConn as a fully installable PWA
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const swUrl = import.meta.env.PROD ? '/sw.js' : '/dev-sw.js?dev-sw';
    const swType = import.meta.env.PROD ? 'classic' : 'module';
    navigator.serviceWorker
      .register(swUrl, { scope: '/', type: swType })
      .catch(() => {
        // Fallback: try /sw.js silently if dev-sw isn't active
        if (!import.meta.env.PROD) {
          navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
        }
      });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
