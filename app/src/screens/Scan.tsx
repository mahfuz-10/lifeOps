import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { NoticePaper } from '../components/Notice';
import { SectionHead, TopBar, useBack } from '../components/bits';
import { bn, bnNum, dayDiff, dayMonth } from '../lib/bn';
import { tr } from '../lib/i18n';
import { openPlanMaker } from '../components/PlanMaker';
import { samplePlan } from '../state/seed';
import { prefersReducedMotion } from '../lib/device';
import { useNow, useStore } from '../state/store';
import { MAX_PAGES, isPdf, loadQueued, newPage, peekPendingNotice, setPendingNotice, toSource, type Source } from '../lib/notice';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import PageReview from './PageReview';
import { pickNotice } from '../lib/device';
import ReadScan from './ReadScan';

/* The read → understand → verify sequence, as milestones in ms. */
const MILESTONES = [500, 1100, 1700, 2300, 2900, 3800, 4300, 6200];
const PCT = [6, 18, 30, 42, 52, 60, 68, 84, 100];

export default function Scan() {
  const location = useLocation();
  const toast = useToast();
  const nav = (location.state ?? {}) as { paste?: boolean; queued?: string };
  const [source, setSource] = useState<Source | null>(() => {
    const files = peekPendingNotice();
    return files ? toSource(files) : null;
  });
  // photos are checked first (add pages, turn, crop); a PDF, text or saved notice is read at once
  const [reviewing, setReviewing] = useState(() => source?.kind === 'pages');
  const [pasteOpen, setPasteOpen] = useState(!!nav.paste);
  useEffect(() => () => setPendingNotice(null), []);
  useEffect(() => {
    if (!nav.queued) return;
    void loadQueued(nav.queued).then((s) => {
      if (s) {
        setSource(s);
        setReviewing(false);
      } else toast(tr('সেভ করা নোটিশটা পাওয়া গেল না', 'The saved notice was not found'), 'warn');
    });
  }, [nav.queued, toast]);

  const pick = async (camera: boolean) => {
    const files = await pickNotice(camera);
    const next = files.length ? toSource(files) : null;
    if (!next) return;
    setSource(next);
    setReviewing(next.kind === 'pages');
  };
  /** more pages for the photos being reviewed */
  const add = async (camera: boolean) => {
    if (source?.kind !== 'pages') return;
    const files = (await pickNotice(camera)).filter((f) => !isPdf(f));
    if (!files.length) return;
    setSource({ ...source, pages: [...source.pages, ...files.map(newPage)].slice(0, MAX_PAGES) });
  };
  const readText = (text: string) => {
    setPasteOpen(false);
    setSource({ kind: 'text', text });
    setReviewing(false);
  };

  const paste = <PasteSheet open={pasteOpen} onClose={() => setPasteOpen(false)} onRead={readText} />;
  if (source && reviewing && source.kind === 'pages')
    return <PageReview source={source} onChange={(s) => (s.pages.length ? setSource(s) : (setSource(null), setReviewing(false)))} onAdd={add} onRead={() => setReviewing(false)} />;
  if (source) return <ReadScan key={JSON.stringify(sourceKey(source))} source={source} onPick={pick} />;
  return (
    <>
      <SampleScan onPick={pick} onPaste={() => setPasteOpen(true)} />
      {paste}
    </>
  );
}

const sourceKey = (s: Source) =>
  s.kind === 'pages' ? s.pages.map((p) => [p.id, p.rotate, p.crop, s.clearer]) : s.kind === 'pdf' ? [s.file.name, s.file.size, s.file.lastModified] : s.kind === 'text' ? s.text.length + s.text.slice(0, 40) : s.queueId;

/** Notices on Facebook or websites are often text: paste it instead of a photo. */
function PasteSheet({ open, onClose, onRead }: { open: boolean; onClose: () => void; onRead: (text: string) => void }) {
  const [text, setText] = useState('');
  const ok = text.trim().length >= 40;
  const fromClipboard = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) setText(t);
    } catch {
      /* permission refused: the user pastes by hand */
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={tr('নোটিশের লেখা দিন', 'Paste the notice text')}>
      <p className="t2" style={{ marginTop: -4, marginBottom: 10, lineHeight: 1.5 }}>
        {tr('ওয়েবসাইট বা Facebook পোস্ট থেকে পুরো নোটিশটা কপি করে এখানে দিন।', 'Copy the whole notice from a website or Facebook post and paste it here.')}
      </p>
      <textarea
        className="paste-box"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={tr('এখানে পেস্ট করুন…', 'Paste here…')}
        aria-label={tr('নোটিশের লেখা', 'Notice text')}
        maxLength={60000}
        rows={8}
        data-autofocus
      />
      <div className="row paste-actions" style={{ gap: 8, marginTop: 12 }}>
        {'clipboard' in navigator && 'readText' in navigator.clipboard && (
          <button className="btn bg" onClick={() => void fromClipboard()}>
            {tr('কপি করা লেখা আনুন', 'Paste copied text')}
          </button>
        )}
        <button className="btn bp" disabled={!ok} onClick={() => onRead(text.trim())}>
          <Icon name="sparkle" size={18} /> {tr('পড়ুন', 'Read it')}
        </button>
      </div>
      {!ok && text.trim().length > 0 && <p className="sm mut" style={{ marginTop: 8 }}>{tr('আরেকটু বেশি লেখা দিন।', 'Paste a bit more of the notice.')}</p>}
    </Sheet>
  );
}

