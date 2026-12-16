import { useState, type ReactNode } from 'react';
import { bn, bnNum, clock, dayMonth, dayMonthShort } from '../lib/bn';
import { tr } from '../lib/i18n';
import type { Plan } from '../state/types';
import { Sheet } from './Sheet';

/** Which highlight a line carries: jade = read from the notice, iris (dashed) = needs your papers / AI. */
type Mark = { tone: 'jade' | 'iris'; label: string };

function Line({ w }: { w: string }) {
  return <div className="pl" style={{ width: w }} />;
}

function Marked({ mark, show, children }: { mark: Mark; show: boolean; children: ReactNode }) {
  return (
    <div className={`pm ${mark.tone}${show ? ' on' : ''}`}>
      <span>{children}</span>
      <b className="pm-tag">{mark.label}</b>
    </div>
  );
}

export const NOTICE_PAGES = 4;

/**
 * The notice rendered as paper. On the scan screen highlights appear one by one
 * (`shown`); in the source viewer every highlight on the page is on.
 */
export function NoticePaper({
  plan,
  page,
  shown = ['date', 'fee', 'docs', 'gpa', 'pay', 'admit'],
  scanning = false,
  children,
}: {
  plan: Plan;
  page: number;
  shown?: string[];
  scanning?: boolean;
  children?: ReactNode;
}) {
  const on = (k: string) => shown.includes(k);
  const admit = plan.steps.find((s) => s.availableFrom)?.availableFrom;
  return (
    <div className={`paper-frame${scanning ? ' scanning' : ''}`}>
      <div className="paper">
        <div className="paper-h">{plan.title}</div>
        <div className="paper-sub">
          {page === 1 ? tr('ভর্তি বিজ্ঞপ্তি · ২০২৬-২৭', 'Admission notice · 2026–27') : tr(`ভর্তি বিজ্ঞপ্তি · পৃষ্ঠা ${bn(page)}`, `Admission notice · page ${page}`)}
        </div>
        {page === 1 && (
          <>
            <Line w="100%" />
            <Line w="82%" />
            <Marked mark={{ tone: 'jade', label: tr('তারিখ', 'Date') }} show={on('date')}>
              {tr('আবেদনের শেষ তারিখ', 'Last date to apply')}: {dayMonth(plan.deadline)}, {clock(plan.deadline)}
            </Marked>
            <Marked mark={{ tone: 'jade', label: tr('ফি', 'Fee') }} show={on('fee')}>
              {tr(`আবেদন ফি: ${bnNum(plan.fee)} টাকা (বিকাশ/রকেট/নগদ)`, `Application fee: Tk ${bnNum(plan.fee)} (bKash/Rocket/Nagad)`)}
            </Marked>
            <Line w="90%" />
            <Marked mark={{ tone: 'iris', label: tr('কাগজ', 'Papers') }} show={on('docs')}>
              {tr('কাগজ লাগবে: SSC ও HSC নম্বরপত্র, ছবি', 'Papers needed: SSC and HSC transcripts, photo')}
            </Marked>
            <Line w="70%" />
          </>
        )}
        {page === 2 && (
          <>
            <div className="paper-sec">{tr('আবেদনের যোগ্যতা', 'Eligibility')}</div>
            <Line w="94%" />
            <Marked mark={{ tone: 'iris', label: 'GPA' }} show={on('gpa')}>
              {tr('SSC ও HSC দুই পরীক্ষাতেই ইউনিটভিত্তিক ন্যূনতম GPA লাগবে (নিচের টেবিল)', 'A minimum GPA per unit is required in both SSC and HSC (table below)')}
            </Marked>
            <div className="paper-table" aria-hidden="true">
              {(tr('ক খ গ', 'A B C')).split(' ').map((u) => (
                <div key={u} className="row">
                  <span>
                    {tr('ইউনিট', 'Unit')} {u}
                  </span>
                  <i />
                  <i />
                </div>
              ))}
            </div>
            <Line w="76%" />
          </>
        )}
        {page === 3 && (
          <>
            <div className="paper-sec">{tr('ফি জমার নিয়ম', 'How to pay')}</div>
            <Line w="88%" />
            <Marked mark={{ tone: 'jade', label: tr('ফি', 'Fee') }} show={on('pay')}>
              {tr(`বিকাশ, রকেট বা নগদ অ্যাপের Pay Bill থেকে ${bnNum(plan.fee)} টাকা দিন`, `Pay Tk ${bnNum(plan.fee)} via Pay Bill in the bKash, Rocket or Nagad app`)}
            </Marked>
            <Line w="96%" />
            <Line w="64%" />
            <Marked mark={{ tone: 'iris', label: tr('রাখুন', 'Keep') }} show={on('pay')}>
              {tr('টাকা পাঠানোর পর TrxID সংরক্ষণ করুন', 'Keep the TrxID after paying')}
            </Marked>
            <Line w="80%" />
          </>
        )}
        {page === 4 && (
          <>
            <div className="paper-sec">{tr('প্রবেশপত্র ও পরীক্ষা', 'Admit card and exam')}</div>
            <Line w="92%" />
            <Marked mark={{ tone: 'jade', label: tr('তারিখ', 'Date') }} show={on('admit')}>
              {tr('প্রবেশপত্র ডাউনলোড শুরু', 'Admit card download opens')}: {admit ? dayMonthShort(admit) : tr('পরে জানানো হবে', 'to be announced')}
            </Marked>
            <Line w="84%" />
            <Marked mark={{ tone: 'iris', label: tr('পরে', 'Later') }} show={on('admit')}>
              {tr('পরীক্ষার তারিখ পরে জানানো হবে', 'Exam date to be announced')}
            </Marked>
            <Line w="58%" />
          </>
        )}
        {children}
      </div>
    </div>
  );
}

/** Source viewer: every fact in the app can be traced back to its page. */
export function NoticeSheet({ plan, page, onClose }: { plan: Plan; page: number | null; onClose: () => void }) {
  const [p, setP] = useState(page ?? 1);
  const [lastPage, setLastPage] = useState(page);
  if (page !== lastPage) {
    setLastPage(page);
    if (page) setP(page);
  }
  return (
    <Sheet open={page !== null} onClose={onClose} title={tr(`নোটিশের সূত্র · পৃ. ${bn(p)}`, `Notice source · p. ${p}`)}>
      <div className="seg" role="group" aria-label={tr('পাতা বাছুন', 'Choose page')}>
        {Array.from({ length: NOTICE_PAGES }, (_, i) => (
          <button key={i} aria-pressed={p === i + 1} onClick={() => setP(i + 1)}>
            {tr('পৃ.', 'p.')} {bn(i + 1)}
          </button>
        ))}
      </div>
      <NoticePaper plan={plan} page={p} />
      <div className="sm mut" style={{ lineHeight: 1.5 }}>
        {tr('সবুজ দাগ = নোটিশে সরাসরি লেখা। বেগুনি দাগ = আপনার কাগজ বা ফলাফলের সাথে মিলিয়ে নিতে হবে।', 'Green = written in the notice. Purple = check against your own papers or results.')}{' '}
        {plan.source &&
          tr(
            `${plan.source.site}-এ মিলিয়ে দেখা হয়েছে ${dayMonthShort(plan.source.checkedAt)}।`,
            `Checked against ${plan.source.site} on ${dayMonthShort(plan.source.checkedAt)}.`,
          )}{' '}
        {tr('এটা নমুনা নোটিশ।', 'This is a sample notice.')}
      </div>
    </Sheet>
  );
}
