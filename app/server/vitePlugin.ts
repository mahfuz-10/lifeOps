// Serves /api/notice and /api/ask from `vite` (dev) and `vite preview`, so the
// notice reader works locally exactly as it will on Vercel.
import type { Plugin } from 'vite';
import { handleAsk, handleNotice } from './http';

export function noticeApi(): Plugin {
  return {
    name: 'lifeops-notice-api',
    configureServer(server) {
      server.middlewares.use('/api/notice', (req, res) => void handleNotice(req, res));
      server.middlewares.use('/api/ask', (req, res) => void handleAsk(req, res));
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/notice', (req, res) => void handleNotice(req, res));
      server.middlewares.use('/api/ask', (req, res) => void handleAsk(req, res));
    },
  };
}
