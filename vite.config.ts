import fs from 'node:fs';
import path from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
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

/**
 * Writes a `.br` and a `.gz` twin next to every bundle, so neither Node (server/precompressedStatic.ts)
 * nor a proxy spends CPU compressing them while matches are running.
 */
function precompressPlugin(): Plugin {
  let assets = '';
  return {
    name: 'pokeworms-precompress',
    apply: 'build',
    configResolved(config) {
      assets = path.resolve(config.root, config.build.outDir, config.build.assetsDir);
    },
    closeBundle() {
      if (!fs.existsSync(assets)) return;
      for (const file of fs.readdirSync(assets)) {
        if (!/\.(js|css|svg|json)$/.test(file)) continue;
        const full = path.join(assets, file);
        const raw = fs.readFileSync(full);
        if (raw.length < 1024) continue;
        fs.writeFileSync(`${full}.br`, brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }));
        fs.writeFileSync(`${full}.gz`, gzipSync(raw, { level: 9 }));
      }
    },
  };
}

const CHUNK_NAMES = [
  'vendor-icons',
  'vendor-react',
  'vendor-three',
  'game-engine',
  'story-levels',
  'game-audio',
  'terrain-relief',
  'game-renderer',
  // Last: it imports shared renderer modules (quality, assets, rigs). Ranked above game-renderer
  // it claimed them, and the menu then preloaded it with Three.js for every player.
  'gpu-renderer',
] as const;

function chunkFor(id: string): (typeof CHUNK_NAMES)[number] | undefined {
  if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
  if (id.includes('node_modules/react') || id.includes('node_modules/zustand')) return 'vendor-react';
  if (id.includes('node_modules/three')) return 'vendor-three';
  // The main menu's demo battle needs the engine at first paint, so these load eagerly anyway:
  // split them so they download in parallel and stay cached when only the UI changes.
  // engine <-> data import each other at runtime, so they share one chunk (no circular chunks)
  // The twenty story chapters and their runtime are fetched when the story opens (loadStoryLevels)
  if (/\/src\/data\/story\/(chapter\d+|storyLevels|storyBossLines)\.ts$/.test(id) || id.includes('/src/engine/story/')) {
    return 'story-levels';
  }
  if (id.includes('/src/engine/') || id.includes('/src/data/')) return 'game-engine';
  if (id.includes('/src/renderer/gpu/')) return 'gpu-renderer';
  // The optional WebGL passes stay behind TerrainFinish's successful context probe.
  if (id.includes('/src/renderer/gl/')) return 'terrain-relief';
  if (id.includes('/src/renderer/')) return 'game-renderer';
  if (id.includes('/src/audio/')) return 'game-audio';
  return undefined;
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), cspPlugin(), precompressPlugin()],
  build: {
    // Transpile for older-but-common browsers too (iOS 15 Safari on iPhone 13, older Android WebViews,
    // Samsung Internet, Firefox ESR). CSS from Tailwind already ships its own fallbacks.
    target: ['es2020', 'safari15', 'ios15', 'chrome90', 'edge90', 'firefox90'],
    cssTarget: ['safari15', 'ios15', 'chrome90', 'edge90', 'firefox90'],
    rolldownOptions: {
      output: {
        codeSplitting: {
          // A Rolldown group also takes the modules it imports, unless an earlier group already
          // claimed them. CHUNK_NAMES runs from libraries to app code, so each group gets a higher
          // priority than the ones after it: the engine stays out of story-levels without breaking
          // module execution order.
          groups: CHUNK_NAMES.map((name, i) => ({
            name,
            test: (id: string) => chunkFor(id) === name,
            priority: CHUNK_NAMES.length - i,
          })),
        },
      },
    },
  },
});
