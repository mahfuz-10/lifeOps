import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { Brand } from '../components/Logo';
import { openPalette } from '../components/Palette';
import { PageTip } from '../components/Guide';
import { openPlanMaker } from '../components/PlanMaker';
import { DocsCard, DueCard, MedCard } from '../components/Rail';
import { openProfile, openSettings } from '../components/Settings';
import { AvatarFace, openAccount } from '../components/Account';
import { profileItems, profileScore } from '../state/account';
import { expiringDocs } from '../lib/expiry';
import { useInstall } from '../lib/install';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { SectionHead } from '../components/bits';
import { bn, clock, dayMonth, dayMonthShort, day2, dayShort, daysAhead, daysLeft, greeting, plural } from '../lib/bn';
import { canListen, listen, pickNotice } from '../lib/device';
import { dropQueued, onQueueChange, queuedNotices, setPendingNotice } from '../lib/notice';
import { useOnline } from '../lib/nearby';
import { tr } from '../lib/i18n';
import { EVENT_INK, eventNote, focusPlan, planView, upcoming } from '../state/derive';
import { useNow, useStore } from '../state/store';
import type { Plan } from '../state/types';

const services = (): { label: string; icon: IconName; tone: string; to: string }[] => [
  { label: tr('ভর্তি', 'Admission'), icon: 'cap', tone: 'sj', to: '/plans?start=admission' },
  { label: tr('পাসপোর্ট', 'Passport'), icon: 'passport', tone: 'si', to: '/plans?start=passport' },
  { label: tr('লাইসেন্স', 'Licence'), icon: 'idcard', tone: 'sb', to: '/plans?start=license' },
  { label: tr('হাসপাতাল', 'Hospital'), icon: 'pulse', tone: 'sp', to: '/plans#hospital' },
];

/** Plain keyword routing for the ask bar until the AI service is connected. Works in both languages. */
const intents = (plan?: Plan): { re: RegExp; to: string; say: string }[] => [
  { re: /রক্ত|blood|ডোনার|donor/i, to: '/sos/blood', say: tr('রক্ত খোঁজার পাতা খুলছি', 'Opening blood search') },
  {
    re: /জরুরি|বিপদ|sos|আগুন|ফায়ার|fire|পুলিশ|police|দুর্ঘটনা|accident|অ্যাম্বুলেন্স|ambulance|emergency/i,
    to: '/sos',
    say: tr('জরুরি সাহায্য খুলছি', 'Opening emergency help'),
  },
  {
    re: /ভর্তি|admission|রাবি|বিশ্ববিদ্যালয়|university|ভার্সিটি|varsity|গুচ্ছ|gst/i,
    to: plan?.icon === 'cap' ? `/plan/${plan.id}` : '/plans?start=admission',
    say: tr('ভর্তির প্ল্যান খুলছি', 'Opening your admission plan'),
  },
  { re: /হাসপাতাল|ডাক্তার|doctor|appointment|চেকআপ|checkup|hospital/i, to: '/plans#hospital', say: tr('হাসপাতালের প্রস্তুতি দেখাচ্ছি', 'Showing your hospital checklist') },
  { re: /পাসপোর্ট|passport/i, to: '/plans?start=passport', say: tr('পাসপোর্টের গাইড খুলছি', 'Opening the passport guide') },
  { re: /লাইসেন্স|license|licence|ড্রাইভিং|driving/i, to: '/plans?start=license', say: tr('লাইসেন্সের গাইড খুলছি', 'Opening the licence guide') },
  { re: /চাকরি|job|নিয়োগ|circular|recruit/i, to: '/plans?start=job', say: tr('চাকরির গাইড খুলছি', 'Opening the job guide') },
  {
    re: /কাগজ|ডকুমেন্ট|document|paper|নম্বরপত্র|transcript|সার্টিফিকেট|certificate|ভল্ট|vault|এনআইডি|পরিচয়পত্র|nid/i,
    to: '/vault',
    say: tr('আপনার ভল্ট খুলছি', 'Opening your vault'),
  },
  { re: /তারিখ|কবে|when|date|রিমাইন্ডার|remind|সময়সূচি|schedule|ক্যালেন্ডার|calendar/i, to: '/timeline', say: tr('টাইমলাইন খুলছি', 'Opening your timeline') },
  { re: /setting|সেটিং|ভাষা|language|theme|থিম|profile|প্রোফাইল/i, to: '#settings', say: tr('সেটিংস খুলছি', 'Opening settings') },
];

