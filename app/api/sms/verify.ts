// Vercel serverless function: POST /api/sms/verify checks that code.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSmsVerify } from '../../server/smsApi';

export const config = { maxDuration: 15 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleSmsVerify(req, res);
}
