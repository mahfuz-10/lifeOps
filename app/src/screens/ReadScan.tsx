import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { SectionHead, TopBar, useBack } from '../components/bits';
import { openPlanMaker } from '../components/PlanMaker';
import { useToast } from '../components/Toast';
import { bn, bnNum, dayDiff, dayMonth } from '../lib/bn';
import { celebrate } from '../lib/celebrate';
import { tr } from '../lib/i18n';
import {
  NoticeError,
  dropQueued,
  enqueueNotice,
  hashSource,
  keepNotice,
  kindLabel,
  noticeTime,
  prepareSource,
  readNotice,
  sourceName,
  toPlan,
  type NoticeRead,
  type Prepared,
  type Source,
} from '../lib/notice';
import { useNow, useStore } from '../state/store';

type Status =
  | { kind: 'reading' }
  | { kind: 'done'; notice: NoticeRead }
  | { kind: 'error'; code: string; message: string }
  /** no internet: the notice is saved and reading starts when the connection is back */
  | { kind: 'waiting'; saved: boolean }
  /** this exact notice already has a plan */
  | { kind: 'duplicate'; planId: string; title: string };

/** what the user sees while the AI reads: honest, but alive */
const LINES = () => [
  tr('নোটিশ পাঠাচ্ছি…', 'Sending the notice…'),
  tr('নোটিশ পড়ছি…', 'Reading the notice…'),
  tr('শেষ তারিখ আর ফি খুঁজছি…', 'Finding the last date and fee…'),
  tr('কোন কাগজ লাগবে দেখছি…', 'Working out the papers you need…'),
  tr('ধাপগুলো সাজাচ্ছি…', 'Putting the steps in order…'),
  tr('আর একটু…', 'Almost there…'),
];

