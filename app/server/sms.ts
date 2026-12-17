// Sending one SMS through a Bangladeshi SMS gateway. Providers differ, so the
// request is a template set in the server's environment:
//
//   SMS_API_URL     e.g. https://gateway.example/api/send?key=XXXX&to={to}&msg={text}
//   SMS_API_METHOD  GET (default) or POST
//   SMS_API_BODY    for POST, e.g. {"to":"{to}","message":"{text}"} or to={to}&msg={text}
//   SMS_API_TYPE    content type of the body (default: JSON if it starts with "{")
//   SMS_API_OK      optional text or regex the reply must contain to count as sent
//
// {to} is 8801XXXXXXXXX, {to_local} is 01XXXXXXXXX, {text} is the message.
// Values are URL-encoded in the URL and in form bodies, JSON-escaped in JSON.
// SMS_PROVIDER=console prints messages instead of sending (for testing).

/** 01XXXXXXXXX, +8801…, 8801… (spaces and dashes allowed) → 8801XXXXXXXXX, or null. */
export function normalizeBdPhone(input: string): string | null {
  const digits = input.replace(/[\s\-().]/g, '').replace(/^\+/, '');
  const m = /^(?:88)?(01[3-9]\d{8})$/.exec(digits);
  return m ? `88${m[1]}` : null;
}

export const smsReady = (): boolean => process.env.SMS_PROVIDER === 'console' || !!process.env.SMS_API_URL;

export function fillTemplate(template: string, vars: Record<string, string>, mode: 'url' | 'json' | 'raw'): string {
  return template.replace(/\{(to|to_local|text)\}/g, (_, k: string) => {
    const v = vars[k] ?? '';
    if (mode === 'url') return encodeURIComponent(v);
    if (mode === 'json') return JSON.stringify(v).slice(1, -1);
    return v;
  });
}

/** Sends the message; throws with a short reason when the gateway refuses. */
export async function sendSms(to: string, text: string): Promise<void> {
  const vars = { to, to_local: to.replace(/^88/, ''), text };
  if (process.env.SMS_PROVIDER === 'console') {
    console.log(`[sms] to ${to}: ${text}`);
    return;
  }
  const url = process.env.SMS_API_URL;
  if (!url) throw new Error('not_configured');
  const method = (process.env.SMS_API_METHOD ?? 'GET').toUpperCase();
  const bodyTpl = process.env.SMS_API_BODY;
  const json = bodyTpl?.trim().startsWith('{');
  const init: RequestInit = { method, signal: AbortSignal.timeout(15_000) };
  if (method !== 'GET' && bodyTpl) {
    init.body = fillTemplate(bodyTpl, vars, json ? 'json' : 'url');
    init.headers = { 'Content-Type': process.env.SMS_API_TYPE ?? (json ? 'application/json' : 'application/x-www-form-urlencoded') };
  }
  const res = await fetch(fillTemplate(url, vars, 'url'), init);
  const reply = await res.text();
  if (!res.ok) throw new Error(`gateway ${res.status}: ${reply.slice(0, 120)}`);
  const ok = process.env.SMS_API_OK;
  if (ok && !new RegExp(ok, 'i').test(reply)) throw new Error(`gateway refused: ${reply.slice(0, 120)}`);
}
