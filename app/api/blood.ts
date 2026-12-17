// Vercel serverless function: POST /api/blood, the donor network (see server/bloodApi.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleBlood } from '../server/bloodApi';

export const config = { maxDuration: 30 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleBlood(req, res);
}
