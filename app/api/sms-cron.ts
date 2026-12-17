// Vercel serverless function: GET /api/sms-cron sends the SMS reminders that are due (Vercel Cron, daily).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleSmsCron } from '../server/smsApi';

export const config = { maxDuration: 300 };

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleSmsCron(req, res);
}
