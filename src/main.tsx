import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { installPlatformShims } from './platform';
import { installGlobalErrorHandlers } from './net/errorReporter';
import App from './App';

installPlatformShims();
installGlobalErrorHandlers();

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  import.meta.env.PROD
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
