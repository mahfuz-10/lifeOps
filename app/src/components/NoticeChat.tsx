import { useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { bn } from '../lib/bn';
import { tr } from '../lib/i18n';
import { NoticeError, askNotice, openNoticePage } from '../lib/notice';
import { uid, useStore } from '../state/store';
import type { Plan } from '../state/types';

const SUGGEST = () => [
  tr('কী কী কাগজ লাগবে?', 'Which papers do I need?'),
  tr('ফি কীভাবে দেব?', 'How do I pay the fee?'),
  tr('কারা আবেদন করতে পারবে?', 'Who can apply?'),
];

/** Questions about a notice the AI read, answered from the notice itself, with page numbers. */
export function NoticeChat({ plan }: { plan: Plan }) {
  const { dispatch } = useStore();
  const toast = useToast();
  const read = plan.read!;
  const files = read.files ?? [];
  const chat = read.chat ?? [];
  const [q, setQ] = useState('');
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  const openPage = async (page = 1) => {
    if (!(await openNoticePage(plan, page))) toast(tr('নোটিশটা এই ফোনে নেই', 'The notice is not on this phone'), 'warn');
  };

  const ask = async (text: string) => {
    const t = text.trim();
    if (!t || asking) return;
    setQ('');
    setError(null);
    setAsking(t);
    try {
      const a = await askNotice(plan, t);
      dispatch({ type: 'noticeAsked', planId: plan.id, entry: { id: uid(), q: t, a: a.answer, pages: a.pages, found: a.found } });
    } catch (e) {
      const err = e instanceof NoticeError ? e : new NoticeError('failed', tr('উত্তর আনা গেল না। আবার চেষ্টা করুন।', 'Could not get an answer. Try again.'));
      setError({ code: err.code, message: err.message });
      setQ(t);
    } finally {
      setAsking(null);
    }
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    void ask(q);
  };

  const asked = new Set(chat.map((c) => c.q));
  const chips = SUGGEST().filter((s) => !asked.has(s));

  return (
    <section className="glass chat" aria-labelledby="chat-h">
      <div className="row between" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 8, minWidth: 0 }}>
          <span style={{ color: 'var(--iris-ink)', display: 'flex' }}>
            <Icon name="chat" />
          </span>
          <h2 id="chat-h" className="chat-h">
            {tr('নোটিশ নিয়ে প্রশ্ন করুন', 'Ask about the notice')}
          </h2>
        </div>
        {files.length > 0 && (
          <button className="btn bg sm" onClick={() => void openPage(1)}>
            <Icon name="file" size={16} /> {tr('নোটিশ দেখুন', 'View notice')}
          </button>
        )}
      </div>

      {files.length === 0 ? (
        <p className="t2" style={{ lineHeight: 1.5, marginTop: 10 }}>
          {tr(
            'নোটিশের কপি এই ফোনে নেই (অন্য ফোন থেকে আনা প্ল্যান হতে পারে), তাই প্রশ্ন করা যাচ্ছে না। উপরের ধাপ আর শর্তগুলো নোটিশ থেকেই নেওয়া।',
            'The notice is not on this phone (the plan may have come from another phone), so questions are not possible. The steps and conditions above come from it.',
          )}
        </p>
      ) : (
        <>
          <div className="msgs" aria-live="polite">
            {chat.length === 0 && !asking && (
              <div className="msg ai">
                {tr(
                  'নোটিশে যা লেখা আছে তা থেকেই উত্তর দেব, সাথে পাতার নম্বর। নোটিশে না থাকলে সেটাই বলব।',
                  "I answer only from what the notice says, with the page number. If it isn't in the notice, I'll say so.",
                )}
              </div>
            )}
            {chat.map((c) => (
              <div key={c.id} style={{ display: 'contents' }}>
                <div className="msg me">{c.q}</div>
                <div className={`msg ai${c.found ? '' : ' unsure'}`}>
                  {c.a}{' '}
                  {c.pages.map((p) => (
                    <button key={p} className="src" onClick={() => void openPage(p)}>
                      {tr(`পৃ. ${bn(p)} দেখুন`, `See p. ${p}`)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {asking && (
              <>
                <div className="msg me">{asking}</div>
                <div className="msg ai typing" aria-label={tr('উত্তর খুঁজছি', 'Finding the answer')}>
                  <i />
                  <i />
                  <i />
                </div>
              </>
            )}
            {error && (
              <div className="msg ai unsure" role="alert">
                {error.message}
              </div>
            )}
          </div>
          {chips.length > 0 && (
            <div className="suggest">
              {chips.map((s) => (
                <button key={s} className="chip" onClick={() => void ask(s)} disabled={!!asking}>
                  {s}
                </button>
              ))}
            </div>
          )}
          <form className="chat-input" onSubmit={send}>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr('নোটিশ নিয়ে যা জানতে চান…', 'Ask anything about the notice…')}
              aria-label={tr('নোটিশ নিয়ে প্রশ্ন লিখুন', 'Type a question about the notice')}
              enterKeyHint="send"
              maxLength={500}
            />
            <button type="submit" className="ib send" aria-label={tr('পাঠান', 'Send')} disabled={!q.trim() || !!asking}>
              <Icon name="send" />
            </button>
          </form>
          <p className="sm mut" style={{ marginTop: 8, lineHeight: 1.45 }}>
            {tr('প্রশ্ন করলে নোটিশটা উত্তর খোঁজার জন্য AI-তে যায়। AI ভুল করতে পারে, পাতা খুলে মিলিয়ে নিন।', 'Asking sends the notice to the AI to find the answer. AI can make mistakes: open the page to check.')}
          </p>
        </>
      )}
    </section>
  );
}
