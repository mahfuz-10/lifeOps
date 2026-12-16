// The /api/notice endpoint as a plain Node handler, used by the Vite dev and
// preview servers and by the Vercel function in /api.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { noticeReady, readNotice } from './readNotice';
import type { NoticeRequest, NoticeResponse } from './schema';

/** 30 MB of base64 plus a little JSON */
const MAX_BODY = 31 * 1024 * 1024;

const STATUS: Record<Exclude<NoticeResponse, { ok: true }>['error'], number> = {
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

export async function handleNotice(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === 'GET') return send(res, 200, { ready: noticeReady() });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return send(res, 405, { ok: false, error: 'failed', message: 'Use POST.' });
  }
  let body: NoticeRequest;
  try {
    body = JSON.parse(await readBody(req)) as NoticeRequest;
  } catch (e) {
    const large = e instanceof Error && e.message === 'too_large';
    return send(res, large ? 413 : 400, { ok: false, error: large ? 'too_large' : 'bad_file', message: large ? 'The file is too large.' : 'Bad request.' });
  }
  const out = await readNotice(body);
  send(res, out.ok ? 200 : STATUS[out.error], out);
}
