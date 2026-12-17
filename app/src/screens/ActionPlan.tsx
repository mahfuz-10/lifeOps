import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { Icon } from '../components/Icon';
import { NoticeSheet } from '../components/Notice';
import { NoticeChat } from '../components/NoticeChat';
import { editPlan } from '../components/PlanMaker';
import { PageTip } from '../components/Guide';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { BackButton, Mini, SectionHead, Switch, TopBar } from '../components/bits';
import { bn, bnNum, clock, dayMonth, dayMonthShort, daysAhead, daysLeft, plural } from '../lib/bn';
import { celebrate } from '../lib/celebrate';
import { shareOrCopy } from '../lib/device';
import { tr } from '../lib/i18n';
import { addToCalendar } from '../lib/remind';
import { printPlan } from '../lib/print';
import { openNoticePage, pruneNoticeFiles } from '../lib/notice';
import { useAttach } from '../state/attach';
import { doneLabel, planView, type PlanView, type StepView } from '../state/derive';
import { uid, useNow, useStore } from '../state/store';
import type { Plan, VaultDoc } from '../state/types';

/** Answers come only from the notice; anything else gets an honest "not in the notice". */
function answer(q: string, plan: Plan, docs: VaultDoc[], now: number): { text: string; page?: number } {
  if (/gpa|জিপিএ|ফলাফল|result|রেজাল্ট|যোগ্যতা|eligib|পারব|can i/i.test(q))
    return {
      text: tr(
        'নোটিশের ২ নম্বর পাতায় GPA-র শর্ত আছে। আপনার ফলাফল ওই অংশের সাথে মিলিয়ে নিশ্চিত হয়ে নিন।',
        'The GPA requirement is on page 2 of the notice. Check your results against that section to be sure.',
      ),
      page: 2,
    };
  if (/ফি|টাকা|বিকাশ|bkash|রকেট|rocket|নগদ|nagad|পেমেন্ট|payment|pay|fee/i.test(q))
    return {
      text: tr(
        `আবেদন ফি ${bnNum(plan.fee)} টাকা, বিকাশ, রকেট বা নগদে দেওয়া যায়। ${plan.feePaid ? 'আপনার ফি জমা হয়ে গেছে, TrxID ভল্টে রাখা আছে।' : 'আপনার ফি এখনো জমা হয়নি।'}`,
        `The application fee is Tk ${bnNum(plan.fee)}, payable by bKash, Rocket or Nagad. ${plan.feePaid ? 'Your fee is paid and the TrxID is in your vault.' : "Your fee hasn't been paid yet."}`,
      ),
      page: 3,
    };
  if (/admit|এডমিট|প্রবেশপত্র|পরীক্ষা|exam|test/i.test(q)) {
    const admit = plan.steps.find((s) => s.availableFrom)?.availableFrom;
    return {
      text: tr(
        `Admit card ${admit ? `${dayMonth(admit)} থেকে` : 'পরে'} পাওয়া যাবে। পরীক্ষার তারিখ নোটিশে এখনো দেওয়া নেই, জানালেই টাইমলাইনে যোগ করে দেব।`,
        `The admit card ${admit ? `opens on ${dayMonth(admit)}` : 'comes out later'}. The notice doesn't give the exam date yet; we'll add it to your timeline once it's announced.`,
      ),
      page: 4,
    };
  }
  if (/কাগজ|ডকুমেন্ট|document|paper|নম্বরপত্র|transcript|ছবি|photo|সার্টিফিকেট|certificate|লাগবে|need/i.test(q)) {
    const need = ['ssc', 'hsc', 'photo'].map((id) => docs.find((d) => d.id === id)).filter((d): d is VaultDoc => !!d);
    const miss = need.filter((d) => !d.addedAt);
    return {
      text: tr(
        `লাগবে SSC ও HSC নম্বরপত্র আর রঙিন ছবি। ${miss.length ? `${miss.map((d) => d.title).join(', ')} এখনো আপনার ভল্টে নেই।` : 'তিনটাই আপনার ভল্টে আছে।'}`,
        `You need your SSC and HSC transcripts and a colour photo. ${miss.length ? `${miss.map((d) => d.title).join(', ')} ${miss.length === 1 ? 'is' : 'are'} not in your vault yet.` : 'All three are in your vault.'}`,
      ),
      page: 1,
    };
  }
  if (/তারিখ|শেষ|কবে|সময়|deadline|when|date|last day/i.test(q))
    return {
      text: tr(
        `আবেদনের শেষ তারিখ ${dayMonth(plan.deadline)}, ${clock(plan.deadline)}। ${daysLeft(plan.deadline, now)}।`,
        `The last date to apply is ${dayMonth(plan.deadline)}, ${clock(plan.deadline)}. ${daysLeft(plan.deadline, now)}.`,
      ),
      page: 1,
    };
  return {
    text: tr(
      'নোটিশে এ নিয়ে কিছু পাইনি। আন্দাজে উত্তর দেব না, বিশ্ববিদ্যালয়ের অফিসিয়াল হেল্পলাইনে জেনে নিন।',
      "The notice doesn't say anything about that, and we won't guess. Please check with the university's official helpline.",
    ),
  };
}

