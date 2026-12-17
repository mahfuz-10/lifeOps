import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { noticeApi } from './server/vitePlugin';

// LifeOps v2 · Shapla Aurora
// The service worker precaches the whole app (fonts included), so the crisis
// screens and the Medical ID still open without a connection.
export default defineConfig(({ mode }) => {
  // server-only secrets from .env.local (ANTHROPIC_API_KEY); never exposed to the app bundle
  for (const [k, v] of Object.entries(loadEnv(mode, process.cwd(), ['ANTHROPIC_', 'SUPABASE_', 'VITE_SUPABASE_', 'SMS_', 'CRON_', 'LIFEOPS_', 'VAPID_', 'BLOOD_', 'GEMINI_', 'NOTICE_']))) process.env[k] ??= v;
  return {
  plugins: [
    noticeApi(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'LifeOps — From notice to done',
        short_name: 'LifeOps',
        description: 'LifeOps turns official notices into clear step-by-step plans, keeps your documents ready, reminds you before every deadline, and gets you help fast in an emergency. In English and Bangla.',
        lang: 'en',
        dir: 'ltr',
        theme_color: '#06070F',
        background_color: '#06070F',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//],
        importScripts: ['sw-notify.js'],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // React and the router change rarely: their own file stays cached across app updates
        codeSplitting: { groups: [{ name: 'vendor', test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ }] },
      },
    },
  },
  server: { port: 5173 },
  preview: { port: 4173 },
  };
});