export default function Home() {
  const { state, dispatch } = useStore();
  const now = useNow();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const plan = focusPlan(state, now);
  const v = plan ? planView(plan, state.docs, now) : null;
  const urgent = state.plans.filter((p) => planView(p, state.docs, now).urgent).length;
  const next = upcoming(state.events, now)
    .filter((e) => !e.deadlineOf)
    .slice(0, 3);
  const firstName = state.profile.name.split(' ')[0];

  /* ---- ask bar ---- */
  const [q, setQ] = useState('');
  const [thinking, setThinking] = useState(false);
  const [hint, setHint] = useState(false);
  const [listening, setListening] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const askRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if ((location.state as { focusAsk?: boolean } | null)?.focusAsk) askRef.current?.focus();
  }, [location.state]);
  useEffect(() => () => stopRef.current?.(), []);

  const run = (text: string) => {
    const t = text.trim();
    if (!t) return;
    const hit = intents(plan).find((i) => i.re.test(t));
    if (!hit) {
      setHint(true);
      toast(tr('এটা নিয়ে প্ল্যান বানাতে notice-এর ছবি বা ফাইল দিন', 'To make a plan for this, add a photo or file of the notice'), 'info');
      return;
    }
    setThinking(true);
    setTimeout(() => {
      setThinking(false);
      setQ('');
      toast(hit.say, 'ok');
      if (hit.to === '#settings') openSettings();
      else navigate(hit.to);
    }, 650);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(q);
  };
  const toggleMic = () => {
    if (listening) {
      stopRef.current?.();
      return;
    }
    if (!canListen()) {
      toast(tr('এই browser-এ ভয়েস চলে না, লিখে দিন', "Voice isn't supported in this browser. Please type instead"), 'warn');
      askRef.current?.focus();
      return;
    }
    let heard = '';
    const stop = listen({
      onText: (t) => {
        heard = t;
        setQ(t);
      },
      onEnd: (err) => {
        setListening(false);
        stopRef.current = null;
        if (err === 'not-allowed') toast(tr('মাইক্রোফোনের অনুমতি দিন', 'Please allow the microphone'), 'warn');
        else if (heard) run(heard);
      },
    });
    if (stop) {
      stopRef.current = stop;
      setListening(true);
    }
  };

  /* ---- uploads ---- */
  const fromFile = async (camera: boolean) => {
    const files = await pickNotice(camera);
    if (!files.length) return;
    setPendingNotice(files);
    navigate('/scan');
  };

  /* ---- notifications ---- */
  const [notifOpen, setNotifOpen] = useState(false);
  const notes: { icon: IconName; tone: string; title: string; sub: string; to: string }[] = [];
  for (const p of state.plans) {
    const pv = planView(p, state.docs, now);
    if (pv.urgent)
      notes.push({
        icon: 'clock',
        tone: 'ss',
        title: tr(`${p.short}: শেষ তারিখ ঘনিয়ে আসছে`, `${p.short}: deadline is close`),
        sub: `${dayMonth(p.deadline)} · ${daysLeft(p.deadline, now)}`,
        to: `/plan/${p.id}`,
      });
  }
  for (const e of next)
    notes.push({
      icon: e.type === 'appointment' ? 'calendar' : 'bell',
      tone: e.type === 'appointment' ? 'sb' : 'si',
      title: e.homeTitle ?? e.title,
      sub: `${daysAhead(e.at, now)}${e.allDay ? '' : ' · ' + clock(e.at)}`,
      to: e.link ?? '/timeline',
    });

  const stepNo = v ? (v.current ? v.current.index + 1 : v.total) : 0;

  return (
    <div className="screen has-nav" data-screen="home">
      <div className="wrap">
        <header className="row between">
          <Link to="/" className="only-mobile" aria-label={tr('LifeOps হোম', 'LifeOps home')}>
            <Brand compact />
          </Link>
          <div className="row" style={{ gap: 8, marginLeft: 'auto' }}>
            <button className="ib only-mobile" aria-label={tr('খুঁজুন', 'Search')} onClick={openPalette}>
              <Icon name="search" size={21} />
            </button>
            <button
              className="ib"
              aria-label={state.notifSeen || !notes.length ? tr('নোটিফিকেশন', 'Notifications') : tr(`নোটিফিকেশন, ${bn(notes.length)}টা নতুন`, `Notifications, ${notes.length} new`)}
              onClick={() => {
                setNotifOpen(true);
                dispatch({ type: 'notifSeen' });
              }}
            >
              <Icon name="bell" size={21} />
              {!state.notifSeen && notes.length > 0 && <span className="bell-dot" />}
            </button>
            <button className="ib only-mobile" aria-label={tr('সেটিংস', 'Settings')} onClick={openSettings}>
              <Icon name="settings" size={21} />
            </button>
            <button className="avatar" aria-label={tr('অ্যাকাউন্ট', 'Account')} onClick={openAccount}>
              <AvatarFace profile={state.profile} />
            </button>
          </div>
        </header>

        <div>
          <div className="mut" style={{ fontSize: 15 }}>
            {greeting(now)}
            {firstName ? `, ${firstName}` : ''}
          </div>
          <h1 className="h1" style={{ marginTop: 2 }}>
            {!plan ? (
              <>
                {tr('চলুন, ', "Let's get your ")}
                <span className="grad">{tr('প্রথম কাজটা', 'first task')}</span>
                {tr(' গুছিয়ে ফেলি।', ' organised.')}
              </>
            ) : urgent > 0 ? (
              <>
                {tr('আজ ', '')}
                <span className="grad">{tr(`${bn(urgent)}টা কাজ`, plural(urgent, 'task'))}</span>
                {tr(' জরুরি।', urgent === 1 ? ' needs you today.' : ' need you today.')}
                <br />
                {tr('বাকি সব ঠিকঠাক চলছে।', 'Everything else is on track.')}
              </>
            ) : (
              <>
                {tr('আজ ', '')}
                <span className="grad">{tr('কোনো কাজ', 'Nothing')}</span>
                {tr(' জরুরি নয়।', ' is urgent today.')}
                <br />
                {tr('সব ঠিকঠাক চলছে।', 'Everything is on track.')}
              </>
            )}
          </h1>
        </div>

        <div className="split home-split">
          <div className="col-a">
            <PageTip
              id="home"
              icon="home"
              title={tr('হোম: আজ কী করবেন', 'Home: what to do today')}
              points={[
                { icon: 'checklist', text: tr('বড় card-এ এখনকার সবচেয়ে জরুরি কাজ', 'The big card shows the most urgent task right now') },
                { icon: 'camera', text: tr('নোটিশের ছবি দিলে ধাপে ধাপে প্ল্যান বানাবে', 'Add a photo of a notice to turn it into a plan') },
                { icon: 'shield', text: tr('বিপদে লাল SOS বোতাম', 'In an emergency, press the red SOS button') },
              ]}
            >
              {tr(
                'যা করার আছে তার সারাংশ এক জায়গায়। কিছু জানতে চাইলে প্রশ্নের ঘরে লিখুন বা মাইক চেপে বলুন।',
                'Everything you need to do, at a glance. Ask anything in the box below, or tap the mic and say it.',
              )}
            </PageTip>
            <ProfileNudge />
            <QueueCard />
            <ExpiryCard />

            {plan && v ? (
              <section className="holo hero" aria-labelledby="now-title">
                <div className="in" style={{ padding: 18 }}>
                  <div className="row between" style={{ gap: 8 }}>
                    {v.applied && v.waiting && v.current?.availableFrom ? (
                      <span className="tag tj">
                        <Icon name="clock" size={14} /> {daysAhead(v.current.availableFrom, now)}
                      </span>
                    ) : (
                      <span className={`tag ${v.urgent ? 'ts' : 'tj'}`}>
                        <Icon name="clock" size={14} /> {daysLeft(plan.deadline, now)}
                      </span>
                    )}
                    <span className="sm mut">{plan.label}</span>
                  </div>
                  <div className="sm mut" style={{ marginTop: 14 }}>
                    {v.waiting ? tr('পরের কাজ', 'Up next') : tr('এখন যা করবেন', 'Do this now')}
                  </div>
                  <div id="now-title" className="hero-title">
                    {v.current ? (v.waiting ? v.current.title : (v.current.doIt ?? v.current.title)) : tr('সব ধাপ শেষ', 'All steps done')}
                  </div>
                  <div className="segs" role="img" aria-label={tr(`${bn(v.total)}টা ধাপের মধ্যে ${bn(v.done)}টা শেষ`, `${v.done} of ${v.total} steps done`)}>
                    {v.steps.map((s) => (
                      <i key={s.id} className={s.status} />
                    ))}
                  </div>
                  <div className="row between sm" style={{ marginTop: 8, gap: 8 }}>
                    <span className="mut">{tr(`ধাপ ${bn(stepNo)}/${bn(v.total)}`, `Step ${stepNo} of ${v.total}`)}</span>
                    {v.missing.length > 0 ? (
                      <span style={{ color: 'var(--saffron-ink)' }}>
                        {v.missing.length === 1
                          ? tr(`${v.missing[0].title} এখনো নেই`, `${v.missing[0].title} missing`)
                          : tr(`${bn(v.missing.length)}টা কাগজ এখনো নেই`, `${v.missing.length} papers missing`)}
                      </span>
                    ) : v.waiting && v.current?.availableFrom ? (
                      <span className="mut">{tr(`${dayMonthShort(v.current.availableFrom)} থেকে পাওয়া যাবে`, `Opens ${dayMonthShort(v.current.availableFrom)}`)}</span>
                    ) : v.current?.papers.length ? (
                      <span style={{ color: 'var(--jade-ink)' }}>{tr('সব কাগজ তৈরি', 'All papers ready')}</span>
                    ) : null}
                  </div>
                  <div className="row" style={{ gap: 10, marginTop: 16 }}>
                    <Link to={`/plan/${plan.id}#current`} className="btn bp" style={{ flex: 1 }}>
                      {v.waiting || !v.current ? tr('প্ল্যান দেখুন', 'View plan') : tr('শুরু করুন', 'Start')} <Icon name="arrow" size={18} />
                    </Link>
                    {!v.waiting && v.current && (
                      <Link to={`/plan/${plan.id}`} className="btn bg auto">
                        {tr('পুরো প্ল্যান', 'Full plan')}
                      </Link>
                    )}
                  </div>
                </div>
              </section>
            ) : (
              <section className="holo hero" aria-labelledby="first-title">
                <div className="in" style={{ padding: 20 }}>
                  <span className="tag tj">
                    <Icon name="sparkle" size={14} /> {tr('শুরু করুন', 'Get started')}
                  </span>
                  <div id="first-title" className="hero-title" style={{ marginTop: 14 }}>
                    {tr('আপনার প্রথম প্ল্যান বানান', 'Make your first plan')}
                  </div>
                  <p className="t2" style={{ marginTop: 6, lineHeight: 1.5 }}>
                    {tr(
                      'ভর্তি, পাসপোর্ট, লাইসেন্স বা যেকোনো কাজ। শেষ তারিখ দিলে আগেভাগে মনে করিয়ে দেব।',
                      "Admission, passport, licence or anything else. Add the last date and we'll remind you in good time.",
                    )}
                  </p>
                  <div className="row" style={{ gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                    <button className="btn bp" style={{ flex: 1, minWidth: 180 }} onClick={() => openPlanMaker()}>
                      <Icon name="plus" stroke={2.5} /> {tr('প্ল্যান তৈরি করুন', 'Create a plan')}
                    </button>
                    <Link to="/plans" className="btn bg auto">
                      {tr('টেমপ্লেট দেখুন', 'Browse templates')}
                    </Link>
                  </div>
                </div>
              </section>
            )}

            {/* ask anything */}
            <div>
              <form className={`glass ask${listening ? ' live' : ''}`} onSubmit={submit} role="search">
                <span className="ask-ic" aria-hidden="true">
                  {thinking ? <span className="spinner" /> : <Icon name="sparkle" size={20} />}
                </span>
                <input
                  ref={askRef}
                  className="ask-input"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setHint(false);
                  }}
                  placeholder={listening ? tr('শুনছি… বলুন', 'Listening… go ahead') : tr('যেকোনো notice বা সমস্যা লিখুন…', 'Ask about any notice or task…')}
                  aria-label={tr('যেকোনো notice বা সমস্যা লিখুন', 'Ask about any notice or task')}
                  enterKeyHint="send"
                  autoComplete="off"
                />
                {q.trim() && !listening ? (
                  <button type="submit" className="ib ask-btn go" aria-label={tr('পাঠান', 'Send')} disabled={thinking}>
                    <Icon name="arrow" size={20} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`ib ask-btn mic${listening ? ' live' : ''}`}
                    aria-label={listening ? tr('শোনা বন্ধ করুন', 'Stop listening') : tr('বলে দিন', 'Speak')}
                    onClick={toggleMic}
                  >
                    <Icon name="mic" size={20} />
                  </button>
                )}
              </form>
              <div className={`row chips${hint ? ' nudge' : ''}`} style={{ gap: 8, marginTop: 10 }}>
                <button className="chip" onClick={() => fromFile(false)}>
                  <Icon name="file" size={17} />
                  {tr('ফাইল দিন', 'Add file')}
                </button>
                <button className="chip" onClick={() => fromFile(true)}>
                  <Icon name="camera" size={17} />
                  {tr('ছবি তুলুন', 'Take photo')}
                </button>
                <Link className="chip" to="/scan" state={{ paste: true }}>
                  <Icon name="edit" size={17} />
                  {tr('লেখা পেস্ট', 'Paste text')}
                </Link>
                <Link className="chip" to="/scan">
                  <Icon name="scan" size={17} />
                  {tr('স্ক্যান', 'Scan')}
                </Link>
              </div>
            </div>

            <SectionHead title={tr('সামনে যা আছে', 'Coming up')} link={{ to: '/timeline', label: tr('টাইমলাইন', 'Timeline') }} />
            <div className="glass" style={{ padding: '3px 0' }}>
              {next.length === 0 && (
                <Link to="/timeline?add=1" className="li press">
                  <span className="sq sb">
                    <Icon name="plus" stroke={2.5} />
                  </span>
                  <span className="grow">
                    <span className="t1" style={{ display: 'block' }}>
                      {tr('সামনে কিছু নেই', 'Nothing coming up')}
                    </span>
                    <span className="t2" style={{ display: 'block' }}>
                      {tr('কোনো তারিখ বা appointment যোগ করুন', 'Add a date or an appointment')}
                    </span>
                  </span>
                  <span className="mut">
                    <Icon name="chevron" />
                  </span>
                </Link>
              )}
              {next.map((e, i) => (
                <Fragment key={e.id}>
                  {i > 0 && <div className="dv" />}
                  <Link to={e.link ?? (e.planId ? `/plan/${e.planId}` : '/timeline')} className="li press">
                    <div className="datebox">
                      <div className="dnum" style={{ color: EVENT_INK[e.type] }}>
                        {day2(e.at)}
                      </div>
                      <div className="sm mut">{dayShort(e.at)}</div>
                    </div>
                    <div className="grow">
                      <div className="t1">{e.homeTitle ?? e.title}</div>
                      <div className="t2">{[e.allDay ? '' : clock(e.at), eventNote(e, state, now, 'home')].filter(Boolean).join(' · ')}</div>
                    </div>
                  </Link>
                </Fragment>
              ))}
            </div>

            <SectionHead title={tr('সেবা', 'Services')} link={{ to: '/plans', label: tr('সব দেখুন', 'See all') }} />
            <div className="services">
              {services().map((s) => (
                <Link key={s.to} to={s.to} className="glass svc">
                  <span className={`sq ${s.tone}`}>
                    <Icon name={s.icon} />
                  </span>
                  <span>{s.label}</span>
                </Link>
              ))}
            </div>
            <InstallCard />
          </div>

          <div className="col-b d-only sticky">
            {plan && <DueCard plan={plan} />}
            <DocsCard />
            <MedCard />
          </div>
        </div>
      </div>

      <Sheet open={notifOpen} onClose={() => setNotifOpen(false)} title={tr('নোটিফিকেশন', 'Notifications')}>
        {notes.length === 0 ? (
          <div className="glass li" style={{ padding: '14px 16px' }}>
            <span className="sq sj">
              <Icon name="check" />
            </span>
            <span className="t2">{tr('এখন নতুন কিছু নেই।', "You're all caught up.")}</span>
          </div>
        ) : (
          <div className="glass" style={{ padding: '3px 0' }}>
            {notes.map((n, i) => (
              <Fragment key={n.title + i}>
                {i > 0 && <div className="dv" />}
                <Link to={n.to} className="li press" onClick={() => setNotifOpen(false)}>
                  <span className={`sq ${n.tone}`}>
                    <Icon name={n.icon} />
                  </span>
                  <span className="grow">
                    <span className="t1" style={{ display: 'block' }}>
                      {n.title}
                    </span>
                    <span className="t2" style={{ display: 'block' }}>
                      {n.sub}
                    </span>
                  </span>
                  <span className="mut">
                    <Icon name="chevron" />
                  </span>
                </Link>
              </Fragment>
            ))}
          </div>
        )}
        <button
          className="btn bg"
          onClick={() => {
            setNotifOpen(false);
            setTimeout(openSettings, 120);
          }}
        >
          <Icon name="bell" size={19} /> {tr('ফোনে রিমাইন্ডার সেটিংস', 'Phone reminder settings')}
        </button>
      </Sheet>
    </div>
  );
}

