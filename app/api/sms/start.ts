// Vercel serverless function: POST /api/sms/start sends a code to a phone number.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSmsStart } from '../../server/smsApi';

export const config = { maxDuration: 30 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleSmsStart(req, res);
}
