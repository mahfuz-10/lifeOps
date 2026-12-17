// Reads an official notice (a PDF, or photos of its pages) with AI: once to
// turn it into a plan, and again to answer questions about it. Uses Google's
// Gemini when GEMINI_API_KEY is set (free tier), otherwise Anthropic's Claude;
// NOTICE_PROVIDER=gemini|claude picks one explicitly.
// Runs only on the server: the API key never reaches the browser.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { NoticeAnswer, NoticeRead, type ApiError, type AskRequest, type AskResponse, type NoticeFile, type NoticeRequest, type NoticeResponse } from './schema';
import { mockAnswer, mockNotice } from './mock';
import { GEMINI_MAX_BASE64, askGemini, geminiParts, geminiReady, jsonSchemaOf, type Turn } from './gemini';

const MODEL = 'claude-opus-5-5';
/** the API limit is 32 MB per request; base64 adds a third */
const MAX_BASE64 = 30 * 1024 * 1024;
const MAX_FILES = 10;
const MEDIA = new Set(['text/plain', 'application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const READ_SYSTEM = `You read official notices from Bangladesh - university and college admission circulars, passport and driving licence instructions, government and private job circulars, exam notices - and turn them into a clear, honest plan for an ordinary applicant.

How to read:
- Notices are often in Bangla, sometimes scanned at an angle or photographed. Read Bangla digits (০-৯) carefully and convert every date to the Gregorian calendar as YYYY-MM-DD. If only day and month are given, pick the year that makes sense relative to today's date.
- The deadline is the last date to apply or submit the application. If the notice gives a time (e.g. "রাত ১১:৫৯"), include it as 24h HH:MM.
- Only state what the notice says. Never guess a date, fee, website or requirement. If something is missing, unclear or unreadable, leave it null or out and say so in warnings.
- The notice may also arrive as plain text copied from a website or a social media post. Read it the same way; all of it counts as page 1. Ignore comments, hashtags and anything that is not part of the notice.
- If several units, groups or posts have different dates or fees, use the general/first one and explain the difference in the fee note or warnings.
- Steps are what the applicant does, in order, as short imperative sentences a first-time applicant understands. Link each step to the documents it needs by index.
- Document keys: nid = national ID card, ssc = SSC/Dakhil certificate or transcript, hsc = HSC/Alim certificate or transcript, photo = passport-size photo, birth_certificate = birth registration; anything else is other.
- Page numbers are 1-based. For a PDF they are its pages; for photos, each photo is one page, in the order given.
- If the file is not an official notice or instructions (a selfie, a meme, a random document), set is_notice to false, explain briefly, and fill the other fields with empty values.`;

const ASK_SYSTEM = `You answer questions about one official notice from Bangladesh for an ordinary applicant.
- Answer only from the notice you were given. If the notice does not say, set found to false and say plainly that the notice does not mention it; suggest where they could ask (the issuing office or its website) only if the notice names it.
- Keep answers short: two to four plain sentences, no lists or markdown. Quote dates, fees and numbers exactly as the notice gives them.
- Give the 1-based pages the answer comes from. For photos, each photo is one page, in the order given.
- Never give legal or medical advice beyond what the notice says.`;

let client: Anthropic | null = null;
const anthropic = () => (client ??= new Anthropic());

const mock = () => process.env.LIFEOPS_NOTICE_MOCK === '1';
const claudeReady = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
/** which AI reads notices on this server */
export function provider(): 'gemini' | 'claude' {
  const want = process.env.NOTICE_PROVIDER;
  if (want === 'gemini' || want === 'claude') return want;
  return geminiReady() ? 'gemini' : 'claude';
}
/** true when the server has a key for the chosen AI */
export const noticeReady = () => mock() || (provider() === 'gemini' ? geminiReady() : claudeReady());

const fail = (error: ApiError['error'], message: string): ApiError => ({ ok: false, error, message });

/** Checks what the app sent: the right kinds of file, not too many, not too large for the AI in use. */
function checkFiles(files: unknown): NoticeFile[] | ApiError {
  if (!Array.isArray(files) || !files.length) return fail('bad_file', 'Send a PDF or a photo.');
  if (files.length > MAX_FILES) return fail('too_large', `Send at most ${MAX_FILES} photos.`);
  let total = 0;
  for (const f of files as NoticeFile[]) {
    if (!f || typeof f.data !== 'string' || !MEDIA.has(f.mediaType)) return fail('bad_file', 'Send a PDF or a photo.');
    total += f.data.length;
  }
  if (total > (provider() === 'gemini' ? GEMINI_MAX_BASE64 : MAX_BASE64)) return fail('too_large', 'The files are too large. Try a smaller PDF or fewer photos.');
  return files as NoticeFile[];
}

/** The files as Claude content blocks; the last one carries a cache breakpoint. */
function fileBlocks(list: NoticeFile[]): Anthropic.Beta.BetaContentBlockParam[] {
  const many = list.length > 1;
  const blocks: Anthropic.Beta.BetaContentBlockParam[] = [];
  list.forEach((f, i) => {
    if (many) blocks.push({ type: 'text', text: `Page ${i + 1}:` });
    blocks.push(
      f.mediaType === 'text/plain'
        ? { type: 'document', source: { type: 'text', media_type: 'text/plain', data: Buffer.from(f.data, 'base64').toString('utf8') } }
        : f.mediaType === 'application/pdf'
          ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data } }
          : { type: 'image', source: { type: 'base64', media_type: f.mediaType, data: f.data } },
    );
  });
  // follow-up questions about the same notice reuse the cached files
  const last = blocks[blocks.length - 1];
  if (last.type === 'document' || last.type === 'image') last.cache_control = { type: 'ephemeral' };
  return blocks;
}

/** Maps SDK errors to what the app shows. */
function apiError(e: unknown): ApiError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.PaymentRequiredError || e instanceof Anthropic.CredentialsError) {
    console.error('[notice] credential problem:', e.message);
    return fail('not_configured', 'The notice reader is not set up correctly on this server.');
  }
  if (e instanceof Anthropic.ContentTooLargeError) return fail('too_large', 'The file is too large.');
  if (e instanceof Anthropic.BadRequestError) {
    console.error('[notice] bad request:', e.message);
    return fail('bad_file', 'This file could not be opened. Try a clear photo or a PDF.');
  }
  if (
    e instanceof Anthropic.RateLimitError ||
    e instanceof Anthropic.OverloadedError ||
    e instanceof Anthropic.ServiceUnavailableError ||
    e instanceof Anthropic.GatewayTimeoutError ||
    e instanceof Anthropic.InternalServerError ||
    e instanceof Anthropic.APIConnectionError
  ) {
    return fail('busy', 'The reader is busy right now. Try again in a minute.');
  }
  console.error('[notice] failed:', e);
  return fail('failed', 'Something went wrong while reading. Try again.');
}

const langName = (l: string) => (l === 'bn' ? 'Bangla (বাংলা)' : 'English');
const isoToday = (t: unknown) => (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : new Date().toISOString().slice(0, 10));

const MESSAGES: Record<ApiError['error'], string> = {
  not_configured: 'The notice reader is not set up correctly on this server.',
  too_large: 'The file is too large.',
  bad_file: 'This file could not be opened. Try a clear photo or a PDF.',
  refused: 'This file could not be read.',
  busy: 'The reader is busy right now. Try again in a minute.',
  failed: 'The notice could not be read completely. Try again.',
  limit: 'Daily limit reached.',
};

const readPrompt = (today: string, lang: string) =>
  `Today is ${today}. Read this notice and return the plan. Write every text field (title, short, steps, notes, eligibility, warnings) in ${langName(lang)}; keep names of institutions and websites as written.`;

export async function readNotice(req: NoticeRequest): Promise<NoticeResponse> {
  if (!noticeReady()) return fail('not_configured', 'The notice reader is not set up on this server yet.');
  const list = checkFiles(req?.files);
  if (!Array.isArray(list)) return list;
  const today = isoToday(req.today);
  if (mock()) {
    await new Promise((r) => setTimeout(r, 6000));
    return { ok: true, notice: mockNotice(today) };
  }
  if (provider() === 'gemini') {
    const out = await askGemini({
      system: READ_SYSTEM,
      contents: [{ role: 'user', parts: [...geminiParts(list), { text: readPrompt(today, req.lang) }] }],
      schema: jsonSchemaOf(NoticeRead),
      maxTokens: 16000,
      thinking: 'MEDIUM',
      check: NoticeRead,
    });
    return out.ok ? { ok: true, notice: out.value } : fail(out.error, MESSAGES[out.error]);
  }
  const files = fileBlocks(list);
  try {
    const res = await anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      // a declined request is retried on Anthropic's recommended fallback model
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(NoticeRead) },
      system: READ_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            ...files,
            { type: 'text', text: readPrompt(today, req.lang) },
          ],
        },
      ],
    });
    if (res.stop_reason === 'refusal') return fail('refused', 'This file could not be read.');
    if (res.stop_reason === 'max_tokens' || !res.parsed_output) return fail('failed', 'The notice could not be read completely. Try again.');
    return { ok: true, notice: res.parsed_output };
  } catch (e) {
    return apiError(e);
  }
}

export async function askNotice(req: AskRequest): Promise<AskResponse> {
  if (!noticeReady()) return fail('not_configured', 'The notice reader is not set up on this server yet.');
  const question = typeof req?.question === 'string' ? req.question.trim().slice(0, 500) : '';
  if (!question) return fail('bad_file', 'Ask a question.');
  const list = checkFiles(req.files);
  if (!Array.isArray(list)) return list;
  if (mock()) {
    await new Promise((r) => setTimeout(r, 1500));
    return { ok: true, answer: mockAnswer(question) };
  }
  // earlier turns, so "and the fee?" makes sense; the files sit in the first turn and stay cached
  const history = (Array.isArray(req.history) ? req.history : [])
    .filter((h) => h && typeof h.q === 'string' && typeof h.a === 'string')
    .slice(-6);
  const turns = [...history, { q: question, a: '' }];
  const system = `${ASK_SYSTEM}
- Answer in ${langName(req.lang)}.`;
  if (provider() === 'gemini') {
    const contents: Turn[] = [];
    const parts = geminiParts(list);
    turns.forEach((t, i) => {
      contents.push({ role: 'user', parts: i === 0 ? [...parts, { text: t.q }] : [{ text: t.q }] });
      if (t.a) contents.push({ role: 'model', parts: [{ text: t.a }] });
    });
    const out = await askGemini({ system, contents, schema: jsonSchemaOf(NoticeAnswer), maxTokens: 4000, thinking: 'LOW', check: NoticeAnswer });
    return out.ok ? { ok: true, answer: out.value } : fail(out.error, out.error === 'failed' ? 'Something went wrong. Try again.' : MESSAGES[out.error]);
  }
  const files = fileBlocks(list);
  const messages: Anthropic.Beta.BetaMessageParam[] = [];
  turns.forEach((t, i) => {
    messages.push({ role: 'user', content: i === 0 ? [...files, { type: 'text', text: t.q }] : t.q });
    if (t.a) messages.push({ role: 'assistant', content: t.a });
  });
  try {
    const res = await anthropic().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(NoticeAnswer) },
      system,
      messages,
    });
    if (res.stop_reason === 'refusal') return fail('refused', 'This question could not be answered.');
    if (!res.parsed_output) return fail('failed', 'Something went wrong. Try again.');
    return { ok: true, answer: res.parsed_output };
  } catch (e) {
    return apiError(e);
  }
}
