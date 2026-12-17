// Reading notices with Google's Gemini API, as a free alternative to Claude.
//
// Server environment: GEMINI_API_KEY (from aistudio.google.com), and optionally
// GEMINI_MODEL (default gemini-4-hydrogen, which the free tier offers with
// image and PDF input).
//
// Privacy: on Gemini's free tier, Google says people may review what is sent,
// and asks that nothing personal or confidential is sent. The app tells users
// to send public notices only.
//
// Plain REST (generateContent), no SDK: the request and reply shapes are built
// and read by the small pure functions below, which the tests cover.
import { z } from 'zod';
import type { ApiError, NoticeFile } from './schema';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
export const geminiModel = () => process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
export const geminiReady = () => !!process.env.GEMINI_API_KEY;
/** Gemini takes at most 20 MB per request, prompt included */
export const GEMINI_MAX_BASE64 = 19 * 1024 * 1024;
const TIMEOUT_MS = 110_000;

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
export interface Turn {
  role: 'user' | 'model';
  parts: Part[];
}

/**
 * JSON Schema for the reply, from the same zod schema Claude uses, in the
 * plainest form: nullable types as anyOf, and no integer bounds (zod adds the
 * JavaScript safe-integer range, which says nothing here).
 */
export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const out = plain(z.toJSONSchema(schema)) as Record<string, unknown>;
  delete out.$schema;
  return out;
}

function plain(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(plain);
  if (!node || typeof node !== 'object') return node;
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if ((k === 'minimum' || k === 'maximum') && typeof v === 'number' && Math.abs(v) >= Number.MAX_SAFE_INTEGER) continue;
    o[k] = plain(v);
  }
  if (Array.isArray(o.type)) {
    const { type, description, ...rest } = o as { type: string[]; description?: string };
    return { ...(description ? { description } : {}), anyOf: type.map((t) => ({ ...rest, type: t })) };
  }
  return o;
}

/** The notice as parts: one per page, with "Page n:" labels when there are several. */
export function geminiParts(files: NoticeFile[]): Part[] {
  const many = files.length > 1;
  const parts: Part[] = [];
  files.forEach((f, i) => {
    if (many) parts.push({ text: `Page ${i + 1}:` });
    parts.push(
      f.mediaType === 'text/plain'
        ? { text: `Notice text:\n${Buffer.from(f.data, 'base64').toString('utf8')}` }
        : { inline_data: { mime_type: f.mediaType, data: f.data } },
    );
  });
  return parts;
}

export function geminiBody(o: { system: string; contents: Turn[]; schema: Record<string, unknown>; maxTokens: number; thinking: 'LOW' | 'MEDIUM' }) {
  return {
    systemInstruction: { parts: [{ text: o.system }] },
    contents: o.contents,
    generationConfig: {
      responseMimeType: 'application/json',
      responseJsonSchema: o.schema,
      maxOutputTokens: o.maxTokens,
      thinkingConfig: { thinkingLevel: o.thinking },
    },
  };
}

const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY']);

interface Reply {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}

/** The JSON text of a reply, or what went wrong. */
export function geminiText(r: Reply | null): { text: string } | { error: ApiError['error'] } {
  if (r?.promptFeedback?.blockReason) return { error: 'refused' };
  const c = r?.candidates?.[0];
  if (!c) return { error: 'failed' };
  const reason = c.finishReason;
  if (reason && BLOCKED.has(reason)) return { error: 'refused' };
  if (reason && reason !== 'STOP') return { error: 'failed' };
  const text = (c.content?.parts ?? [])
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('');
  return text ? { text } : { error: 'failed' };
}

/** HTTP status (and Google's message) to what the app shows. */
export function geminiError(status: number, message: string): ApiError['error'] {
  if (status === 401 || status === 403 || status === 404 || (status === 400 && /api key/i.test(message))) return 'not_configured';
  if (status === 400) return 'bad_file';
  if (status === 413) return 'too_large';
  return 'busy'; // 429 quota, 5xx overloaded
}

/** One call; the reply is checked against `schema` before it is returned. */
export async function askGemini<T>(o: Parameters<typeof geminiBody>[0] & { check: z.ZodType<T> }): Promise<{ ok: true; value: T } | { ok: false; error: ApiError['error'] }> {
  let res: Response;
  try {
    res = await fetch(`${API}/${encodeURIComponent(geminiModel())}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
      body: JSON.stringify(geminiBody(o)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    console.error('[gemini] network:', e instanceof Error ? e.message : e);
    return { ok: false, error: 'busy' };
  }
  const body = (await res.json().catch(() => null)) as (Reply & { error?: { message?: string; status?: string } }) | null;
  if (!res.ok) {
    const message = body?.error?.message ?? '';
    const error = geminiError(res.status, message);
    console.error(`[gemini] ${res.status} ${body?.error?.status ?? ''}: ${message.slice(0, 300)}`);
    return { ok: false, error };
  }
  const out = geminiText(body);
  if ('error' in out) {
    console.error('[gemini] no answer:', out.error, body?.candidates?.[0]?.finishReason ?? body?.promptFeedback?.blockReason ?? '');
    return { ok: false, error: out.error };
  }
  let json: unknown;
  try {
    json = JSON.parse(out.text);
  } catch {
    console.error('[gemini] reply is not JSON');
    return { ok: false, error: 'failed' };
  }
  const parsed = o.check.safeParse(json);
  if (!parsed.success) {
    console.error('[gemini] reply does not match the schema:', parsed.error.issues.slice(0, 3));
    return { ok: false, error: 'failed' };
  }
  return { ok: true, value: parsed.data };
}
