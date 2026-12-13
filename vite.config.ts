import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

/**
 * Precarga (sin ejecutar) la primera pantalla: las importaciones del arranque y el Laboratorio con
 * sus dependencias. Sin esto el navegador las descubre una a una, cada una tras la anterior, y en
 * una red lenta la primera pintura espera varias idas y vueltas (ADR 0033).
 */
function preloadFirstScreen(): Plugin {
  return {
    name: 'pianolab-preload-first-screen',
    transformIndexHtml: {
      order: 'post',
      handler(_html, context) {
        const bundle = context.bundle;
        if (!bundle) return [];
        const chunks = Object.values(bundle).filter((item) => item.type === 'chunk');
        const byName = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
        const roots = chunks.filter(
          (chunk) =>
            chunk.isEntry || /\/surfaces\/Laboratorio\.svelte$/.test(chunk.facadeModuleId ?? ''),
        );
        const reach = (start: string[]) => {
          const seen = new Set<string>();
          const visit = (name: string) => {
            if (seen.has(name)) return;
            seen.add(name);
            for (const dep of byName.get(name)?.imports ?? []) visit(dep);
          };
          start.forEach(visit);
          return seen;
        };
        // Vite ya anuncia lo que importa la entrada: aquí solo se añade lo del Laboratorio.
        const boot = reach(roots.filter((chunk) => chunk.isEntry).map((chunk) => chunk.fileName));
        const lab = reach(roots.filter((chunk) => !chunk.isEntry).map((chunk) => chunk.fileName));
        return [...lab]
          .filter((name) => !boot.has(name))
          .sort()
          .map((name) => ({
            tag: 'link',
            attrs: { rel: 'modulepreload', crossorigin: '', href: `/${name}` },
            injectTo: 'head' as const,
          }));
      },
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    svelte(),
    tailwindcss(),
    preloadFirstScreen(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'PianoLab',
        short_name: 'PianoLab',
        description: 'Aprende piano con acordes: visualízalos, entiéndelos y tócalos.',
        lang: 'es',
        dir: 'ltr',
        display: 'standalone',
        orientation: 'any',
        categories: ['education', 'music'],
        // Deben coincidir con --pl-bg de cada tema (src/ui/theme/tokens.css).
        background_color: '#f6f7fb',
        theme_color: '#f6f7fb',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        // Los samples (piano y banda) quedan fuera del precache y se guardan al usarlos (ADR 0003 y 0021).
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/samples/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'pianolab-samples',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 100 },
            },
          },
        ],
      },
    }),
  ],
  resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
  },
});
