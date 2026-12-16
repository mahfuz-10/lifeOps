import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { PageTip } from '../components/Guide';
import { openPlanMaker, type TemplateId } from '../components/PlanMaker';
import { useToast } from '../components/Toast';
import { Mini, SectionHead, TopBar } from '../components/bits';
import { bn, clock, dayMonthShort, fullDate } from '../lib/bn';
import { pickFile } from '../lib/device';
import { setPendingNotice } from '../lib/notice';
import { tr } from '../lib/i18n';
import { doneLabel, planView, upcoming } from '../state/derive';
import { guides } from '../state/guides';
import { useNow, useStore } from '../state/store';

export default function Library() {
  const { state, dispatch } = useStore();
  const now = useNow();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const hospitalRef = useRef<HTMLElement>(null);

  const all = guides();
  const startId = params.get('start');
  const guide = startId === 'new' ? null : (all.find((g) => g.id === startId) ?? null);
  const sheetOpen = !!startId;
  const openStart = (id: string) => setParams({ start: id });
  const closeStart = () => setParams({}, { replace: true });

  useEffect(() => {
    if (location.hash !== '#hospital') return;
    const t = setTimeout(() => hospitalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 380);
    return () => clearTimeout(t);
  }, [location.hash]);

  const q = query.trim().toLowerCase();
  const found = q ? all.filter((g) => `${g.title} ${g.sub} ${g.keys}`.toLowerCase().includes(q)) : all;
  const rows = [found.slice(0, 2), found.slice(2, 4)].filter((r) => r.length);
  const active = state.plans
    .map((p) => ({ p, v: planView(p, state.docs, now) }))
    .sort((a, b) => Number(a.v.done === a.v.total) - Number(b.v.done === b.v.total) || a.p.deadline - b.p.deadline);
  // the plan a guide already belongs to (e.g. the admission plan)
  const existing = guide ? active.find(({ p }) => p.icon === (all.find((g) => g.id === guide.id)?.icon ?? '')) : undefined;
  const appt = upcoming(state.events, now).find((e) => e.type === 'appointment');

  const fromFile = async (camera: boolean) => {
    const f = await pickFile(camera ? { accept: 'image/*', capture: 'environment' } : { accept: 'application/pdf,image/*' });
    if (!f) return;
    setPendingNotice(f.file);
    navigate('/scan', { state: { fileName: f.name } });
  };
  const fromTemplate = (id: TemplateId) => {
    closeStart();
    setTimeout(() => openPlanMaker({ template: id }), 120);
  };

  return (
    <div className="screen has-nav" data-screen="library">
      <div className="wrap">
        <TopBar
          left={<div style={{ fontSize: 16, fontWeight: 600 }}>{tr('প্ল্যান', 'Plans')}</div>}
          right={
            <button className="ib" aria-label={tr('নতুন প্ল্যান', 'New plan')} onClick={() => openStart('new')}>
              <Icon name="plus" />
            </button>
          }
        />
        <h1 className="h1">
          {tr('কোন কাজটা', 'Which task can we')}
          <br />
          <span className="grad">{tr('সহজ করে দেব?', 'make easier?')}</span>
        </h1>
        <PageTip id="plans" icon="checklist" title={tr('প্ল্যান: নতুন কাজ শুরু', 'Plans: start something new')}>
          {tr(
            'যে কাজটা করতে চান সেটা বাছুন বা খুঁজুন। টেমপ্লেট থেকে এক মিনিটে প্ল্যান হয়ে যাবে। চলমান কাজগুলো উপরে থাকে।',
            'Pick or search for what you need to do. A template turns it into a plan in a minute. Plans in progress stay at the top.',
          )}
        </PageTip>
        <label className="glass row search">
          <span className="mut" style={{ display: 'flex' }}>
            <Icon name="search" />
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tr('যেমন: পাসপোর্ট, লাইসেন্স', 'e.g. passport, licence')}
            aria-label={tr('কোন কাজ খুঁজছেন', 'What are you looking for')}
            enterKeyHint="search"
          />
          {query && (
            <button className="ib sm" aria-label={tr('খোঁজা মুছুন', 'Clear search')} onClick={() => setQuery('')} style={{ marginRight: -8 }}>
              <Icon name="close" size={18} />
            </button>
          )}
        </label>

        {!q && active.length > 0 && (
          <>
            <SectionHead title={tr('চলমান', 'In progress')} aside={tr(`${bn(active.length)}টা`, String(active.length))} />
            <div className="col plan-list" style={{ gap: 10 }}>
              {active.map(({ p, v }) => {
                const stepNo = v.current ? v.current.index + 1 : v.total;
                return (
                  <Link key={p.id} to={`/plan/${p.id}`} className={v.urgent ? 'holo warm' : 'holo'}>
                    <div className="in li" style={{ padding: '14px 16px' }}>
                      <span className={`sq ${v.urgent ? 'ss' : 'sj'}`}>
                        <Icon name={p.icon} />
                      </span>
                      <div className="grow">
                        <div className="t1">{p.short}</div>
                        <div className="bar" style={{ marginTop: 8 }}>
                          <i style={{ width: `${(v.done / Math.max(1, v.total)) * 100}%`, background: 'var(--g-progress)' }} />
                        </div>
                        <div className="t2" style={{ marginTop: 6 }}>
                          {tr(`ধাপ ${bn(stepNo)}/${bn(v.total)}`, `Step ${stepNo}/${v.total}`)} ·{' '}
                          {v.applied ? doneLabel(p) : tr(`শেষ দিন ${dayMonthShort(p.deadline)}`, `Due ${dayMonthShort(p.deadline)}`)}
                        </div>
                      </div>
                      <span className="mut">
                        <Icon name="chevron" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}

        <SectionHead
          title={q ? tr('খোঁজার ফল', 'Results') : tr('নতুন শুরু করুন', 'Start something new')}
          aside={q ? tr(`${bn(found.length)}টা পাওয়া গেছে`, `${found.length} found`) : tr('ধাপে ধাপে গাইড', 'Step-by-step guides')}
        />
        {rows.length > 0 && (
          <div className="col grid-rows g4" style={{ gap: 10 }}>
            {rows.map((row, i) => (
              <div key={i} className="row grid-row" style={{ gap: 10, alignItems: 'stretch' }}>
                {row.map((g) => (
                  <button key={g.id} className="glass guide press" style={{ boxShadow: `var(--guide-shadow-inset),0 18px 40px -26px ${g.glow}` }} onClick={() => openStart(g.id)}>
                    <span className={`sq lg ${g.tone}`}>
                      <Icon name={g.icon} />
                    </span>
                    <span>
                      <span className="guide-t">{g.title}</span>
                      <span className="t2" style={{ display: 'block' }}>
                        {g.sub}
                      </span>
                    </span>
                  </button>
                ))}
                {row.length === 1 && <span className="filler" style={{ flex: 1 }} />}
              </div>
            ))}
          </div>
        )}

        <div className="pair">
          {!q && (
            <section className="glass" style={{ padding: 16 }} ref={hospitalRef} aria-labelledby="hosp-h" id="hospital">
              <div className="row" style={{ gap: 12 }}>
                <span className="sq sp">
                  <Icon name="pulse" />
                </span>
                <div className="grow">
                  <div className="t1" id="hosp-h">
                    {appt ? appt.title : tr('হাসপাতালে যাওয়ার আগে', 'Before a hospital visit')}
                  </div>
                  <div className="t2">
                    {appt
                      ? `${fullDate(appt.at)}${appt.allDay ? '' : ' · ' + clock(appt.at)}`
                      : tr('যেকোনো appointment-এর আগে এই তালিকা দেখে নিন', 'Run through this list before any appointment')}
                  </div>
                </div>
              </div>
              <div className="sm mut" style={{ margin: '14px 0 4px' }}>
                {tr('প্রস্তুতি', 'Checklist')} · {bn(state.hospitalPrep.filter((i) => i.done).length)}/{bn(state.hospitalPrep.length)}
              </div>
              {state.hospitalPrep.map((item) => (
                <button
                  key={item.id}
                  role="checkbox"
                  aria-checked={item.done}
                  className="row check-row"
                  onClick={() => {
                    dispatch({ type: 'togglePrep', id: item.id });
                    if (!item.done && state.hospitalPrep.filter((i) => !i.done).length === 1) toast(tr('সব প্রস্তুতি শেষ। শুভকামনা!', 'All set. Good luck!'), 'ok');
                  }}
                >
                  {item.done ? (
                    <Mini kind="ok" />
                  ) : item.call ? (
                    <Mini kind="ai">
                      <Icon name="phone" size={13} />
                    </Mini>
                  ) : (
                    <Mini kind="off" />
                  )}
                  <span className={`grow${item.done && item.call ? ' struck' : ''}`} style={{ fontSize: item.call ? 14.5 : 15, lineHeight: 1.4 }}>
                    {item.label}
                  </span>
                  {item.meta && <span className="sm mut">{item.meta}</span>}
                </button>
              ))}
              {!appt && (
                <Link to="/timeline?add=1" className="link sm" style={{ color: 'var(--jade-ink)', fontWeight: 600, display: 'inline-block', marginTop: 8 }}>
                  + {tr('appointment-এর তারিখ যোগ করুন', 'Add an appointment date')}
                </Link>
              )}
            </section>
          )}

          <button className="dashed press" onClick={() => openStart('new')}>
            <span className="sq sw">
              <Icon name="plus" stroke={2.5} />
            </span>
            <span>
              <span className="t1" style={{ display: 'block' }}>
                {q ? tr(`“${query.trim()}” তালিকায় নেই?`, `“${query.trim()}” not listed?`) : tr('তালিকায় নেই?', 'Not on the list?')}
              </span>
              <span className="t2" style={{ display: 'block' }}>
                {tr('নিজের মতো প্ল্যান বানান বা notice দিন', 'Make your own plan or add a notice')}
              </span>
            </span>
          </button>
        </div>
      </div>

      <Sheet open={sheetOpen} onClose={closeStart} title={guide ? guide.title : tr('নতুন প্ল্যান', 'New plan')}>
        <p className="mut" style={{ fontSize: 15, lineHeight: 1.55 }}>
          {guide
            ? tr(
                'টেমপ্লেট থেকে শুরু করুন, ধাপগুলো নিজের মতো বদলে নিতে পারবেন। অথবা নোটিশের ছবি দিন।',
                'Start from the template and adjust the steps to fit your case. Or add a photo of the notice.',
              )
            : tr('কাজটার নাম, শেষ তারিখ আর ধাপগুলো দিন। শেষ তারিখের আগে মনে করিয়ে দেব।', "Give it a name, a last date and the steps. We'll remind you before the last date.")}
        </p>
        {existing && (
          <Link to={`/plan/${existing.p.id}`} className="holo" onClick={closeStart}>
            <div className="in li" style={{ padding: '12px 14px' }}>
              <span className="sq sj">
                <Icon name={existing.p.icon} />
              </span>
              <div className="grow">
                <div className="t1">{existing.p.short}</div>
                <div className="t2">
                  {tr('চলমান', 'In progress')} · {tr(`ধাপ ${bn(Math.min(existing.v.done + 1, existing.v.total))}/${bn(existing.v.total)}`, `Step ${Math.min(existing.v.done + 1, existing.v.total)}/${existing.v.total}`)}
                </div>
              </div>
              <span className="mut">
                <Icon name="chevron" />
              </span>
            </div>
          </Link>
        )}
        <div className="glass" style={{ padding: '3px 0' }}>
          <button className="li press" onClick={() => fromTemplate((guide?.id as TemplateId) ?? 'blank')}>
            <span className="sq sj">
              <Icon name={guide ? 'checklist' : 'edit'} />
            </span>
            <span className="grow">
              <span className="t1" style={{ display: 'block' }}>
                {guide ? tr('টেমপ্লেট থেকে প্ল্যান বানান', 'Make a plan from the template') : tr('নিজে প্ল্যান লিখুন', 'Write my own plan')}
              </span>
              <span className="t2" style={{ display: 'block' }}>
                {guide ? tr('ধাপগুলো তৈরি থাকবে', 'Steps filled in for you') : tr('নাম, শেষ তারিখ আর ধাপ', 'Name, last date and steps')}
              </span>
            </span>
            <span className="mut">
              <Icon name="chevron" />
            </span>
          </button>
          <div className="dv" />
          <button className="li press" onClick={() => fromFile(true)}>
            <span className="sq sb">
              <Icon name="camera" />
            </span>
            <span className="grow">
              <span className="t1" style={{ display: 'block' }}>
                {tr('নোটিশের ছবি তুলুন', 'Take a photo of the notice')}
              </span>
              <span className="t2" style={{ display: 'block' }}>
                {tr('ফোনের ক্যামেরা খুলবে', 'Opens your camera')}
              </span>
            </span>
            <span className="mut">
              <Icon name="chevron" />
            </span>
          </button>
          <div className="dv" />
          <button className="li press" onClick={() => fromFile(false)}>
            <span className="sq sb">
              <Icon name="file" />
            </span>
            <span className="grow">
              <span className="t1" style={{ display: 'block' }}>
                {tr('ফাইল দিন', 'Add a file')}
              </span>
              <span className="t2" style={{ display: 'block' }}>
                {tr('PDF বা ছবি', 'PDF or image')}
              </span>
            </span>
            <span className="mut">
              <Icon name="chevron" />
            </span>
          </button>
          <div className="dv" />
          <button
            className="li press"
            onClick={() => {
              closeStart();
              navigate('/', { state: { focusAsk: true } });
            }}
          >
            <span className="sq si">
              <Icon name="sparkle" />
            </span>
            <span className="grow">
              <span className="t1" style={{ display: 'block' }}>
                {tr('লিখে বা বলে দিন', 'Type or say it')}
              </span>
              <span className="t2" style={{ display: 'block' }}>
                {tr('সমস্যাটা নিজের ভাষায় বলুন', 'Describe it in your own words')}
              </span>
            </span>
            <span className="mut">
              <Icon name="chevron" />
            </span>
          </button>
        </div>
      </Sheet>
    </div>
  );
}
