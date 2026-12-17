import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { PageTip } from '../components/Guide';
import { useToast } from '../components/Toast';
import { TopBar } from '../components/bits';
import { addDays, bn, clock, day2, dayDiff, dayShort, daysAhead, daysShortList, fullDate, monthName, startOfDay, weekStart } from '../lib/bn';
import { tr } from '../lib/i18n';
import { addToCalendar, closedHint } from '../lib/remind';
import { EVENT_COLOR, EVENT_INK, doneLabel, eventLabel, eventNote, eventSettled, upcoming } from '../state/derive';
import { uid, useNow, useStore } from '../state/store';
import type { EventType, LifeEvent } from '../state/types';

const PRIORITY: EventType[] = ['deadline', 'reminder', 'appointment', 'good'];

function groupLabel(t: number, now: number): string {
  const diff = dayDiff(t, weekStart(now));
  if (diff < 7) return tr('এই সপ্তাহ', 'This week');
  if (diff < 14) return tr('পরের সপ্তাহ', 'Next week');
  const d = new Date(t);
  const n = new Date(now);
  if (d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear()) return tr('এই মাসে', 'Later this month');
  return monthName(t);
}

const isoDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Timeline() {
  const { state, dispatch } = useStore();
  const now = useNow();
  const toast = useToast();
  const [sel, setSel] = useState<number | null>(null);
  const [detail, setDetail] = useState<LifeEvent | null>(null);
  const [adding, setAdding] = useState(false);
  // ?add=1 (from the search palette) opens the add form, even when already on this screen
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    if (params.get('add') !== '1') return;
    setAdding(true);
    setParams({}, { replace: true });
  }, [params, setParams]);

  const today = startOfDay(now).getTime();
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart(now), i).getTime());

  const pool = sel !== null ? [...state.events].sort((a, b) => a.at - b.at).filter((e) => dayDiff(e.at, sel) === 0) : upcoming(state.events, now);
  const groups: { label: string; items: LifeEvent[] }[] = [];
  for (const e of pool) {
    const label = sel !== null ? fullDate(sel) : groupLabel(e.at, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(e);
    else groups.push({ label, items: [e] });
  }

  const dotFor = (day: number) => {
    const types = state.events.filter((e) => dayDiff(e.at, day) === 0).map((e) => e.type);
    return PRIORITY.find((p) => types.includes(p));
  };

  return (
    <div className="screen has-nav" data-screen="timeline">
      <div className="wrap">
        <TopBar
          left={<div style={{ fontSize: 16, fontWeight: 600 }}>{tr('টাইমলাইন', 'Timeline')}</div>}
          right={
            <button className="ib add" aria-label={tr('নতুন যোগ করুন', 'Add new')} onClick={() => setAdding(true)}>
              <Icon name="plus" stroke={2.5} />
            </button>
          }
        />
        <h1 className="h1">
          {tr('সামনে ', "What's ")}
          <span className="grad">{tr('কী কী আছে', 'coming up')}</span>
        </h1>

        <PageTip
          id="timeline"
          icon="calendar"
          tone="sb"
          title={tr('টাইমলাইন: সব তারিখ এক জায়গায়', 'Timeline: every date in one place')}
          points={[
            { icon: 'clock', text: tr('লাল = শেষ তারিখ · বেগুনি = রিমাইন্ডার · নীল = appointment', 'Red = deadline · purple = reminder · blue = appointment') },
            { icon: 'calendar', text: tr('কোনো দিনে চাপলে শুধু সেই দিনের কাজ', 'Tap a day to see only that day') },
            { icon: 'plus', text: tr('উপরের + দিয়ে নিজের তারিখ যোগ করুন', 'Use + at the top to add your own dates') },
          ]}
        >
          {tr('কোন কাজ কবে, এক নজরে। কোনো কাজে চাপলে বিস্তারিত দেখাবে।', 'What is due when, at a glance. Tap any item for details.')}
        </PageTip>
        <div className="split rev tl-split">
        <div className="col-b sticky">
        <MonthCal now={now} sel={sel} events={state.events} onPick={setSel} />
        <div className="glass week m-only" role="group" aria-label={tr('এই সপ্তাহের দিন', 'Days this week')}>
          {week.map((d) => {
            const isToday = d === today;
            const dot = dotFor(d);
            const picked = sel === d;
            return (
              <button
                key={d}
                className={`day${isToday ? ' today' : ''}${picked ? ' picked' : ''}`}
                aria-pressed={picked}
                aria-label={`${dayShort(d)} ${bn(new Date(d).getDate())}${isToday ? tr(' আজ', ' Today') : ''}, ${fullDate(d)}${dot ? `, ${eventLabel(dot)}` : ''}`}
                onClick={() => setSel(picked ? null : d)}
              >
                <span className="dname">{dayShort(d)}</span>{' '}
                <span className="dnum">{bn(new Date(d).getDate())}</span>
                {isToday ? <span className="dtoday">{' '}{tr('আজ', 'Today')}</span> : <span className="ddot" style={dot ? { background: EVENT_COLOR[dot], boxShadow: `0 0 8px ${EVENT_COLOR[dot]}` } : undefined} />}
              </button>
            );
          })}
        </div>
        <div className="row legend">
          {(['deadline', 'reminder', 'appointment'] as EventType[]).map((t) => (
            <span key={t} className="row mut" style={{ gap: 6 }}>
              <span className="ldot" style={{ background: EVENT_COLOR[t] }} />
              {eventLabel(t)}
            </span>
          ))}
        </div>

        </div>
        <div className="col-a">
        {sel !== null && (
          <div className="row between" style={{ marginTop: -4 }}>
            <span className="sm mut">{tr(`শুধু ${fullDate(sel)} দেখাচ্ছি`, `Showing ${fullDate(sel)} only`)}</span>
            <button className="link sm" style={{ color: 'var(--jade-ink)', fontWeight: 600 }} onClick={() => setSel(null)}>
              {tr('সব দেখুন', 'Show all')}
            </button>
          </div>
        )}

        {groups.length === 0 && (
          <div className="glass empty">
            <span className="sq sj">
              <Icon name="calendar" />
            </span>
            <div>
              <div className="t1">{sel !== null ? tr('এই দিনে কিছু নেই', 'Nothing on this day') : tr('সামনে কিছু নেই', 'Nothing coming up')}</div>
              <div className="t2">{tr('উপরের + বোতাম দিয়ে নতুন কিছু যোগ করুন', 'Use the + button to add something')}</div>
            </div>
          </div>
        )}

        {groups.map((g) => (
          <section key={g.label} className="col" style={{ gap: 12 }} aria-label={g.label}>
            <h2 className="eyebrow" style={{ margin: '4px 0 -2px' }}>
              {g.label}
            </h2>
            {g.items.map((e) => {
              const settled = eventSettled(e, state, now);
              const urgent = e.type === 'deadline' && !settled && e.at > now && dayDiff(e.at, now) <= 3;
              return (
                <button key={e.id} className="ev-row press" onClick={() => setDetail(e)}>
                  <span className="datebox" style={{ paddingTop: 10 }}>
                    <span className="dnum ev-num" style={{ '--ev': EVENT_COLOR[e.type], '--ev-ink': EVENT_INK[e.type], display: 'block' } as CSSProperties}>
                      {day2(e.at)}
                    </span>
                    <span className="sm mut" style={{ display: 'block' }}>
                      {dayShort(e.at)}
                    </span>
                  </span>
                  <span className={`glass ev${urgent ? ' urgent' : ''}`} style={{ borderLeftColor: urgent ? undefined : EVENT_COLOR[e.type] }}>
                    <span className="row between" style={{ gap: 8 }}>
                      <span className="t1">{e.title}</span>
                      {urgent && <span className="tag te">{tr('জরুরি', 'Urgent')}</span>}
                      {settled && <span className="tag tj">{(() => { const p = state.plans.find((x) => x.id === e.deadlineOf); return p ? doneLabel(p) : tr('শেষ', 'Done'); })()}</span>}
                    </span>
                    <span className="t2" style={{ display: 'block' }}>
                      {[e.allDay ? '' : clock(e.at), eventNote(e, state, now, 'timeline')].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
              );
            })}
          </section>
        ))}
        </div>
        </div>
      </div>

      <EventSheet
        e={detail}
        now={now}
        onClose={() => setDetail(null)}
        onRemove={(id) => {
          const removed = state.events.find((x) => x.id === id);
          dispatch({ type: 'removeEvent', id });
          setDetail(null);
          toast(
            tr('টাইমলাইন থেকে মুছে ফেলা হলো', 'Removed from your timeline'),
            'info',
            removed && { label: tr('ফেরত আনুন', 'Undo'), run: () => dispatch({ type: 'addEvent', event: removed }) },
          );
        }}
      />
      <AddSheet
        open={adding}
        now={now}
        onClose={() => setAdding(false)}
        onAdd={(ev) => {
          dispatch({ type: 'addEvent', event: ev });
          setAdding(false);
          setSel(null);
          toast(tr('টাইমলাইনে যোগ হলো', 'Added to your timeline'), 'ok');
        }}
      />
    </div>
  );
}

/** Desktop: the whole month at a glance. Saturday-first, like the week strip. */
function MonthCal({ now, sel, events, onPick }: { now: number; sel: number | null; events: LifeEvent[]; onPick: (d: number | null) => void }) {
  const [off, setOff] = useState(0);
  const base = new Date(now);
  const month = new Date(base.getFullYear(), base.getMonth() + off, 1);
  const first = weekStart(month);
  const rows = dayDiff(addDays(month, new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() - 1), first) >= 35 ? 6 : 5;
  const cells = Array.from({ length: rows * 7 }, (_, i) => addDays(first, i).getTime());
  const today = startOfDay(now).getTime();
  const typesOn = (d: number) => PRIORITY.filter((p) => events.some((e) => e.type === p && dayDiff(e.at, d) === 0));
  const count = events.filter((e) => {
    const t = new Date(e.at);
    return t.getMonth() === month.getMonth() && t.getFullYear() === month.getFullYear();
  }).length;
  return (
    <section className="glass mcal d-only" aria-label={tr(`${monthName(month.getTime())} মাসের ক্যালেন্ডার`, `${monthName(month.getTime())} calendar`)}>
      <div className="row between mcal-head">
        <button className="ib sm" aria-label={tr('আগের মাস', 'Previous month')} onClick={() => setOff((o) => o - 1)}>
          <Icon name="back" size={18} />
        </button>
        <div style={{ textAlign: 'center' }}>
          <div className="t1" style={{ fontSize: 17 }}>
            {monthName(month.getTime())} {bn(month.getFullYear())}
          </div>
          <div className="sm mut">{count ? tr(`${bn(count)}টা তারিখ`, count === 1 ? '1 date' : `${count} dates`) : tr('কিছু নেই', 'Nothing yet')}</div>
        </div>
        <button className="ib sm" aria-label={tr('পরের মাস', 'Next month')} onClick={() => setOff((o) => o + 1)}>
          <Icon name="chevron" size={18} />
        </button>
      </div>
      <div className="mcal-grid">
        {[6, 0, 1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="mcal-dn" aria-hidden="true">
            {daysShortList()[i]}
          </span>
        ))}
        {cells.map((d) => {
          const out = new Date(d).getMonth() !== month.getMonth();
          const types = typesOn(d);
          const picked = sel === d;
          const isToday = d === today;
          return (
            <button
              key={d}
              className={`mcal-d${out ? ' out' : ''}${isToday ? ' today' : ''}${picked ? ' picked' : ''}${d < today ? ' past' : ''}`}
              aria-pressed={picked}
              aria-label={`${fullDate(d)}${isToday ? tr(', আজ', ', today') : ''}${types.length ? ', ' + types.map((t) => eventLabel(t)).join(', ') : ''}`}
              onClick={() => onPick(picked ? null : d)}
            >
              <span>{bn(new Date(d).getDate())}</span>
              <span className="mcal-dots" aria-hidden="true">
                {types.slice(0, 3).map((t) => (
                  <i key={t} style={{ background: EVENT_COLOR[t] }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      {off !== 0 && (
        <button className="link sm" style={{ color: 'var(--jade-ink)', fontWeight: 600, alignSelf: 'center' }} onClick={() => setOff(0)}>
          {tr('এই মাসে ফিরুন', 'Back to this month')}
        </button>
      )}
    </section>
  );
}

function EventSheet({ e, now, onClose, onRemove }: { e: LifeEvent | null; now: number; onClose: () => void; onRemove: (id: string) => void }) {
  const { state } = useStore();
  const [last, setLast] = useState(e);
  if (e && e !== last) setLast(e);
  const ev = e ?? last;
  if (!ev) return null;
  const to = ev.link ?? (ev.planId ? `/plan/${ev.planId}` : undefined);
  const note = eventNote(ev, state, now, 'timeline');
  return (
    <Sheet open={!!e} onClose={onClose} title={ev.title}>
      <div>
        <span className="tag" style={{ color: EVENT_INK[ev.type], border: `1px solid ${EVENT_COLOR[ev.type]}`, background: 'var(--surface-1)' }}>
          {eventLabel(ev.type)}
        </span>
      </div>
      <div className="glass" style={{ padding: '3px 0' }}>
        <div className="li">
          <span className="sq sb">
            <Icon name="calendar" />
          </span>
          <div>
            <div className="t1">{fullDate(ev.at)}</div>
            <div className="t2">
              {ev.allDay ? tr('সারাদিন', 'All day') : clock(ev.at)} · {daysAhead(ev.at, now)}
            </div>
          </div>
        </div>
        {note && (
          <>
            <div className="dv" />
            <div className="li">
              <span className="sq si">
                <Icon name="info" />
              </span>
              <div className="t1" style={{ fontWeight: 500 }}>
                {note}
              </div>
            </div>
          </>
        )}
      </div>
      {to && (
        <Link to={to} className="btn bp" onClick={onClose}>
          {ev.planId ? tr('প্ল্যান খুলুন', 'Open plan') : tr('খুলুন', 'Open')} <Icon name="arrow" size={18} />
        </Link>
      )}
      <button className="btn bg" onClick={() => addToCalendar([ev], ev.title.replace(/\s+/g, '-'))}>
        <Icon name="calendar" size={19} /> {tr('ফোনের ক্যালেন্ডারে যোগ করুন', 'Add to my phone calendar')}
      </button>
      {ev.custom && (
        <button className="btn bg" onClick={() => onRemove(ev.id)}>
          <Icon name="trash" size={20} /> {tr('মুছে ফেলুন', 'Delete')}
        </button>
      )}
    </Sheet>
  );
}

function AddSheet({ open, now, onClose, onAdd }: { open: boolean; now: number; onClose: () => void; onAdd: (e: LifeEvent) => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => isoDate(addDays(now, 1).getTime()));
  const [time, setTime] = useState('09:00');
  const [type, setType] = useState<EventType>('reminder');

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!title.trim()) {
      toast(tr('কী মনে করিয়ে দেব, সেটা লিখুন', 'Write what to remind you about'), 'warn');
      return;
    }
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time ? time.split(':').map(Number) : [9, 0];
    onAdd({ id: uid(), title: title.trim(), at: new Date(y, m - 1, d, hh, mm).getTime(), type, allDay: !time, custom: true });
    setTitle('');
  };

  return (
    <Sheet open={open} onClose={onClose} title={tr('নতুন যোগ করুন', 'Add to timeline')}>
      <form className="col" style={{ gap: 14 }} onSubmit={submit}>
        <div className="seg" role="group" aria-label={tr('ধরন', 'Type')}>
          {(['reminder', 'deadline', 'appointment'] as EventType[]).map((t) => (
            <button type="button" key={t} aria-pressed={type === t} onClick={() => setType(t)}>
              {eventLabel(t)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{tr('কী', 'What')}</span>
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tr('যেমন: বিদ্যুৎ বিল জমা', 'e.g. Pay the electricity bill')}
            data-autofocus
          />
        </label>
        <div className="row" style={{ gap: 10 }}>
          <label className="field grow">
            <span>{tr('তারিখ', 'Date')}</span>
            <input className="input" type="date" value={date} min={isoDate(now)} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field grow">
            <span>{tr('সময় (না দিলে সারাদিন)', 'Time (empty = all day)')}</span>
            <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        <p className="row sm mut" style={{ margin: 0, lineHeight: 1.5, gap: 8, alignItems: 'flex-start' }}>
          <span aria-hidden="true" style={{ flex: 'none', marginTop: 2 }}>
            <Icon name="bell" size={15} />
          </span>
          <span>
          {time
            ? tr('আগের দিন রাত ৯টায় আর ২ ঘণ্টা আগে মনে করিয়ে দেব।', 'You will be reminded the night before (9 pm) and 2 hours before.')
            : tr('আগের দিন রাত ৯টায় আর সেদিন সকাল ৯টায় মনে করিয়ে দেব।', 'You will be reminded the night before (9 pm) and at 9 am on the day.')}{' '}
          {closedHint()}
          </span>
        </p>
        <button className="btn bp" type="submit">
          <Icon name="plus" stroke={2.5} /> {tr('টাইমলাইনে যোগ করুন', 'Add to timeline')}
        </button>
      </form>
    </Sheet>
  );
}