/** No file: the sample notice shows how reading works. */
function SampleScan({ onPick, onPaste }: { onPick: (camera: boolean) => void; onPaste: () => void }) {
  const { state } = useStore();
  const now = useNow();
  const navigate = useNavigate();
  const close = useBack('/');
  // demo: the sample plan in the store · own data: a preview with the sample notice
  const inStore = state.plans.find((p) => p.notice);
  const [preview] = useState(() => samplePlan());
  const plan = inStore ?? preview;

  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setStage(MILESTONES.length);
      return;
    }
    const timers = MILESTONES.map((ms, i) => setTimeout(() => setStage(i + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, []);

  const phase = stage >= 8 ? 3 : stage >= 6 ? 2 : stage >= 3 ? 1 : 0;
  const done = phase === 3;
  const shown = [stage >= 1 && 'date', stage >= 2 && 'fee', stage >= 4 && 'docs'].filter(Boolean) as string[];

  const docsNeeded = ['ssc', 'hsc', 'photo'].map((id) => state.docs.find((d) => d.id === id));
  const have = docsNeeded.filter((d) => d?.addedAt).length;
  const left = dayDiff(plan.deadline, now);
  const leftText =
    plan.deadline < now
      ? tr('সময় শেষ হয়ে গেছে', 'Closed')
      : left <= 0
        ? tr('আজই শেষ দিন', 'Last day is today')
        : left === 1
          ? tr('কালই শেষ দিন', 'Last day is tomorrow')
          : tr(`আর ${bn(left)} দিন বাকি`, `${left} days left`);
  const site = plan.source?.site ?? '';
  const findings: { icon: IconName; tone: string; title: string; sub: string; at: number; busy?: boolean }[] = [
    { icon: 'calendar', tone: 'sj', title: tr(`শেষ তারিখ: ${dayMonth(plan.deadline)}`, `Last date: ${dayMonth(plan.deadline)}`), sub: leftText, at: 1 },
    {
      icon: 'taka',
      tone: 'sj',
      title: tr(`আবেদন ফি: ${bnNum(plan.fee)} টাকা`, `Application fee: Tk ${bnNum(plan.fee)}`),
      sub: tr('বিকাশ, রকেট বা নগদে দেওয়া যাবে', 'Payable by bKash, Rocket or Nagad'),
      at: 2,
    },
    {
      icon: 'file',
      tone: have === 3 ? 'sj' : 'ss',
      title: tr('৩টা কাগজ লাগবে', '3 papers needed'),
      sub:
        have === 3
          ? tr('তিনটাই আপনার ভল্টে আছে', 'All three are in your vault')
          : tr(`${bn(have)}টা আপনার ভল্টে আছে, ${bn(3 - have)}টা নেই`, `${have} in your vault, ${3 - have} missing`),
      at: 5,
    },
    done
      ? { icon: 'check', tone: 'sj', title: tr('অফিসিয়াল সাইটে মিলেছে', 'Matches the official site'), sub: `${site} · ${tr('এইমাত্র', 'just now')}`, at: 7 }
      : { icon: 'sparkle', tone: 'si', title: tr('অফিসিয়াল সাইটে মিলিয়ে দেখছি…', 'Checking the official site…'), sub: site, at: 7, busy: true },
  ];
  const visible = findings.filter((f) => stage >= f.at);

  const PHASES = [tr('পড়া', 'Read'), tr('বোঝা', 'Understand'), tr('যাচাই', 'Verify')];
  const goPlan = () => {
    if (inStore) navigate(`/plan/${inStore.id}`, { replace: true });
    else openPlanMaker({ template: 'admission' });
  };
  const goLabel = inStore ? tr('প্ল্যান দেখুন', 'View plan') : tr('নিজের প্ল্যান বানান', 'Make my plan');

  return (
    <div className="screen" data-screen="scan">
      <div className="wrap">
        <TopBar
          left={
            <button className="ib" aria-label={tr('বন্ধ করুন', 'Close')} onClick={close}>
              <Icon name="close" />
            </button>
          }
          title={done ? tr('নোটিশ পড়া শেষ', 'Notice read') : tr('নোটিশ পড়া হচ্ছে', 'Reading notice')}
        />
        <div>
          <h1 className="h1" aria-live="polite">
            {done ? (
              <>
                {inStore ? tr('পড়া শেষ,', 'Done reading,') : tr('এভাবেই নোটিশ', 'This is how a notice')}
                <br />
                <span className="grad">{inStore ? tr('প্ল্যান তৈরি।', 'plan ready.') : tr('প্ল্যান হয়ে যাবে।', 'becomes a plan.')}</span>
              </>
            ) : (
              <>
                {tr('পড়ছি, বুঝছি,', 'Reading, understanding,')}
                <br />
                <span className="grad">{tr('মিলিয়ে দেখছি…', 'checking…')}</span>
              </>
            )}
          </h1>
          <div className="mut" style={{ fontSize: 14.5, marginTop: 6, overflowWrap: 'anywhere' }}>
            Admission_Notice.pdf · {tr('৪ পাতা · বাংলা', '4 pages · Bangla')}
          </div>
          {!inStore && (
            <div className="row sm demo-flag">
              <Icon name="info" size={15} />{' '}
              {tr('এটা একটা নমুনা নোটিশ। নিজের নোটিশের ছবি বা PDF দিলে AI পড়ে প্ল্যান বানিয়ে দেবে।', 'This is a sample notice. Add a photo or PDF of your own notice and AI will read it into a plan.')}
            </div>
          )}
          <div className="row scan-own" style={{ gap: 8, marginTop: 12 }}>
            <button className="btn bg sm" onClick={() => onPick(false)}>
              <Icon name="upload" size={18} /> {tr('নিজের নোটিশ দিন', 'Read my notice')}
            </button>
            <button className="btn bg sm" onClick={() => onPick(true)}>
              <Icon name="camera" size={18} /> {tr('ছবি তুলুন', 'Take a photo')}
            </button>
            <button className="btn bg sm" onClick={onPaste}>
              <Icon name="file" size={18} /> {tr('লেখা পেস্ট করুন', 'Paste text')}
            </button>
          </div>
          <p className="row sm mut" style={{ margin: '10px 0 0', lineHeight: 1.5, gap: 8, alignItems: 'flex-start' }}>
            <span aria-hidden="true" style={{ flex: 'none', marginTop: 2 }}>
              <Icon name="lock" size={14} />
            </span>
            <span>
            {tr(
              'শুধু সবার জন্য প্রকাশিত নোটিশ দিন। NID নম্বর, মার্কশিট বা ফোন নম্বর আছে এমন কাগজ পাঠাবেন না।',
              'Send only public notices. Do not send papers that show your NID number, marks or phone number.',
            )}
            </span>
          </p>
        </div>

        <div className="split scan-split">
        <div className="col-a">
          <NoticePaper plan={plan} page={1} shown={shown} scanning={!done} />
        </div>
        <div className="col-b sticky">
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
                  <span className="phase-label">
                    {p}
                    <span className="sr-only">{st === 'done' ? tr(' — শেষ', ' — done') : st === 'active' ? tr(' — চলছে', ' — in progress') : ''}</span>
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="bar" style={{ marginTop: 14, height: 8 }} role="progressbar" aria-valuenow={PCT[stage]} aria-valuemin={0} aria-valuemax={100} aria-label={tr('নোটিশ পড়ার অগ্রগতি', 'Reading progress')}>
            <i style={{ width: `${PCT[stage]}%`, background: 'linear-gradient(90deg,#2EF2C0,#8B7BFF,#FF6FB5)' }} />
          </div>
          <div className="row between sm" style={{ marginTop: 8 }}>
            <span className="mut">{done ? tr('সব মিলিয়ে দেখা শেষ', 'All checked') : tr('আর কয়েক সেকেন্ড', 'A few more seconds')}</span>
            <span style={{ fontWeight: 700 }}>{bn(PCT[stage])}%</span>
          </div>
        </div>

        <SectionHead
              title={tr('যা পেলাম', 'What we found')}
              aside={done ? tr(`মোট ${bn(visible.length)}টা`, `${visible.length} in total`) : tr(`এখন পর্যন্ত ${bn(visible.length)}টা`, `${visible.length} so far`)}
            />
        <div className="glass" style={{ padding: '3px 0', minHeight: 72 }} aria-live="polite">
          {visible.length === 0 && (
            <div className="li">
              <span className="spinner" style={{ color: 'var(--iris-ink)' }} />
              <span className="t2">{tr('প্রথম পাতা পড়ছি…', 'Reading page 1…')}</span>
            </div>
          )}
          {visible.map((f, i) => (
            <div key={f.title} className="finding">
              {i > 0 && <div className="dv" />}
              <div className="li">
                <span className={`sq ${f.tone}`}>{f.busy ? <span className="spinner" /> : <Icon name={f.icon} />}</span>
                <div className="grow">
                  <div className="t1">{f.title}</div>
                  <div className="t2">{f.sub}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
        {done && (
          <button className="btn bp d-only" onClick={goPlan}>
            {goLabel} <Icon name="arrow" size={18} />
          </button>
        )}
        </div>
        </div>
      </div>

      {done && (
        <div className="foot m-only">
          <button className="btn bp" onClick={goPlan} data-autofocus>
            {goLabel} <Icon name="arrow" size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
