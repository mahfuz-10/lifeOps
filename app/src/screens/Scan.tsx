import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { NoticePaper } from '../components/Notice';
import { SectionHead, TopBar, useBack } from '../components/bits';
import { bn, bnNum, dayDiff, dayMonth } from '../lib/bn';
import { tr } from '../lib/i18n';
import { openPlanMaker } from '../components/PlanMaker';
import { samplePlan } from '../state/seed';
import { prefersReducedMotion } from '../lib/device';
import { useNow, useStore } from '../state/store';
import { peekPendingNotice, setPendingNotice } from '../lib/notice';
import { pickFile } from '../lib/device';
import ReadScan from './ReadScan';

/* The read → understand → verify sequence, as milestones in ms. */
const MILESTONES = [500, 1100, 1700, 2300, 2900, 3800, 4300, 6200];
const PCT = [6, 18, 30, 42, 52, 60, 68, 84, 100];

export default function Scan() {
  const [file, setFile] = useState(() => peekPendingNotice());
  useEffect(() => () => setPendingNotice(null), []);
  const pick = async (camera: boolean) => {
    const f = await pickFile(camera ? { accept: 'image/*', capture: 'environment' } : { accept: 'application/pdf,image/*' });
    if (f) setFile(f.file);
  };
  return file ? <ReadScan key={file.name + file.size + file.lastModified} file={file} onPick={pick} /> : <SampleScan onPick={pick} />;
}

/** No file: the sample notice shows how reading works. */
function SampleScan({ onPick }: { onPick: (camera: boolean) => void }) {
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
          </div>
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
