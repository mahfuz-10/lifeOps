// Vercel serverless function: POST /api/notice reads a notice, GET reports whether the reader is set up.
// Set ANTHROPIC_API_KEY in the Vercel project's environment variables.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleNotice } from '../server/http';

export const config = { maxDuration: 120 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleNotice(req, res);
}
