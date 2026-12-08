import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { installPlatformShims } from './platform';
import { installGlobalErrorHandlers } from './net/errorReporter';
import App from './App';
import { captureInstallPrompt } from './ui/fullscreen';

installPlatformShims();
installGlobalErrorHandlers();
captureInstallPrompt();

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

// Owner-only admin panel: open the game with ?admin in the URL (needs the server's ADMIN_API_KEY)
const isAdminRoute =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('admin');
const AdminPanel = lazy(() => import('./ui/AdminPanel'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isAdminRoute ? (
      <Suspense fallback={null}>
        <AdminPanel />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
);
