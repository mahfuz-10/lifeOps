// /api/notice (read a notice into a plan) and /api/ask (a question about it) as
// plain Node handlers, used by the Vite dev and preview servers and by the
// Vercel functions in /api.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { askNotice, noticeReady, readNotice } from './readNotice';
import type { ApiError, AskRequest, NoticeRequest } from './schema';

/** 30 MB of base64 plus a little JSON */
const MAX_BODY = 31 * 1024 * 1024;

const STATUS: Record<ApiError['error'], number> = {
  not_configured: 503,
  too_large: 413,
  bad_file: 400,
  refused: 422,
  busy: 503,
  failed: 502,
};

function send(res: ServerResponse, code: number, body: unknown) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** POST JSON in, JSON out; GET reports whether the reader is set up. */
function endpoint<Req>(run: (body: Req) => Promise<{ ok: true } | ApiError>) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method === 'GET') return send(res, 200, { ready: noticeReady() });
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return send(res, 405, { ok: false, error: 'failed', message: 'Use POST.' });
    }
    let body: Req;
    try {
      body = JSON.parse(await readBody(req)) as Req;
    } catch (e) {
      const large = e instanceof Error && e.message === 'too_large';
      return send(res, large ? 413 : 400, { ok: false, error: large ? 'too_large' : 'bad_file', message: large ? 'The file is too large.' : 'Bad request.' });
    }
    const out = await run(body);
    send(res, out.ok ? 200 : STATUS[out.error], out);
  };
}

export const handleNotice = endpoint<NoticeRequest>(readNotice);
export const handleAsk = endpoint<AskRequest>(askNotice);
