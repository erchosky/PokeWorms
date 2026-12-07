import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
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
