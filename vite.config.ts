/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * En Vercel, compilar sin la URL del backend publicaría una app sin servidor:
 * mejor que falle la compilación.
 */
const requireBackendUrlOnVercel: Plugin = {
  name: 'mastermax:require-convex-url',
  apply: 'build',
  configResolved(config) {
    if (process.env.VERCEL && !config.env.VITE_CONVEX_URL) {
      throw new Error(
        'Falta VITE_CONVEX_URL en Vercel. Defínela en Settings > Environment Variables con la ' +
          'URL del despliegue de Convex (termina en .convex.cloud) y vuelve a compilar.',
      );
    }
  },
};

export default defineConfig({
  plugins: [
    requireBackendUrlOnVercel,
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'favicon.svg'],
      manifest: {
        name: 'MasterMax',
        short_name: 'MasterMax',
        description: 'Tu mesa de rol, sincronizada.',
        lang: 'es',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#0b0c0f',
        background_color: '#0b0c0f',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  test: {
    projects: [
      {
        // Extracción del SRD (scripts/srd): Node puro.
        test: { name: 'srd', include: ['scripts/**/*.test.mjs'], environment: 'node' },
      },
      {
        // Interfaz: React + jsdom.
        extends: true,
        test: {
          name: 'src',
          include: ['src/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./src/test/setup.ts'],
          css: false,
        },
      },
      {
        // Funciones de Convex: convex-test necesita el entorno edge-runtime.
        test: {
          name: 'convex',
          include: ['convex/**/*.test.ts'],
          environment: 'edge-runtime',
          globals: true,
          setupFiles: ['./convex/test.mock.ts'],
          server: { deps: { inline: ['convex-test', '@convex-dev/auth'] } },
        },
      },
    ],
  },
});
