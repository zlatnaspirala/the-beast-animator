import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function readAppCacheConfig() {
  const cfgPath = path.resolve(__dirname, 'app-cache.config.json');
  if (fs.existsSync(cfgPath)) {
    try {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        cachePrefix: string;
        cacheVersion: number;
        semver: string;
      };
    } catch {
      // fallback below
    }
  }
  return {
    cachePrefix: 'beast-animator',
    cacheVersion: 1,
    semver: '1.0.0',
  };
}

function listFilesRelative(dirPath: string, urlPrefix: string): string[] {
  if (!fs.existsSync(dirPath)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, {withFileTypes: true})) {
    if (entry.isDirectory()) {
      results.push(
        ...listFilesRelative(
          path.join(dirPath, entry.name),
          `${urlPrefix}/${entry.name}`,
        ),
      );
    } else if (entry.isFile() && !entry.name.endsWith('.map')) {
      results.push(`${urlPrefix}/${entry.name}`);
    }
  }
  return results;
}

export default defineConfig(() => {
  const appCacheConfig = readAppCacheConfig();

  return {
    define: {
      __APP_CACHE_VERSION__: JSON.stringify(appCacheConfig.cacheVersion),
      __APP_CACHE_PREFIX__: JSON.stringify(appCacheConfig.cachePrefix),
      __APP_SEMVER__: JSON.stringify(appCacheConfig.semver),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      // Serves @mediapipe/tasks-vision WASM binaries at /mediapipe/wasm in dev and copies to dist on build.
      {
        name: 'mediapipe-wasm-assets',
        configureServer(server) {
          const wasmDir = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
          server.middlewares.use('/mediapipe/wasm', (req, res, next) => {
            const cleanUrl = (req.url || '').split('?')[0].replace(/^\/+/, '');
            if (!cleanUrl || cleanUrl.includes('..')) return next();
            const target = path.join(wasmDir, cleanUrl);
            if (fs.existsSync(target)) {
              const stat = fs.statSync(target);
              if (stat.isFile()) {
                const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
                if (req.headers['if-none-match'] === etag) {
                  res.statusCode = 304;
                  res.end();
                  return;
                }
                res.statusCode = 200;
                if (target.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
                else if (target.endsWith('.js')) res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                res.setHeader('Content-Length', String(stat.size));
                res.setHeader('ETag', etag);
                res.setHeader('Cache-Control', 'public, max-age=86400');
                res.setHeader('Access-Control-Allow-Origin', '*');
                const stream = fs.createReadStream(target);
                stream.on('error', () => {
                  if (!res.headersSent) res.statusCode = 500;
                  res.end();
                });
                req.on('close', () => stream.destroy());
                stream.pipe(res);
                return;
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const wasmSrc = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
          const wasmDest = path.resolve(__dirname, 'dist/mediapipe/wasm');
          if (fs.existsSync(wasmSrc)) {
            fs.cpSync(wasmSrc, wasmDest, {recursive: true, force: true});
          }
        },
      },
      // Stamps version & built precache asset manifest into /sw.js for dev & dist builds.
      {
        name: 'beast-app-cache-sw',
        configureServer(server) {
          server.middlewares.use('/sw.js', (_req, res, next) => {
            const swPath = path.resolve(__dirname, 'public/sw.js');
            if (!fs.existsSync(swPath)) return next();
            const liveCfg = readAppCacheConfig();
            let swCode = fs.readFileSync(swPath, 'utf8');
            swCode = swCode
              .replace(/const CACHE_PREFIX = '[^']*';/, `const CACHE_PREFIX = '${liveCfg.cachePrefix}';`)
              .replace(/const CACHE_BASE_VERSION = \d+;/, `const CACHE_BASE_VERSION = ${liveCfg.cacheVersion};`)
              .replace(/const APP_SEMVER = '[^']*';/, `const APP_SEMVER = '${liveCfg.semver}';`);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.end(swCode);
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const swDest = path.resolve(distDir, 'sw.js');
          if (!fs.existsSync(swDest)) return;
          const liveCfg = readAppCacheConfig();

          const builtAssets = listFilesRelative(path.join(distDir, 'assets'), '/assets');
          const wasmAssets = listFilesRelative(path.join(distDir, 'mediapipe/wasm'), '/mediapipe/wasm');
          const precacheList = Array.from(
            new Set([
              '/',
              '/manifest.webmanifest',
              '/icon.svg',
              '/pwa-192x192.png',
              '/pwa-512x512.png',
              '/apple-touch-icon.png',
              ...builtAssets,
              ...wasmAssets,
            ]),
          );

          let swCode = fs.readFileSync(swDest, 'utf8');
          swCode = swCode
            .replace(/const CACHE_PREFIX = '[^']*';/, `const CACHE_PREFIX = '${liveCfg.cachePrefix}';`)
            .replace(/const CACHE_BASE_VERSION = \d+;/, `const CACHE_BASE_VERSION = ${liveCfg.cacheVersion};`)
            .replace(/const APP_SEMVER = '[^']*';/, `const APP_SEMVER = '${liveCfg.semver}';`)
            .replace(
              /const PRECACHE_ASSETS = \[[\s\S]*?\];/,
              `const PRECACHE_ASSETS = ${JSON.stringify(precacheList, null, 2)};`,
            );
          fs.writeFileSync(swDest, swCode, 'utf8');
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