/** For a guest or an unfinished profile: what to add so SOS and the Medical ID can help. */
function ProfileNudge() {
  const { state } = useStore();
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('lifeops.nudge') === '1');
  const score = profileScore(state);
  if (state.mode === 'demo' || score === 100 || hidden) return null;
  const missing = profileItems(state).filter((i) => !i.done);
  const guest = state.mode === 'guest';
  return (
    <section className="glass nudge" aria-label={tr('প্রোফাইল', 'Profile')}>
      <div className="nudge-ring" style={{ ['--p' as string]: score }} aria-hidden="true">
        <span>{score}%</span>
      </div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="t1">{guest ? tr('আপনি অতিথি হিসেবে আছেন', "You're using LifeOps as a guest") : tr('প্রোফাইল প্রায় তৈরি', 'Your profile is almost ready')}</div>
        <div className="t2">
          {tr('যোগ করুন: ', 'Add ')}
          {listOf(missing.map((m) => m.label.toLowerCase()))}
          {tr('। তাহলে বিপদে SOS আর Medical ID পুরো কাজ করবে।', ' so SOS and your Medical ID can help in an emergency.')}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          <button className="btn bp sm" onClick={openProfile}>
            {guest ? tr('তথ্য যোগ করুন', 'Add my details') : tr('শেষ করুন', 'Finish profile')}
          </button>
          <button
            className="btn bg sm"
            onClick={() => {
              sessionStorage.setItem('lifeops.nudge', '1');
              setHidden(true);
            }}
          >
            {tr('পরে', 'Later')}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Papers that expire soon (passport, licence…), most urgent first. */
/** Notices saved while offline, waiting to be read. */
function QueueCard() {
  const navigate = useNavigate();
  const online = useOnline();
  const [list, setList] = useState(queuedNotices);
  useEffect(() => onQueueChange(() => setList(queuedNotices())), []);
  if (!list.length) return null;
  const q = list[0];
  return (
    <div className="glass li queue-home">
      <span className="sq si">
        <Icon name={online ? 'sparkle' : 'cloud'} />
      </span>
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="t1" style={{ display: 'block' }}>
          {list.length > 1 ? tr(`${bn(list.length)}টা নোটিশ পড়ার অপেক্ষায়`, `${list.length} notices waiting to be read`) : tr('একটা নোটিশ পড়ার অপেক্ষায়', 'A notice is waiting to be read')}
        </span>
        <span className="t2 ell" style={{ display: 'block' }}>
          {online ? tr('নেট আছে, এখন পড়া যাবে', 'You are online: it can be read now') : tr('নেট এলে পড়া যাবে', 'It can be read once you are online')} · {q.name}
        </span>
      </span>
      <button className="btn bp sm" disabled={!online} onClick={() => navigate('/scan', { state: { queued: q.id } })}>
        {tr('পড়ুন', 'Read')}
      </button>
      <button className="ib" aria-label={tr('বাদ দিন', 'Remove')} onClick={() => void dropQueued(q.id)}>
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}

function ExpiryCard() {
  const { state } = useStore();
  const now = useNow();
  const navigate = useNavigate();
  const list = expiringDocs(state.docs, now);
  if (!list.length) return null;
  const top = list[0];
  const bad = top.info.tone !== 'soon';
  return (
    <button className={`glass exp-home press${bad ? ' exp-urgent' : ' exp-soon'}`} onClick={() => navigate('/vault')}>
      <span className="exp-days">
        <b>{top.info.days < 0 ? '!' : bn(top.info.days)}</b>
        <small>{top.info.days < 0 ? tr('শেষ', 'over') : tr('দিন', top.info.days === 1 ? 'day' : 'days')}</small>
      </span>
      <span className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
        <span className="t1" style={{ display: 'block' }}>
          {top.info.days < 0 ? tr(`${top.doc.title}-এর মেয়াদ শেষ`, `${top.doc.title} has expired`) : tr(`${top.doc.title} নবায়ন করুন`, `Renew your ${top.doc.title}`)}
        </span>
        <span className="t2" style={{ display: 'block' }}>
          {top.info.line}
          {list.length > 1 && tr(` · আরো ${bn(list.length - 1)}টি কাগজ`, ` · ${list.length - 1} more ${list.length > 2 ? 'papers' : 'paper'}`)}
        </span>
      </span>
      <Icon name="chevron" size={18} className="mut" />
    </button>
  );
}

const INSTALL_KEY = 'lifeops.installCard';

/** A one-time invitation to put LifeOps on the home screen. */
function InstallCard() {
  const { state } = useStore();
  const { state: inst, install } = useInstall();
  const toast = useToast();
  const [gone, setGone] = useState(() => localStorage.getItem(INSTALL_KEY) === '1');
  if (gone || state.mode === 'setup' || (inst !== 'ready' && inst !== 'ios')) return null;
  const dismiss = () => {
    localStorage.setItem(INSTALL_KEY, '1');
    setGone(true);
  };
  return (
    <section className="glass install-card" aria-label={tr('অ্যাপ ইনস্টল', 'Install the app')}>
      <span className="install-ic" aria-hidden="true">
        <img src="/icons/icon-192.png" alt="" width={44} height={44} />
      </span>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="t1">{tr('LifeOps ফোনে রাখুন', 'Keep LifeOps on your phone')}</div>
        <div className="t2">
          {inst === 'ios'
            ? tr('Safari-তে Share চেপে "Add to Home Screen" দিন। এক ট্যাপেই খুলবে, অফলাইনেও।', 'In Safari, tap Share, then "Add to Home Screen". Opens in one tap, even offline.')
            : tr('হোম স্ক্রিনে আইকন। এক ট্যাপেই খুলবে, ইন্টারনেট ছাড়াও।', 'An icon on your home screen. Opens in one tap, even offline.')}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 10 }}>
          {inst === 'ready' && (
            <button
              className="btn bp sm"
              onClick={async () => {
                if (await install()) {
                  toast(tr('LifeOps ইনস্টল হলো', 'LifeOps installed'), 'ok');
                  dismiss();
                }
              }}
            >
              <Icon name="download" size={18} /> {tr('ইনস্টল করুন', 'Install')}
            </button>
          )}
          <button className="btn bg sm" onClick={dismiss}>
            {inst === 'ios' ? tr('বুঝেছি', 'Got it') : tr('এখন না', 'Not now')}
          </button>
        </div>
      </div>
    </section>
  );
}

/** a, b and c · ক, খ আর গ */
function listOf(items: string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')}${tr(' আর ', ' and ')}${items[items.length - 1]}`;
}
