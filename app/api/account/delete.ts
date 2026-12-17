// Vercel serverless function: POST /api/account/delete removes the signed-in person's account and cloud data.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleAccountDelete } from '../../server/account';

export const config = { maxDuration: 60 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleAccountDelete(req, res);
}
