// Vercel serverless function: GET /api/push, the public key for web push.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handlePushKey } from '../server/push';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handlePushKey(req, res);
}
