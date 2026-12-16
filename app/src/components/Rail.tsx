import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { bn, clock, dayMonthShort, dayShort, daysAhead, plural } from '../lib/bn';
import { tr } from '../lib/i18n';
import type { Plan } from '../state/types';
import { EVENT_COLOR, doneLabel, eventNote, planView, upcoming } from '../state/derive';
import { useNow, useStore } from '../state/store';
import { Icon } from './Icon';
import { MedicalIdSheet } from './MedicalId';

/** Seconds-precise clock, only for the countdown. */
function useTick(ms = 1000) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

const pad = (n: number) => bn(String(n).padStart(2, '0'));

function Countdown({ to }: { to: number }) {
  const t = useTick();
  const left = Math.max(0, to - t);
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor(left / 3_600_000) % 24;
  const m = Math.floor(left / 60_000) % 60;
  const s = Math.floor(left / 1000) % 60;
  const cells: [string, string][] = [
    [bn(d), tr('দিন', 'days')],
    [pad(h), tr('ঘণ্টা', 'hrs')],
    [pad(m), tr('মিনিট', 'min')],
    [pad(s), tr('সেকেন্ড', 'sec')],
  ];
  return (
    <div className="cd" role="timer" aria-label={tr(`${bn(d)} দিন ${bn(h)} ঘণ্টা ${bn(m)} মিনিট বাকি`, `${d} days ${h} hours ${m} minutes left`)}>
      {cells.map(([v, l], i) => (
        <div key={l} className={`cd-cell${i === 3 ? ' sec' : ''}`}>
          <b key={i === 3 ? v : undefined}>{v}</b>
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="rail-ring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2EF2C0" />
          <stop offset="1" stopColor="#8B7BFF" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--track)" strokeWidth="6" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="url(#rail-ring)"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - done / Math.max(1, total))}
        transform="rotate(-90 32 32)"
        style={{ transition: 'stroke-dashoffset 900ms var(--ease)' }}
      />
      <text x="32" y="37" textAnchor="middle" fill="var(--ink)" fontSize="15" fontWeight="800">
        {bn(done)}/{bn(total)}
      </text>
    </svg>
  );
}

/** Live countdown to the plan deadline, with progress ring and the one next action. */
export function DueCard({ plan }: { plan: Plan }) {
  const { state } = useStore();
  const now = useNow();
  const v = planView(plan, state.docs, now);
  return (
    <section className={`holo${v.urgent ? ' warm' : ''}`} aria-labelledby="due-h">
      <div className="in rail-due">
        <div className="row between" style={{ gap: 8 }}>
          <span className={`tag ${v.urgent ? 'ts' : 'tj'}`}>
            <Icon name="clock" size={14} /> {v.applied ? doneLabel(plan) : tr('শেষ তারিখ পর্যন্ত', 'Time to deadline')}
          </span>
          <span className="sm mut">{dayMonthShort(plan.deadline)}</span>
        </div>
        <div id="due-h" className="t1" style={{ fontSize: 17, marginTop: 12 }}>
          {plan.short}
        </div>
        {v.applied ? (
          <p className="t2" style={{ marginTop: 6 }}>
            {tr('আপনার দিক থেকে যা করার ছিল সব শেষ। পরের খবর এলে জানাব।', "You've done everything on your side. We'll let you know what comes next.")}
          </p>
        ) : (
          <Countdown to={plan.deadline} />
        )}
        <div className="rail-step">
          <Ring done={v.done} total={v.total} />
          <div className="grow">
            <div className="sm mut">{tr('ধাপ শেষ', 'Steps done')}</div>
            <div className="t1" style={{ fontSize: 15 }}>
              {tr(`${bn(v.total)}টার মধ্যে ${bn(v.done)}টা`, `${v.done} of ${v.total}`)}
            </div>
            <div className="t2">
              {v.applied && v.done < v.total
                ? tr('বাকিগুলো পরে খুলবে', 'The rest open later')
                : tr(`${bn(v.total - v.done)}টা ধাপ বাকি`, `${plural(v.total - v.done, 'step')} left`)}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** What is next on the calendar (compact). */
export function SoonCard({ limit = 4 }: { limit?: number }) {
  const { state } = useStore();
  const now = useNow();
  const soon = upcoming(state.events, now)
    .filter((e) => !e.deadlineOf)
    .slice(0, limit);
  return (
    <section className="glass rail-soon" aria-labelledby="soon-h">
      <div className="row between">
        <h2 id="soon-h" className="t1">
          {tr('সামনে যা আছে', 'Coming up')}
        </h2>
        <Link to="/timeline" className="sm" style={{ color: 'var(--jade-ink)', fontWeight: 600 }}>
          {tr('টাইমলাইন', 'Timeline')}
        </Link>
      </div>
      {soon.length === 0 && <p className="t2">{tr('সামনে কিছু নেই।', 'Nothing coming up.')}</p>}
      <ol className="soon-list">
        {soon.map((e) => (
          <li key={e.id}>
            <Link to={e.link ?? (e.planId ? `/plan/${e.planId}` : '/timeline')} className="soon-item">
              <span className="soon-date" style={{ color: EVENT_COLOR[e.type] }}>
                <b>{bn(new Date(e.at).getDate())}</b>
                <span>{dayShort(e.at)}</span>
              </span>
              <span className="grow">
                <span className="t1" style={{ display: 'block', fontSize: 15 }}>
                  {e.homeTitle ?? e.title}
                </span>
                <span className="t2" style={{ display: 'block' }}>
                  {[daysAhead(e.at, now), e.allDay ? '' : clock(e.at), eventNote(e, state, now, 'home')].filter(Boolean).join(' · ')}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Papers at a glance: how many are ready, which one is missing. */
export function DocsCard() {
  const { state } = useStore();
  const ready = state.docs.filter((d) => d.addedAt).length;
  return (
    <Link
      to="/vault"
      className="glass rail-docs press"
      aria-label={tr(`কাগজপত্র: ${bn(state.docs.length)}টার মধ্যে ${bn(ready)}টা ভল্টে আছে`, `Documents: ${ready} of ${state.docs.length} in your vault`)}
    >
      <div className="row between">
        <span className="t1">{tr('কাগজপত্র', 'Documents')}</span>
        <span className="sm mut">{tr(`${bn(ready)}/${bn(state.docs.length)} তৈরি`, `${ready}/${state.docs.length} ready`)}</span>
      </div>
      <div className="bar" style={{ height: 6 }}>
        <i style={{ width: `${(ready / Math.max(1, state.docs.length)) * 100}%`, background: 'linear-gradient(90deg,#2EF2C0,#8B7BFF)' }} />
      </div>
      <div className="doc-chips">
        {state.docs.map((d) => (
          <span key={d.id} className={`doc-chip${d.addedAt ? '' : ' miss'}`}>
            <Icon name={d.addedAt ? 'check' : 'plus'} size={13} stroke={2.6} /> {d.title}
          </span>
        ))}
      </div>
    </Link>
  );
}

/** One click to the Medical ID. */
export function MedCard() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const fam = state.contacts.filter((c) => !c.fixed);
  return (
    <>
      <button className="glass rail-med" onClick={() => setOpen(true)} aria-label={tr('Medical ID দেখুন', 'View Medical ID')}>
        <span className="rail-blood">{state.profile.blood || '?'}</span>
        <span className="grow">
          <span className="t1" style={{ display: 'block' }}>
            Medical ID
          </span>
          <span className="t2" style={{ display: 'block' }}>
            {[...state.profile.allergies.map((a) => tr(`${a}-এ অ্যালার্জি`, `Allergic to ${a}`)), ...state.profile.conditions].join(' · ') ||
              tr('কোনো অ্যালার্জি নেই', 'No allergies recorded')}
          </span>
          {fam.length > 0 && (
            <span className="t2" style={{ display: 'block' }}>
              {tr('জরুরি', 'Emergency')}: {fam.map((c) => c.name).join(', ')}
            </span>
          )}
        </span>
        <span className="sq md si">
          <Icon name="qr" size={19} />
        </span>
      </button>
      <MedicalIdSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}