const suggest = () => [tr('কী কী কাগজ লাগবে?', 'Which papers do I need?'), tr('ফি কীভাবে দেব?', 'How do I pay the fee?'), tr('Admit card কবে?', 'When is the admit card out?')];

export default function ActionPlan() {
  const { id } = useParams();
  const { state, dispatch } = useStore();
  const now = useNow();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const attach = useAttach();
  const plan = state.plans.find((p) => p.id === id);

  const [notice, setNotice] = useState<number | null>(null);
  const [feeOpen, setFeeOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [q, setQ] = useState('');
  const [typing, setTyping] = useState(false);
  const currentRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (location.hash !== '#current') return;
    const t = setTimeout(() => currentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 380);
    return () => clearTimeout(t);
  }, [location.hash]);

  if (!plan) return <Navigate to="/plans" replace />;
  const v = planView(plan, state.docs, now);
  const fromNotice = !!plan.notice;

  const addPaper = (docId: string) => {
    const doc = state.docs.find((d) => d.id === docId);
    if (doc) void attach({ slot: { id: doc.id, title: doc.title } });
  };
  const complete = (e: { currentTarget: Element }) => {
    if (!v.current) return;
    const last = v.done + 1 === v.total;
    dispatch({ type: 'completeStep', planId: plan.id, stepId: v.current.id });
    celebrate(e.currentTarget, { big: last });
    toast(
      last
        ? tr('সব ধাপ শেষ! আপনার কাজ গোছানো হয়ে গেল', 'All steps done! This one is sorted')
        : tr(`দারুণ! ধাপ ${bn(v.current.index + 1)} শেষ`, `Nice! Step ${v.current.index + 1} done`),
      'ok',
    );
  };
  const share = async () => {
    const r = await shareOrCopy({
      title: plan.short,
      text: tr(
        `${plan.short} · শেষ তারিখ ${dayMonth(plan.deadline)} · ${bn(v.total)}টার মধ্যে ${bn(v.done)}টা ধাপ শেষ`,
        `${plan.short} · last date ${dayMonth(plan.deadline)} · ${v.done} of ${v.total} steps done`,
      ),
      url: window.location.href,
    });
    if (r === 'copied') toast(tr('লিংক কপি হয়েছে', 'Link copied'), 'ok');
    if (r === 'failed') toast(tr('শেয়ার করা গেল না', "Couldn't share"), 'warn');
  };
  const ask = (text: string) => {
    const t = text.trim();
    if (!t || typing) return;
    dispatch({ type: 'chat', msg: { id: uid(), from: 'me', text: t } });
    setQ('');
    setTyping(true);
    setTimeout(() => {
      const a = answer(t, plan, state.docs, Date.now());
      dispatch({ type: 'chat', msg: { id: uid(), from: 'ai', text: a.text, page: a.page } });
      setTyping(false);
    }, 900);
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    ask(q);
  };
  const picture = async () => {
    const { sharePlanPicture } = await import('../lib/shareCard');
    const r = await sharePlanPicture(v, Date.now());
    if (r === 'saved') toast(tr('ছবি ডাউনলোড হয়েছে, WhatsApp-এ পাঠান', 'Picture saved. Send it on WhatsApp'), 'ok');
    if (r === 'failed') toast(tr('ছবি বানানো গেল না', "Couldn't make the picture"), 'warn');
  };
  const toCalendar = () => {
    const evs = state.events.filter((e) => e.planId === plan.id || e.deadlineOf === plan.id);
    addToCalendar(evs.length ? evs : [{ id: `dl-${plan.id}`, type: 'deadline', title: plan.short, at: plan.deadline }], plan.short.replace(/\s+/g, '-'));
    toast(tr('ক্যালেন্ডার ফাইল তৈরি, খুলে যোগ করুন', 'Calendar file ready. Open it to add the dates'), 'ok');
  };

  const action =
    v.current && v.missing.length > 0 ? (
      <button className="btn bp" onClick={() => addPaper(v.missing[0].id)}>
        <Icon name="upload" /> {tr(`${v.missing[0].title} যোগ করুন`, `Add ${v.missing[0].title}`)}
      </button>
    ) : v.current && !v.waiting ? (
      <button className="btn bp" onClick={complete}>
        <Icon name="check" stroke={2.5} />{' '}
        {v.current.papers.length > 0 ? tr('upload হয়ে গেছে, ধাপ শেষ', 'Uploaded, mark step done') : tr('ধাপটা শেষ হয়েছে', 'Mark this step done')}
      </button>
    ) : v.waiting ? (
      <Link to="/timeline" className="btn bg">
        <Icon name="calendar" /> {tr('টাইমলাইনে দেখুন', 'See it on the timeline')}
      </Link>
    ) : null;

  return (
    <div className="screen" data-screen="plan">
      <div className="wrap">
        <TopBar
          left={<BackButton fallback="/plans" />}
          title={tr('অ্যাকশন প্ল্যান', 'Action plan')}
          right={
            <button className="ib" aria-label={tr('শেয়ার করুন', 'Share')} onClick={share}>
              <Icon name="share" />
            </button>
          }
        />

        <div>
          <h1 className="h1" style={{ fontSize: 28 }}>
            {plan.title}
            {plan.titleAccent && (
              <>
                <br />
                <span className="grad">{plan.titleAccent}</span>
              </>
            )}
          </h1>
          <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {plan.read ? (
              <>
                <span className="tag ti">
                  <Icon name="sparkle" size={13} /> {tr('আপনার নোটিশ থেকে AI পড়েছে', 'Read from your notice by AI')}
                </span>
                <span className="sm mut">
                  {[plan.read.authority, plan.source?.site].filter(Boolean).join(' · ') || plan.read.fileName}
                </span>
              </>
            ) : plan.source ? (
              <>
                <button className="tag tj" onClick={() => setNotice(1)}>
                  <Icon name="check" size={13} stroke={3} /> {tr('অফিসিয়াল সাইটে মিলেছে', 'Matches the official site')}
                </button>
                <span className="sm mut">
                  {plan.source.site} · {dayMonthShort(plan.source.checkedAt)}
                </span>
              </>
            ) : (
              <span className="tag tn">
                <Icon name="edit" size={13} /> {tr('আপনার বানানো প্ল্যান', 'Your own plan')}
              </span>
            )}
          </div>
        </div>

        <PageTip
          id="plan"
          icon="checklist"
          title={tr('প্ল্যান: ধাপে ধাপে কাজ', 'Plan: one step at a time')}
          points={[
            { icon: 'check', text: tr('সবুজ টিক = শেষ, রঙিন বৃত্ত = এখন এই ধাপ', 'Green tick = done, glowing circle = the step to do now') },
            { icon: 'upload', text: tr('কাগজ না থাকলে "যোগ করুন" চাপুন', 'Missing a paper? Tap "Add"') },
            { icon: 'bell', text: tr('রিমাইন্ডার চালু রাখলে শেষ তারিখের আগে জানাবে', 'Keep reminders on to get alerts before the deadline') },
          ]}
        >
          {tr(
            'উপর থেকে নিচে একটা একটা ধাপ শেষ করুন। সবুজ "নোটিশ পৃ." ট্যাগে চাপলে তথ্যটা নোটিশের কোথায় আছে দেখাবে।',
            'Work through the steps from top to bottom. Tap a green "Notice p." tag to see where a fact comes from.',
          )}
        </PageTip>
        <div className="split plan-split">
          <div className="col-a">
            <div className="stats">
              <div className="glass stat">
                <div className="sm mut">{tr('শেষ তারিখ', 'Last date')}</div>
                <div className="stat-v" style={{ color: 'var(--saffron-ink)' }}>
                  {dayMonthShort(plan.deadline)}
                </div>
                <div className="sm mut">{v.applied ? doneLabel(plan) : daysLeft(plan.deadline, now)}</div>
              </div>
              <div className="glass stat">
                <div className="sm mut">{tr('ফি', 'Fee')}</div>
                <div className="stat-v" style={{ color: 'var(--jade-ink)' }}>
                  {plan.fee ? `৳${bnNum(plan.fee)}` : '—'}
                </div>
                <div className="sm mut">{!plan.fee ? tr('ফি নেই', 'No fee') : plan.feePaid ? tr('জমা হয়েছে', 'Paid') : tr('জমা বাকি', 'Not paid')}</div>
              </div>
              <div className="glass stat">
                <div className="sm mut">{tr('অগ্রগতি', 'Progress')}</div>
                <div className="stat-v">
                  {bn(v.done)}/{bn(v.total)}
                </div>
                <div className="sm mut">{tr('ধাপ শেষ', 'steps done')}</div>
              </div>
            </div>

            {plan.eligibility.length > 0 && (
              <section className="glass" style={{ padding: 16 }} aria-label={tr('আবেদনের যোগ্যতা', 'Eligibility')}>
                <div className="row" style={{ gap: 12 }}>
                  <span className="sq sj">
                    <Icon name="check" size={20} stroke={2.5} />
                  </span>
                  <div>
                    <div className="t1">{tr('আপনি আবেদন করতে পারবেন', 'You can apply')}</div>
                    <div className="t2">{tr('নোটিশের শর্তের সাথে আপনার তথ্য মিলেছে', 'Your details meet the notice requirements')}</div>
                  </div>
                </div>
                <div className="dv" style={{ margin: '14px 0 4px' }} />
                {plan.eligibility.map((e) => (
                  <div key={e.label} className="row between" style={{ padding: '8px 0', gap: 8 }}>
                    <span style={{ fontSize: 14.5 }}>{e.label}</span>
                    {e.source.kind === 'notice' ? (
                      <button
                        className="tag tj"
                        onClick={() => setNotice(e.source.page)}
                        aria-label={tr(`নোটিশ পৃ. ${bn(e.source.page)}, সূত্র দেখুন`, `Notice p. ${e.source.page}, see source`)}
                      >
                        {tr('নোটিশ পৃ.', 'Notice p.')} {bn(e.source.page)}
                      </button>
                    ) : (
                      <button className="tag ti" onClick={() => setNotice(e.source.page)} aria-label={tr('AI অনুমান, সূত্র দেখুন', 'AI estimate, see source')}>
                        <Icon name="sparkle" /> {tr('AI অনুমান', 'AI estimate')}
                      </button>
                    )}
                  </div>
                ))}
                <div className="sm mut" style={{ marginTop: 4 }}>
                  {tr('AI অনুমান মানে: নিশ্চিত হতে নোটিশের ২ নম্বর পাতা দেখুন।', 'AI estimate: check page 2 of the notice to be sure.')}
                </div>
              </section>
            )}

            {plan.read && (plan.read.requirements.length > 0 || plan.read.warnings.length > 0) && (
              <section className="glass" style={{ padding: 16 }} aria-label={tr('কারা আবেদন করতে পারবে', 'Who can apply')}>
                {plan.read.requirements.length > 0 && (
                  <>
                    <div className="row" style={{ gap: 12 }}>
                      <span className="sq si">
                        <Icon name="users" size={20} />
                      </span>
                      <div>
                        <div className="t1">{tr('কারা আবেদন করতে পারবে', 'Who can apply')}</div>
                        <div className="t2">{tr('নিজের তথ্যের সাথে মিলিয়ে নিন', 'Check these against your own details')}</div>
                      </div>
                    </div>
                    <div className="dv" style={{ margin: '14px 0 4px' }} />
                    {plan.read.requirements.map((e) => (
                      <div key={e.label} className="row between" style={{ padding: '8px 0', gap: 8, alignItems: 'flex-start' }}>
                        <span style={{ fontSize: 14.5 }}>{e.label}</span>
                        {e.page &&
                          (plan.read?.files?.length ? (
                            <button className="tag tn" style={{ flex: 'none' }} onClick={() => void openNoticePage(plan, e.page)} aria-label={tr(`পৃষ্ঠা ${bn(e.page)} খুলুন`, `Open page ${e.page}`)}>
                              {tr('পৃ.', 'p.')} {bn(e.page)}
                            </button>
                          ) : (
                            <span className="tag tn" style={{ flex: 'none' }}>
                              {tr('পৃ.', 'p.')} {bn(e.page)}
                            </span>
                          ))}
                      </div>
                    ))}
                  </>
                )}
                {plan.read.warnings.length > 0 && (
                  <div className="read-warn" style={{ marginTop: plan.read.requirements.length ? 12 : 0, borderRadius: 14 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <Icon name="info" size={18} />
                      <b>{tr('মিলিয়ে নিন', 'Please double-check')}</b>
                    </div>
                    <ul>
                      {plan.read.warnings.map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            <SectionHead
              title={tr('ধাপগুলো', 'Steps')}
              aside={tr(`${bn(v.total)}টার মধ্যে ${bn(v.done)}টা শেষ`, `${v.done} of ${v.total} done`)}
            />
            <ol className="steps">
              {v.steps.map((s, i) => {
                const next = v.steps[i + 1];
                const line = !next ? null : s.status === 'done' ? (next.status === 'done' ? 'jj' : 'ji') : s.status === 'current' ? 'it' : 'tt';
                return (
                  <li key={s.id} className={`step ${s.status}`} ref={s.status === 'current' ? currentRef : undefined}>
                    {line && <span className={`step-line ${line}`} aria-hidden="true" />}
                    <span className="step-dot" aria-hidden="true">
                      {s.status === 'done' ? <Icon name="check" size={16} stroke={3} /> : bn(i + 1)}
                    </span>
                    {s.status === 'current' ? (
                      <CurrentStep s={s} v={v} now={now} onAdd={addPaper} />
                    ) : (
                      <div className="step-body">
                        <div className="t1">
                          {s.title}
                          <span className="sr-only">{s.status === 'done' ? tr(' — শেষ', ' — done') : tr(' — বাকি', ' — to do')}</span>
                        </div>
                        <div className="t2">
                          {s.status === 'done'
                            ? `${tr('শেষ হয়েছে', 'Done')} · ${s.doneNote ?? dayMonthShort(s.doneAt!)}`
                            : s.availableFrom
                              ? tr(`${dayMonthShort(s.availableFrom)} থেকে পাওয়া যাবে`, `Opens ${dayMonthShort(s.availableFrom)}`)
                              : s.pendingNote}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            {fromNotice && (
              <div className="glass">
                <button className="li press" style={{ padding: '14px 16px' }} aria-expanded={feeOpen} aria-controls="fee-how" onClick={() => setFeeOpen((o) => !o)}>
                  <span className="sq sb">
                    <Icon name="taka" />
                  </span>
                  <span className="grow">
                    <span className="t1" style={{ display: 'block' }}>
                      {tr('ফি কীভাবে দিয়েছিলেন', 'How you paid the fee')}
                    </span>
                    <span className="t2" style={{ display: 'block' }}>
                      {tr('বিকাশ Pay Bill · ৪টা ধাপ', 'bKash Pay Bill · 4 steps')}
                    </span>
                  </span>
                  <span className={`mut chev${feeOpen ? ' open' : ''}`}>
                    <Icon name="chevron" />
                  </span>
                </button>
                {feeOpen && (
                  <div id="fee-how" className="fee-how">
                    <ol>
                      <li>{tr('বিকাশ app খুলে Pay Bill-এ যান', 'Open the bKash app and go to Pay Bill')}</li>
                      <li>{tr('প্রতিষ্ঠানের তালিকায় বিশ্ববিদ্যালয়ের নাম খুঁজুন', 'Find the university in the list of organisations')}</li>
                      <li>{tr(`আবেদনের ID আর ${bnNum(plan.fee)} টাকা লিখুন`, `Enter your application ID and Tk ${bnNum(plan.fee)}`)}</li>
                      <li>{tr('PIN দিয়ে নিশ্চিত করুন, TrxID রেখে দিন', 'Confirm with your PIN and keep the TrxID')}</li>
                    </ol>
                    <div className="row between" style={{ gap: 8 }}>
                      <button className="tag tj" onClick={() => setNotice(3)}>
                        {tr('নোটিশ পৃ. ৩', 'Notice p. 3')}
                      </button>
                      <Link to="/vault" className="sm link" style={{ color: 'var(--jade-ink)', fontWeight: 600 }}>
                        {tr('রসিদ ভল্টে আছে', 'Receipt is in your vault')}
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="glass" style={{ padding: '3px 0' }}>
              <div className="li" style={{ padding: '14px 16px' }}>
                <span className="sq si">
                  <Icon name="bell" />
                </span>
                <div className="grow">
                  <div className="t1">{plan.reminders ? tr('রিমাইন্ডার চালু', 'Reminders on') : tr('রিমাইন্ডার বন্ধ', 'Reminders off')}</div>
                  <div className="t2">
                    {plan.reminders
                      ? tr('শেষ তারিখের আগের দিন ও শেষ দিন সকালে', 'The day before and on the morning of the last date')
                      : tr('চালু করলে শেষ তারিখের আগে মনে করিয়ে দেব', "Turn on and we'll remind you before the last date")}
                  </div>
                </div>
                <Switch
                  on={plan.reminders}
                  label={tr('রিমাইন্ডার', 'Reminders')}
                  onToggle={() => {
                    dispatch({ type: 'toggleReminders', planId: plan.id });
                    toast(plan.reminders ? tr('রিমাইন্ডার বন্ধ করা হলো', 'Reminders turned off') : tr('রিমাইন্ডার চালু হলো', 'Reminders turned on'), plan.reminders ? 'info' : 'ok');
                  }}
                />
              </div>
              <div className="dv" />
              <button className="li press" style={{ padding: '14px 16px' }} onClick={toCalendar}>
                <span className="sq sb">
                  <Icon name="calendar" />
                </span>
                <span className="grow">
                  <span className="t1" style={{ display: 'block' }}>
                    {tr('ফোনের ক্যালেন্ডারে যোগ করুন', 'Add to my phone calendar')}
                  </span>
                  <span className="t2" style={{ display: 'block' }}>
                    {tr('App বন্ধ থাকলেও মনে করিয়ে দেবে', 'Reminds you even when LifeOps is closed')}
                  </span>
                </span>
                <Icon name="download" size={19} className="mut" />
              </button>
            </div>

            <div className="row plan-manage">
              <button className="reset-link" onClick={() => void picture()}>
                <Icon name="share" size={16} /> {tr('ছবি হিসেবে শেয়ার', 'Share as a picture')}
              </button>
              <button className="reset-link" onClick={() => printPlan(plan, state.docs, state.profile.name || undefined)}>
                <Icon name="download" size={16} /> {tr('চেকলিস্ট প্রিন্ট / PDF', 'Print or save as PDF')}
              </button>
              {!fromNotice && (
                <>
                  <button className="reset-link" onClick={() => editPlan(plan.id)}>
                    <Icon name="edit" size={16} /> {tr('প্ল্যান বদলান', 'Edit plan')}
                  </button>
                  <button className="reset-link" style={{ color: 'var(--ember-ink)' }} onClick={() => setRemoveOpen(true)}>
                    <Icon name="trash" size={16} /> {tr('প্ল্যানটা মুছে ফেলুন', 'Delete this plan')}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="col-b sticky">
            {action && (
              <div className="d-only glass next-act">
                <div className="sm mut">{v.current ? `${tr(`ধাপ ${bn(v.current.index + 1)}`, `Step ${v.current.index + 1}`)} · ${v.current.title}` : ''}</div>
                {action}
              </div>
            )}
            {!action && !v.current && (
              <div className="d-only glass next-act">
                <div className="row" style={{ gap: 10 }}>
                  <span className="sq sj">
                    <Icon name="check" stroke={2.5} />
                  </span>
                  <div className="t1">{tr('সব ধাপ শেষ', 'All steps done')}</div>
                </div>
              </div>
            )}
            {fromNotice ? (
              <section className="glass chat" aria-labelledby="chat-h">
                <div className="row" style={{ gap: 8 }}>
                  <span style={{ color: 'var(--iris-ink)', display: 'flex' }}>
                    <Icon name="chat" />
                  </span>
                  <h2 id="chat-h" className="chat-h">
                    {tr('নোটিশ নিয়ে প্রশ্ন করুন', 'Ask about the notice')}
                  </h2>
                </div>
                <div className="msgs" aria-live="polite">
                  {state.chat.map((m) =>
                    m.from === 'me' ? (
                      <div key={m.id} className="msg me">
                        {m.text}
                      </div>
                    ) : (
                      <div key={m.id} className="msg ai">
                        {m.text}{' '}
                        {m.page && (
                          <button className="src" onClick={() => setNotice(m.page!)}>
                            {tr(`পৃ. ${bn(m.page)} দেখুন`, `See p. ${m.page}`)}
                          </button>
                        )}
                      </div>
                    ),
                  )}
                  {typing && (
                    <div className="msg ai typing" aria-label={tr('উত্তর লিখছি', 'Typing an answer')}>
                      <i />
                      <i />
                      <i />
                    </div>
                  )}
                </div>
                <div className="suggest">
                  {suggest().map((s) => (
                    <button key={s} className="chip" onClick={() => ask(s)} disabled={typing}>
                      {s}
                    </button>
                  ))}
                </div>
                <form className="chat-input" onSubmit={send}>
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={tr('আরও কিছু জানতে চান…', 'Ask something else…')}
                    aria-label={tr('নোটিশ নিয়ে প্রশ্ন লিখুন', 'Type a question about the notice')}
                    enterKeyHint="send"
                  />
                  <button type="submit" className="ib send" aria-label={tr('পাঠান', 'Send')} disabled={!q.trim() || typing}>
                    <Icon name="send" />
                  </button>
                </form>
              </section>
            ) : plan.read ? (
              <NoticeChat plan={plan} />
            ) : (
              <section className="glass li" style={{ padding: 16, alignItems: 'flex-start' }}>
                <span className="sq si">
                  <Icon name="sparkle" />
                </span>
                <div>
                  <div className="t1">{tr('নোটিশ থেকে প্রশ্ন-উত্তর', 'Questions about your notice')}</div>
                  <div className="t2" style={{ lineHeight: 1.5 }}>
                    {tr(
                      'নিজের নোটিশের ছবি বা PDF দিলে AI পড়ে প্ল্যান বানাবে। তখন এখানে নোটিশ নিয়ে প্রশ্নও করা যাবে।',
                      'Add a photo or PDF of your notice and AI reads it into a plan. Questions about the notice will come here too.',
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      <div className="foot m-only">{action}</div>

      {plan.notice && <NoticeSheet plan={plan} page={notice} onClose={() => setNotice(null)} />}
      <Sheet open={removeOpen} onClose={() => setRemoveOpen(false)} title={tr('প্ল্যান মুছবেন?', 'Delete this plan?')}>
        <p className="mut" style={{ fontSize: 15, lineHeight: 1.55 }}>
          {tr(
            `"${plan.short}" আর এর শেষ তারিখ টাইমলাইন থেকে মুছে যাবে। ভল্টের কাগজ থাকবে।`,
            `"${plan.short}" and its last date will be removed from your timeline. Papers in your vault stay.`,
          )}
        </p>
        <button
          className="btn be"
          onClick={() => {
            const events = state.events.filter((e) => e.planId === plan.id || e.deadlineOf === plan.id);
            const removed = plan;
            dispatch({ type: 'removePlan', id: plan.id });
            toast(tr('প্ল্যান মুছে ফেলা হলো', 'Plan deleted'), 'info', {
              label: tr('ফেরত আনুন', 'Undo'),
              run: () => dispatch({ type: 'restorePlan', plan: removed, events }),
            });
            // its notice copy goes once Undo is no longer offered
            setTimeout(() => void pruneNoticeFiles(), 15_000);
            navigate('/plans', { replace: true });
          }}
        >
          <Icon name="trash" /> {tr('হ্যাঁ, মুছে ফেলুন', 'Yes, delete it')}
        </button>
        <button className="btn bg" onClick={() => setRemoveOpen(false)} data-autofocus>
          {tr('থাক', 'Cancel')}
        </button>
      </Sheet>
    </div>
  );
}

function CurrentStep({ s, v, now, onAdd }: { s: StepView; v: PlanView; now: number; onAdd: (id: string) => void }) {
  return (
    <div className="holo step-card">
      <div className="in">
        <div className="row between" style={{ gap: 8 }}>
          <span className="tag ti">{v.waiting ? tr('পরের ধাপ', 'Next step') : tr('এখন এই ধাপ', 'Do this now')}</span>
          <span className="sm mut">
            {v.waiting && s.availableFrom
              ? daysAhead(s.availableFrom, now)
              : tr(`শেষ দিন ${dayMonthShort(v.plan.deadline)}`, `Due ${dayMonthShort(v.plan.deadline)}`)}
          </span>
        </div>
        <div className="step-title">{s.title}</div>
        {s.detail && <p className="sm step-detail">{s.detail}</p>}
        {s.bring && s.bring.length > 0 && (
          <p className="sm step-note">
            {tr('আরও লাগবে: ', 'Also needed: ')}
            {s.bring.join(', ')}
          </p>
        )}
        {s.papers.length > 0 && (
          <ul className="papers" aria-label={tr('যে কাগজ লাগবে', 'Papers needed')}>
            {s.papers.map((p) => (
              <li key={p.doc.id} className="row">
                <Mini kind={p.ok ? 'ok' : 'warn'} />
                <span className="grow" style={{ fontSize: 15, color: p.ok ? undefined : 'var(--saffron-ink)' }}>
                  {p.doc.title}
                  <span className="sr-only">{p.ok ? tr(' — ভল্টে আছে', ' — in your vault') : tr(' — নেই', ' — missing')}</span>
                </span>
                {p.ok ? (
                  <span className="sm mut" aria-hidden="true">
                    {tr('ভল্টে আছে', 'In vault')}
                  </span>
                ) : (
                  <button className="add-paper" onClick={() => onAdd(p.doc.id)}>
                    {tr('যোগ করুন', 'Add')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {s.papers.length > 0 && v.missing.length === 0 && (
          <p className="sm step-note ok">
            {tr('সব কাগজ তৈরি। ওয়েবসাইটে upload করা হলে নিচের বোতামে চাপুন।', 'All papers ready. Once they are uploaded on the website, tap the button below.')}
          </p>
        )}
        {v.waiting && s.availableFrom && (
          <p className="sm step-note">
            {tr(`${dayMonth(s.availableFrom)} থেকে পাওয়া যাবে। সময় হলে মনে করিয়ে দেব।`, `Opens on ${dayMonth(s.availableFrom)}. We'll remind you when it's time.`)}
          </p>
        )}
        {!s.papers.length && !s.availableFrom && s.pendingNote && <p className="sm step-note">{s.pendingNote}</p>}
        {!s.papers.length && !s.availableFrom && !s.pendingNote && !v.waiting && (
          <p className="sm step-note">
            {tr(`শেষ হলে নিচের বোতামে চাপুন। আরও ${bn(v.total - v.done - 1)}টা ধাপ বাকি থাকবে।`, `Tap the button below when it's done. ${plural(v.total - v.done - 1, 'step')} will remain.`)}
          </p>
        )}
      </div>
    </div>
  );
}
