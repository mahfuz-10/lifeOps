// What the AI (Gemini or Claude) returns after reading an official notice. Shared by the server
// (validation) and the app (types only).
import { z } from 'zod';

const page = z.number().int().nullable().describe('1-based page of the notice where this is stated, or null if unknown');
const isoDate = z.string().describe('Gregorian date as YYYY-MM-DD');

export const DocKey = z.enum(['nid', 'ssc', 'hsc', 'photo', 'birth_certificate', 'other']);

export const NoticeRead = z.object({
  is_notice: z.boolean().describe('false when the file is not an official notice, circular or form instructions'),
  not_notice_reason: z.string().nullable().describe('short, polite reason when is_notice is false'),
  kind: z.enum(['admission', 'passport', 'licence', 'job', 'exam', 'other']),
  title: z.string().describe('clear plan title, e.g. "Science University admission 2026-27"'),
  short: z.string().describe('two to four words for small labels, e.g. "University admission"'),
  authority: z.string().nullable().describe('who issued the notice'),
  website: z.string().nullable().describe('official website or portal named in the notice, bare domain if possible'),
  language: z.enum(['bn', 'en', 'mixed']).describe('language the notice is written in'),
  pages: z.number().int().describe('number of pages read'),
  deadline: z
    .object({ date: isoDate, time: z.string().nullable().describe('24h HH:MM if stated'), page })
    .nullable()
    .describe('the last date to apply or submit; null if the notice gives none'),
  fee: z
    .object({
      amount: z.number().describe('amount in taka for a typical applicant'),
      note: z.string().nullable().describe('how to pay, or how the fee differs by group'),
      page,
    })
    .nullable(),
  documents: z
    .array(z.object({ key: DocKey, title: z.string(), page }))
    .describe('papers the applicant must have or upload'),
  steps: z
    .array(
      z.object({
        title: z.string().describe('short imperative step, e.g. "Fill in the online form"'),
        detail: z.string().nullable().describe('one helpful sentence: where, how or what to watch for'),
        documents: z.array(z.number().int()).describe('0-based indexes into documents needed for this step'),
        opens_on: isoDate.nullable().describe('the step cannot start before this date (e.g. admit card download)'),
        page,
      }),
    )
    .describe('what the applicant does, in order, three to eight steps'),
  dates: z
    .array(z.object({ label: z.string(), date: isoDate, time: z.string().nullable(), page }))
    .describe('other important dates: exam, admit card, viva, result'),
  eligibility: z.array(z.object({ label: z.string(), page })).describe('who can apply, one condition per item'),
  warnings: z.array(z.string()).describe('anything unclear, unreadable or that the applicant must double-check'),
});

export type NoticeRead = z.infer<typeof NoticeRead>;
export type DocKey = z.infer<typeof DocKey>;

export const NoticeAnswer = z.object({
  found: z.boolean().describe('false when the notice does not answer the question'),
  answer: z.string().describe('two to four plain sentences that answer the question from the notice'),
  pages: z.array(z.number().int()).describe('1-based pages the answer comes from'),
});
export type NoticeAnswer = z.infer<typeof NoticeAnswer>;

export type MediaType = 'text/plain' | 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

/** one PDF, or the photos of a notice's pages in order */
export interface NoticeFile {
  /** base64 without the data: prefix */
  data: string;
  mediaType: MediaType;
}

/** what the app sends to /api/notice */
export interface NoticeRequest {
  files: NoticeFile[];
  lang: 'bn' | 'en';
  /** YYYY-MM-DD on the user's phone, so relative years resolve correctly */
  today: string;
}

/** what the app sends to /api/ask */
export interface AskRequest {
  files: NoticeFile[];
  question: string;
  /** earlier questions in this conversation, oldest first */
  history: { q: string; a: string }[];
  lang: 'bn' | 'en';
}

export type ApiError = { ok: false; error: 'not_configured' | 'too_large' | 'bad_file' | 'refused' | 'busy' | 'failed' | 'limit'; message: string };
export type NoticeResponse = { ok: true; notice: NoticeRead } | ApiError;
export type AskResponse = { ok: true; answer: NoticeAnswer } | ApiError;
