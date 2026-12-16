// Reads an official notice (PDF or photo) with Claude and returns a structured plan.
// Runs only on the server: the API key never reaches the browser.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { NoticeRead, type NoticeRequest, type NoticeResponse } from './schema';
import { mockNotice } from './mock';

const MODEL = 'claude-opus-5-5';
/** the API limit is 32 MB per request; base64 adds a third */
const MAX_BASE64 = 30 * 1024 * 1024;
const MEDIA = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const SYSTEM = `You read official notices from Bangladesh - university and college admission circulars, passport and driving licence instructions, government and private job circulars, exam notices - and turn them into a clear, honest plan for an ordinary applicant.

How to read:
- Notices are often in Bangla, sometimes scanned at an angle or photographed. Read Bangla digits (০-৯) carefully and convert every date to the Gregorian calendar as YYYY-MM-DD. If only day and month are given, pick the year that makes sense relative to today's date.
- The deadline is the last date to apply or submit the application. If the notice gives a time (e.g. "রাত ১১:৫৯"), include it as 24h HH:MM.
- Only state what the notice says. Never guess a date, fee, website or requirement. If something is missing, unclear or unreadable, leave it null or out and say so in warnings.
- If several units, groups or posts have different dates or fees, use the general/first one and explain the difference in the fee note or warnings.
- Steps are what the applicant does, in order, as short imperative sentences a first-time applicant understands. Link each step to the documents it needs by index.
- Document keys: nid = national ID card, ssc = SSC/Dakhil certificate or transcript, hsc = HSC/Alim certificate or transcript, photo = passport-size photo, birth_certificate = birth registration; anything else is other.
- Page numbers are 1-based pages of the file you were given.
- If the file is not an official notice or instructions (a selfie, a meme, a random document), set is_notice to false, explain briefly, and fill the other fields with empty values.`;

let client: Anthropic | null = null;

/** true when the server has an API key (or another Anthropic credential) to use */
const mock = () => process.env.LIFEOPS_NOTICE_MOCK === '1';
export const noticeReady = () => mock() || !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

export async function readNotice(req: NoticeRequest): Promise<NoticeResponse> {
  if (!noticeReady()) return { ok: false, error: 'not_configured', message: 'The notice reader is not set up on this server yet.' };
  if (!req || typeof req.data !== 'string' || !MEDIA.has(req.mediaType)) return { ok: false, error: 'bad_file', message: 'Send a PDF or a photo.' };
  if (req.data.length > MAX_BASE64) return { ok: false, error: 'too_large', message: 'The file is too large. Try a smaller PDF or one photo.' };

  if (mock()) {
    await new Promise((r) => setTimeout(r, 6000));
    return { ok: true, notice: mockNotice(/^\d{4}-\d{2}-\d{2}$/.test(req.today) ? req.today : new Date().toISOString().slice(0, 10)) };
  }
  const lang = req.lang === 'bn' ? 'Bangla (বাংলা)' : 'English';
  const today = /^\d{4}-\d{2}-\d{2}$/.test(req.today) ? req.today : new Date().toISOString().slice(0, 10);
  const file: Anthropic.Beta.BetaContentBlockParam =
    req.mediaType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: req.data } }
      : { type: 'image', source: { type: 'base64', media_type: req.mediaType, data: req.data } };

  client ??= new Anthropic();
  try {
    const res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      // a declined request is retried on Anthropic's recommended fallback model
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaZodOutputFormat(NoticeRead) },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            file,
            {
              type: 'text',
              text: `Today is ${today}. Read this notice and return the plan. Write every text field (title, short, steps, notes, eligibility, warnings) in ${lang}; keep names of institutions and websites as written.`,
            },
          ],
        },
      ],
    });
    if (res.stop_reason === 'refusal') return { ok: false, error: 'refused', message: 'This file could not be read.' };
    if (res.stop_reason === 'max_tokens' || !res.parsed_output) return { ok: false, error: 'failed', message: 'The notice could not be read completely. Try again.' };
    return { ok: true, notice: res.parsed_output };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.PaymentRequiredError || e instanceof Anthropic.CredentialsError) {
      console.error('[notice] credential problem:', e.message);
      return { ok: false, error: 'not_configured', message: 'The notice reader is not set up correctly on this server.' };
    }
    if (e instanceof Anthropic.ContentTooLargeError) return { ok: false, error: 'too_large', message: 'The file is too large.' };
    if (e instanceof Anthropic.BadRequestError) {
      console.error('[notice] bad request:', e.message);
      return { ok: false, error: 'bad_file', message: 'This file could not be opened. Try a clear photo or a PDF.' };
    }
    if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.OverloadedError || e instanceof Anthropic.ServiceUnavailableError || e instanceof Anthropic.GatewayTimeoutError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) {
      return { ok: false, error: 'busy', message: 'The reader is busy right now. Try again in a minute.' };
    }
    console.error('[notice] failed:', e);
    return { ok: false, error: 'failed', message: 'Something went wrong while reading. Try again.' };
  }
}
