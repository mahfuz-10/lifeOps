// Vercel serverless function: POST /api/ask answers a question about a notice.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAsk } from '../server/http';

export const config = { maxDuration: 60 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleAsk(req, res);
}
