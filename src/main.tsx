import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { installPlatformShims } from './platform';
import App from './App';

installPlatformShims();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
