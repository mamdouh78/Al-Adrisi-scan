import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Clean transient cache-busting query param after hard update reload
if (typeof window !== 'undefined') {
  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.has('_v')) {
      currentUrl.searchParams.delete('_v');
      const cleaned =
        currentUrl.pathname +
        (currentUrl.searchParams.toString() ? `?${currentUrl.searchParams.toString()}` : '') +
        currentUrl.hash;
      window.history.replaceState(null, '', cleaned);
    }
  } catch {
    // ignore URL errors
  }
}

// Ensure stale development Service Workers never cache outdated preview builds,
// and reload once in production when a new Service Worker claims control.
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const isDevHost =
    import.meta.env.DEV || window.location.hostname.startsWith('ais-dev-');
  if (isDevHost) {
    navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        const hadController = Boolean(navigator.serviceWorker.controller);
        let unregisteredAny = false;
        for (const reg of regs) {
          const ok = await reg.unregister().catch(() => false);
          if (ok) unregisteredAny = true;
        }
        if ('caches' in window) {
          const keys = await caches.keys().catch(() => []);
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if ((hadController || unregisteredAny) && !sessionStorage.getItem('idrisi_dev_sw_cleared')) {
          sessionStorage.setItem('idrisi_dev_sw_cleared', '1');
          window.location.reload();
        }
      })
      .catch(() => {});
  } else if (navigator.serviceWorker.controller) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing || sessionStorage.getItem('idrisi_sw_reloaded')) return;
      refreshing = true;
      sessionStorage.setItem('idrisi_sw_reloaded', '1');
      window.location.reload();
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