const sizeText = (b: number) => (b > 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export default function ReadScan({ source, onPick }: { source: Source; onPick: (camera: boolean) => void }) {
  const { state, dispatch } = useStore();
  const now = useNow();
  const navigate = useNavigate();
  const toast = useToast();
  const close = useBack('/');
  const [status, setStatus] = useState<Status>({ kind: 'reading' });
  const [attempt, setAttempt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const fileName = sourceName(source);
  const prepared = useRef<Prepared[] | null>(null);
  const hash = useRef('');
  const queueId = useRef<string | null>(source.kind === 'saved' ? source.queueId : null);
  /** set when the user chose to read a notice again that already has a plan */
  const force = useRef(false);
  const plansRef = useRef(state.plans);
  plansRef.current = state.plans;
  const [ready, setReady] = useState<Prepared[] | null>(null);
  const [saving, setSaving] = useState(false);

  const thumbs = useMemo(() => (ready ?? []).filter((p) => p.mediaType.startsWith('image/')).map((p) => URL.createObjectURL(p.blob)), [ready]);
  useEffect(() => () => thumbs.forEach((t) => URL.revokeObjectURL(t)), [thumbs]);
  const totalSize = (ready ?? []).reduce((n, f) => n + f.blob.size, 0);
  const pdf = source.kind === 'pdf' || ready?.[0]?.mediaType === 'application/pdf';
  const text = source.kind === 'text' ? source.text : null;

  useEffect(() => {
    const ac = new AbortController();
    let tick: ReturnType<typeof setInterval> | undefined;
    const goOffline = async () => {
      if (!prepared.current) return;
      if (!queueId.current) queueId.current = await enqueueNotice(prepared.current, fileName, hash.current);
      if (!ac.signal.aborted) setStatus({ kind: 'waiting', saved: !!queueId.current });
    };
    const run = async () => {
      setStatus({ kind: 'reading' });
      setElapsed(0);
      if (!prepared.current) {
        prepared.current = await prepareSource(source);
        hash.current = await hashSource(source);
        setReady(prepared.current);
      }
      if (ac.signal.aborted) return;
      const same = !force.current && plansRef.current.find((p) => p.read?.hash && p.read.hash === hash.current);
      if (same) return setStatus({ kind: 'duplicate', planId: same.id, title: same.short || same.title });
      if (!navigator.onLine) return goOffline();
      const started = Date.now();
      tick = setInterval(() => setElapsed(Date.now() - started), 400);
      const notice = await readNotice(prepared.current, ac.signal);
      if (!ac.signal.aborted) setStatus({ kind: 'done', notice });
    };
    run()
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
        if (e instanceof NoticeError && e.code === 'offline') return goOffline();
        const err = e instanceof NoticeError ? e : new NoticeError('failed', tr('পড়তে গিয়ে সমস্যা হলো। আবার চেষ্টা করুন।', 'Something went wrong while reading. Try again.'));
        setStatus({ kind: 'error', code: err.code, message: err.message });
      })
      .finally(() => clearInterval(tick));
    return () => {
      ac.abort();
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, attempt]);

  // back online: start reading by itself
  useEffect(() => {
    if (status.kind !== 'waiting') return;
    const back = () => setAttempt((n) => n + 1);
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [status.kind]);

  const reading = status.kind === 'reading';
  // eases toward 92% while waiting; jumps to 100% when the answer arrives
  const pct = reading ? Math.round(92 * (1 - Math.exp(-elapsed / 16000))) : status.kind === 'done' ? 100 : 0;
  const lines = LINES();
  const line = lines[Math.min(lines.length - 1, Math.floor(elapsed / 4500))];
  const phase = status.kind === 'done' ? 3 : elapsed > 9000 ? 2 : elapsed > 2500 ? 1 : 0;
  const PHASES = [tr('পড়া', 'Read'), tr('বোঝা', 'Understand'), tr('সাজানো', 'Plan')];

  const notice = status.kind === 'done' ? status.notice : null;
  const usable = !!notice?.is_notice;
  const draft = useMemo(() => (notice && notice.is_notice ? toPlan(notice, state.docs, fileName) : null), [notice, state.docs, fileName]);

  const create = async (from?: Element | null) => {
    if (!draft || saving) return;
    setSaving(true);
    // a copy of the notice stays on the phone, to open and ask about later
    const kept = prepared.current ? await keepNotice(draft.plan.id, prepared.current) : [];
    const plan = draft.plan.read ? { ...draft.plan, read: { ...draft.plan.read, files: kept.length ? kept : undefined, hash: hash.current || undefined } } : draft.plan;
    dispatch({ type: 'addPlan', plan });
    for (const e of draft.events) dispatch({ type: 'addEvent', event: e });
    if (queueId.current) void dropQueued(queueId.current);
    celebrate(from);
    toast(tr('প্ল্যান তৈরি হলো', 'Plan created'), 'ok');
    navigate(`/plan/${draft.plan.id}`, { replace: true });
  };

  const title =
    status.kind === 'reading'
      ? tr('নোটিশ পড়া হচ্ছে', 'Reading notice')
      : status.kind === 'error'
        ? tr('পড়া গেল না', "Couldn't read")
        : status.kind === 'waiting'
          ? tr('ইন্টারনেট নেই', 'No internet')
          : status.kind === 'duplicate'
            ? tr('আগেই পড়া হয়েছে', 'Already read')
            : usable
          ? tr('নোটিশ পড়া শেষ', 'Notice read')
          : tr('নোটিশ মনে হচ্ছে না', 'Not a notice');

  return (
    <div className="screen" data-screen="scan">
      <div className="wrap">
        <TopBar
          left={
            <button className="ib" aria-label={tr('বন্ধ করুন', 'Close')} onClick={close}>
              <Icon name="close" />
            </button>
          }
          title={title}
        />
        <div>
          <h1 className="h1" aria-live="polite">
            {reading ? (
              <>
                {tr('পড়ছি, বুঝছি,', 'Reading, understanding,')}
                <br />
                <span className="grad">{tr('সাজাচ্ছি…', 'planning…')}</span>
              </>
            ) : usable ? (
              <>
                {tr('পড়া শেষ,', 'Done reading,')}
                <br />
                <span className="grad">{tr('দেখে নিন।', 'have a look.')}</span>
              </>
            ) : status.kind === 'waiting' ? (
              <>
                {tr('নেট এলেই', 'Reading starts')}
                <br />
                <span className="grad">{tr('পড়া শুরু হবে।', 'when you are online.')}</span>
              </>
            ) : status.kind === 'duplicate' ? (
              <>
                {tr('এই নোটিশের প্ল্যান', 'You already have')}
                <br />
                <span className="grad">{tr('আগেই আছে।', 'a plan for this.')}</span>
              </>
            ) : status.kind === 'error' && status.code === 'not_configured' ? (
              <>
                {tr('AI দিয়ে পড়া', 'AI reading is')}
                <br />
                <span className="grad">{tr('এখনো চালু হয়নি।', 'not on yet.')}</span>
              </>
            ) : status.kind === 'error' ? (
              <>
                {tr('এবার পড়া', 'This time it')}
                <br />
                <span className="grad">{tr('গেল না।', "didn't work.")}</span>
              </>
            ) : (
              <>
                {tr('এটা নোটিশ', "This doesn't look")}
                <br />
                <span className="grad">{tr('মনে হচ্ছে না।', 'like a notice.')}</span>
              </>
            )}
          </h1>
        </div>

        <div className="split scan-split">
          <div className="col-a">
            <div className={`glass read-file${reading ? ' scanning' : ''}`}>
              {thumbs.length ? (
                <>
                  <img src={thumbs[0]} alt={tr('আপনার নোটিশ, প্রথম পাতা', 'Your notice, first page')} />
                  {thumbs.length > 1 && (
                    <div className="read-pages" aria-label={tr(`${bn(thumbs.length)} পাতা`, `${thumbs.length} pages`)}>
                      {thumbs.slice(1, 4).map((t, i) => (
                        <img key={t} src={t} alt="" style={{ zIndex: 3 - i }} />
                      ))}
                      <b>{tr(`${bn(thumbs.length)} পাতা`, `${thumbs.length} pages`)}</b>
                    </div>
                  )}
                </>
              ) : text ? (
                <div className="read-text">{text.slice(0, 600)}</div>
              ) : (
                <div className="read-pdf">
                  <Icon name="file" size={40} />
                  <b>{pdf ? 'PDF' : tr('প্রস্তুত করছি…', 'Preparing…')}</b>
                </div>
              )}
              {reading && <span className="read-beam" aria-hidden="true" />}
              <div className="read-cap">
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="t1 ell">{fileName}</span>
                  <span className="t2">
                    {text ? tr(`${bn(text.length)} অক্ষর`, `${text.length} characters`) : sizeText(totalSize)}
                    {notice?.is_notice ? ` · ${tr(`${bn(notice.pages)} পাতা`, `${notice.pages} ${notice.pages === 1 ? 'page' : 'pages'}`)}` : ''}
                  </span>
                </span>
                {!reading && status.kind !== 'waiting' && (
                  <button className="btn bg sm" onClick={() => onPick(false)}>
                    {tr('অন্য ফাইল', 'Another file')}
                  </button>
                )}
              </div>
            </div>
            <p className="sm mut read-privacy">
              <Icon name="lock" size={14} />{' '}
              {tr(
                'নোটিশ শুধু পড়ার জন্য AI-তে যায়, LifeOps কোনো সার্ভারে রাখে না। প্ল্যান আর নোটিশের কপি থাকে আপনার ফোনেই।',
                'The notice goes to the AI only to be read; LifeOps keeps it on no server. The plan and a copy of the notice stay on your phone.',
              )}
            </p>
          </div>

          <div className="col-b sticky">
            {(reading || usable) && (
              <div className="glass" style={{ padding: '16px 18px' }}>
                <ol className="phases" aria-label={tr('অগ্রগতি', 'Progress')}>
                  {PHASES.map((p, i) => {
                    const st = phase > i ? 'done' : phase === i ? 'active' : 'todo';
                    return (
                      <li key={p} className={st}>
                        {i > 0 && <span className="phase-line" aria-hidden="true" />}
                        <span className="phase-dot" aria-hidden="true">
                          {st === 'done' && <Icon name="check" size={16} stroke={3} />}
                        </span>
                        <span className="phase-label">{p}</span>
                      </li>
                    );
                  })}
                </ol>
                <div className="bar" style={{ marginTop: 14, height: 8 }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tr('নোটিশ পড়ার অগ্রগতি', 'Reading progress')}>
                  <i style={{ width: `${pct}%`, background: 'linear-gradient(90deg,#2EF2C0,#8B7BFF,#FF6FB5)', transition: 'width 600ms ease' }} />
                </div>
                <div className="row between sm" style={{ marginTop: 8 }}>
                  <span className="mut" aria-live="polite">
                    {reading ? line : tr('সব পড়া শেষ', 'All read')}
                  </span>
                  <span style={{ fontWeight: 700 }}>{bn(pct)}%</span>
                </div>
              </div>
            )}

            {status.kind === 'error' && (
              <ErrorCard
                code={status.code}
                message={status.message}
                onRetry={() => setAttempt((n) => n + 1)}
                onManual={() => openPlanMaker({ title: source.kind === 'pdf' ? source.file.name.replace(/\.[a-z0-9]+$/i, '') : '' })}
              />
            )}

            {status.kind === 'waiting' && (
              <div className="glass read-msg" role="status">
                <span className="sq si">
                  <Icon name="cloud" />
                </span>
                <div className="grow">
                  <div className="t1">{status.saved ? tr('নোটিশটা ফোনে রাখা হলো', 'Your notice is saved on this phone') : tr('এখন ইন্টারনেট নেই', 'There is no internet right now')}</div>
                  <div className="t2">
                    {status.saved
                      ? tr('নেট ফিরলে এখানেই নিজে থেকে পড়া শুরু হবে। চাইলে বন্ধ করে দিন, হোম পেজে মনে করিয়ে দেব।', "When the internet is back, reading starts here by itself. You can close this; Home will remind you.")
                      : tr('নেট চালু করে আবার চেষ্টা করুন।', 'Connect and try again.')}
                  </div>
                  <div className="row" style={{ gap: 8, marginTop: 12 }}>
                    <button className="btn bg sm" onClick={() => setAttempt((n) => n + 1)}>
                      <Icon name="refresh" size={18} /> {tr('এখনই চেষ্টা', 'Try now')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {status.kind === 'duplicate' && (
              <div className="glass read-msg">
                <span className="sq sj">
                  <Icon name="check" />
                </span>
                <div className="grow">
                  <div className="t1">{status.title}</div>
                  <div className="t2">{tr('এই নোটিশ আগেই পড়ে প্ল্যান বানানো হয়েছে। আবার পড়ালে আরেকটা প্ল্যান হবে।', 'This notice was already read into a plan. Reading it again makes a second plan.')}</div>
                  <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                    <button className="btn bp sm" onClick={() => navigate(`/plan/${status.planId}`, { replace: true })}>
                      {tr('প্ল্যান দেখুন', 'Open the plan')} <Icon name="arrow" size={18} />
                    </button>
                    <button
                      className="btn bg sm"
                      onClick={() => {
                        force.current = true;
                        setAttempt((n) => n + 1);
                      }}
                    >
                      {tr('তবুও আবার পড়ুন', 'Read it again anyway')}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {notice && !notice.is_notice && (
              <div className="glass read-msg">
                <span className="sq ss">
                  <Icon name="info" />
                </span>
                <div className="grow">
                  <div className="t1">{tr('এখানে কোনো নোটিশ পাওয়া যায়নি', 'No notice found in this file')}</div>
                  <div className="t2">{notice.not_notice_reason ?? tr('ভর্তি, পাসপোর্ট বা চাকরির নোটিশের ছবি বা PDF দিন।', 'Use a photo or PDF of an admission, passport or job notice.')}</div>
                  <div className="row" style={{ gap: 8, marginTop: 12 }}>
                    <button className="btn bp sm" onClick={() => onPick(false)}>
                      <Icon name="upload" size={18} /> {tr('অন্য ফাইল দিন', 'Choose another file')}
                    </button>
                    <button className="btn bg sm" onClick={() => onPick(true)}>
                      <Icon name="camera" size={18} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {reading && <ReadingSkeleton />}
            {draft && notice && <Findings notice={notice} draft={draft} now={now} />}

            {draft && (
              <button className="btn bp d-only" disabled={saving} onClick={(e) => void create(e.currentTarget)}>
                <Icon name="check" size={20} stroke={2.5} /> {tr('প্ল্যান তৈরি করুন', 'Create my plan')}
              </button>
            )}
          </div>
        </div>
      </div>

      {draft && (
        <div className="foot m-only">
          <button className="btn bp" disabled={saving} onClick={(e) => void create(e.currentTarget)} data-autofocus>
            <Icon name="check" size={20} stroke={2.5} /> {tr('প্ল্যান তৈরি করুন', 'Create my plan')}
          </button>
        </div>
      )}
    </div>
  );
}

function ReadingSkeleton() {
  return (
    <>
      <SectionHead title={tr('যা পাচ্ছি', 'What we are finding')} />
      <div className="glass" style={{ padding: '3px 0' }} aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div key={i}>
            {i > 0 && <div className="dv" />}
            <div className="li">
              <span className="sq si">
                <span className="spinner" />
              </span>
              <div className="grow">
                <div className="near-skel line" />
                <div className="near-skel line short" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function ErrorCard({ code, message, onRetry, onManual }: { code: string; message: string; onRetry: () => void; onManual: () => void }) {
  const setup = code === 'not_configured';
  return (
    <div className="glass read-msg">
      <span className={`sq ${setup ? 'si' : 'ss'}`}>
        <Icon name={setup ? 'sparkle' : 'info'} />
      </span>
      <div className="grow">
        <div className="t1">{setup ? tr('AI নোটিশ রিডার চালু নেই', 'The AI reader is not switched on') : tr('নোটিশটা পড়া গেল না', "We couldn't read the notice")}</div>
        <div className="t2">{message}</div>
        {setup && (
          <div className="t2" style={{ marginTop: 6 }}>
            {tr('ততক্ষণ নিজেই প্ল্যান বানাতে পারেন, এক মিনিট লাগবে।', 'Meanwhile you can make the plan yourself in a minute.')}
          </div>
        )}
        <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {!setup && (
            <button className="btn bp sm" onClick={onRetry}>
              <Icon name="refresh" size={18} /> {tr('আবার চেষ্টা', 'Try again')}
            </button>
          )}
          <button className={`btn ${setup ? 'bp' : 'bg'} sm`} onClick={onManual}>
            <Icon name="edit" size={18} /> {tr('নিজে প্ল্যান বানাই', 'Make the plan myself')}
          </button>
        </div>
      </div>
    </div>
  );
}

function Findings({ notice, draft, now }: { notice: NoticeRead; draft: ReturnType<typeof toPlan>; now: number }) {
  const { state } = useStore();
  const { plan } = draft;
  const items: { icon: IconName; tone: string; title: string; sub: string }[] = [];

  if (notice.deadline) {
    const left = dayDiff(plan.deadline, now);
    items.push({
      icon: 'calendar',
      tone: left <= 3 ? 'se' : 'sj',
      title: tr(`শেষ তারিখ: ${dayMonth(plan.deadline)}`, `Last date: ${dayMonth(plan.deadline)}`),
      sub:
        plan.deadline < now
          ? tr('সময় শেষ হয়ে গেছে', 'This has closed')
          : left <= 0
            ? tr('আজই শেষ দিন', 'Last day is today')
            : tr(`আর ${bn(left)} দিন বাকি`, `${left} ${left === 1 ? 'day' : 'days'} left`),
    });
  }
  if (notice.fee) {
    items.push({
      icon: 'taka',
      tone: 'sj',
      title: tr(`ফি: ${bnNum(notice.fee.amount)} টাকা`, `Fee: Tk ${bnNum(notice.fee.amount)}`),
      sub: notice.fee.note ?? tr('নোটিশে যেভাবে বলা আছে সেভাবে দিন', 'Pay as the notice says'),
    });
  }
  if (notice.documents.length) {
    const slots = new Set(plan.steps.flatMap((s) => s.docs ?? []));
    const have = [...slots].filter((id) => state.docs.find((d) => d.id === id)?.addedAt).length;
    const extra = new Set(plan.steps.flatMap((s) => s.bring ?? [])).size;
    items.push({
      icon: 'file',
      tone: have === slots.size && !extra ? 'sj' : 'ss',
      title: tr(`${bn(notice.documents.length)}টা কাগজ লাগবে`, `${notice.documents.length} ${notice.documents.length === 1 ? 'paper' : 'papers'} needed`),
      sub: slots.size
        ? tr(
            `ভল্টে আছে ${bn(have)}/${bn(slots.size)}${extra ? ` · আরও ${bn(extra)}টা জোগাড় করতে হবে` : ''}`,
            `${have} of ${slots.size} in your vault${extra ? ` · ${extra} more to get` : ''}`,
          )
        : notice.documents.map((d) => d.title).join(', '),
    });
  }
  for (const d of notice.dates.slice(0, 3)) {
    const at = noticeTime(d.date, d.time, false);
    if (at) items.push({ icon: 'clock', tone: 'si', title: d.label, sub: dayMonth(at) });
  }

  return (
    <>
      <SectionHead title={tr('যা পেলাম', 'What we found')} aside={kindLabel(notice.kind)} />
      <div className="glass read-head">
        <div className="t1">{plan.title}</div>
        <div className="t2">{[notice.authority, plan.source?.site].filter(Boolean).join(' · ') || tr('নোটিশ থেকে', 'From the notice')}</div>
      </div>
      <div className="glass" style={{ padding: '3px 0' }}>
        {items.map((f, i) => (
          <div key={f.title + i} className="finding">
            {i > 0 && <div className="dv" />}
            <div className="li">
              <span className={`sq ${f.tone}`}>
                <Icon name={f.icon} />
              </span>
              <div className="grow">
                <div className="t1">{f.title}</div>
                <div className="t2">{f.sub}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <SectionHead title={tr(`${bn(plan.steps.length)}টা ধাপ`, `${plan.steps.length} steps`)} />
      <ol className="glass read-steps">
        {plan.steps.map((s, i) => (
          <li key={s.id}>
            <span className="read-no">{bn(i + 1)}</span>
            <span className="grow">
              <span className="t1">{s.title}</span>
              {s.detail && <span className="t2">{s.detail}</span>}
              {s.availableFrom && <span className="t2">{tr(`${dayMonth(s.availableFrom)} থেকে`, `Opens ${dayMonth(s.availableFrom)}`)}</span>}
            </span>
          </li>
        ))}
      </ol>

      {plan.read && plan.read.warnings.length > 0 && (
        <div className="glass read-warn">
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
      <p className="sm mut" style={{ lineHeight: 1.5 }}>
        {tr('AI ভুল করতে পারে। জমা দেওয়ার আগে তারিখ আর ফি নোটিশের সাথে মিলিয়ে নিন।', 'AI can make mistakes. Check dates and fees against the notice before you submit.')}
      </p>
    </>
  );
}
