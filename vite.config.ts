import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Injects local dev server endpoints (localhost:2567) or explicit VITE_ONLINE_SERVER_URL
 * into the HTML CSP only when needed, keeping production CSP strict and minimal.
 */
function cspPlugin(): Plugin {
  let isDev = false;
  let extraConnect = '';
  return {
    name: 'pokeworms-csp',
    configResolved(config) {
      isDev = config.command === 'serve';
      const custom = (config.env?.VITE_ONLINE_SERVER_URL || '').trim();
      if (custom) {
        try {
          const u = new URL(custom);
          const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
          extraConnect = ` ${u.origin} ${wsProto}//${u.host}`;
        } catch {
          extraConnect = '';
        }
      }
    },
    transformIndexHtml(html) {
      const devConnect = isDev
        ? ' http://localhost:2567 ws://localhost:2567 http://127.0.0.1:2567 ws://127.0.0.1:2567'
        : '';
      const additions = `${devConnect}${extraConnect}`;
      if (!additions) return html;
      return html.replace("connect-src 'self' ws: wss:;", `connect-src 'self'${additions} ws: wss:;`);
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cspPlugin()],
  build: {
    // Transpile for older-but-common browsers too (iOS 15 Safari on iPhone 13, older Android WebViews,
    // Samsung Internet, Firefox ESR). CSS from Tailwind already ships its own fallbacks.
    target: ['es2020', 'safari15', 'ios15', 'chrome90', 'edge90', 'firefox90'],
    cssTarget: ['safari15', 'ios15', 'chrome90', 'edge90', 'firefox90'],
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/framer-motion')) {
            return 'vendor-motion';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/zustand')
          ) {
            return 'vendor-react';
          }
        },
      },
    },
  },
});
