import { describe, expect, it } from 'vitest';
import { geminiBody, geminiError, geminiParts, geminiText, jsonSchemaOf } from '../../server/gemini';
import { NoticeAnswer, NoticeRead } from '../../server/schema';

describe('gemini request', () => {
  it('labels pages and turns pasted text into text', () => {
    const parts = geminiParts([
      { mediaType: 'image/jpeg', data: 'AAAA' },
      { mediaType: 'text/plain', data: Buffer.from('শেষ তারিখ ২০ ডিসেম্বর').toString('base64') },
    ]);
    expect(parts[0]).toEqual({ text: 'Page 1:' });
    expect(parts[1]).toEqual({ inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } });
    expect(parts[3]).toEqual({ text: 'Notice text:\nশেষ তারিখ ২০ ডিসেম্বর' });
  });

  it('asks for JSON in the notice schema', () => {
    const schema = jsonSchemaOf(NoticeRead);
    expect(schema.$schema).toBeUndefined();
    expect(schema.type).toBe('object');
    expect(Object.keys(schema.properties as object)).toContain('deadline');
    const body = geminiBody({ system: 'S', contents: [{ role: 'user', parts: [{ text: 'q' }] }], schema, maxTokens: 100, thinking: 'LOW' });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseJsonSchema).toBe(schema);
    expect(body.systemInstruction.parts[0].text).toBe('S');
  });
});

describe('gemini reply', () => {
  const ok = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'thinking…', thought: true }, { text: '{"found":true,' }, { text: '"answer":"Yes","pages":[1]}' }] } }] };
  it('joins the answer and skips thoughts', () => {
    const out = geminiText(ok);
    expect(out).toEqual({ text: '{"found":true,"answer":"Yes","pages":[1]}' });
    expect(NoticeAnswer.safeParse(JSON.parse((out as { text: string }).text)).success).toBe(true);
  });
  it('tells a block from a cut-off', () => {
    expect(geminiText({ promptFeedback: { blockReason: 'SAFETY' } })).toEqual({ error: 'refused' });
    expect(geminiText({ candidates: [{ finishReason: 'SAFETY' }] })).toEqual({ error: 'refused' });
    expect(geminiText({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"a"' }] } }] })).toEqual({ error: 'failed' });
    expect(geminiText(null)).toEqual({ error: 'failed' });
  });
  it('maps HTTP errors', () => {
    expect(geminiError(400, 'API key not valid. Please pass a valid API key.')).toBe('not_configured');
    expect(geminiError(403, '')).toBe('not_configured');
    expect(geminiError(400, 'Invalid image')).toBe('bad_file');
    expect(geminiError(429, 'Resource exhausted')).toBe('busy');
    expect(geminiError(503, 'overloaded')).toBe('busy');
  });
});

describe('gemini schema', () => {
  it('is plain: nullable as anyOf, no safe-integer bounds', () => {
    const text = JSON.stringify(jsonSchemaOf(NoticeRead));
    expect(text).not.toContain('9007199254740991');
    expect(text).not.toMatch(/"type":\[/);
    expect(text).toContain('"type":"null"');
  });
});
