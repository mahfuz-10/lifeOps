// Serves the /api routes from `vite` (dev) and `vite preview`, so they work
// locally exactly as they will on Vercel.
import type { Connect, Plugin } from 'vite';
import { handleAsk, handleNotice } from './http';
import { handleAccountDelete } from './account';
import { handleSmsCron, handleSmsStart, handleSmsVerify } from './smsApi';
import { handleBlood } from './bloodApi';
import { handlePushKey } from './push';

function mount(app: Connect.Server) {
  app.use('/api/notice', (req, res) => void handleNotice(req, res));
  app.use('/api/ask', (req, res) => void handleAsk(req, res));
  app.use('/api/sms/start', (req, res) => void handleSmsStart(req, res));
  app.use('/api/sms/verify', (req, res) => void handleSmsVerify(req, res));
  app.use('/api/sms-cron', (req, res) => void handleSmsCron(req, res));
  app.use('/api/account/delete', (req, res) => void handleAccountDelete(req, res));
  app.use('/api/blood', (req, res) => void handleBlood(req, res));
  app.use('/api/push', (req, res) => handlePushKey(req, res));
}

export function noticeApi(): Plugin {
  return {
    name: 'lifeops-api',
    configureServer: (server) => mount(server.middlewares),
    configurePreviewServer: (server) => mount(server.middlewares),
  };
}
