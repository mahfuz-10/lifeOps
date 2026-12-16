import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { addDays, bn } from '../lib/bn';
import { tr } from '../lib/i18n';
import { uid, useNow, useStore } from '../state/store';
import type { Plan, PlanStep } from '../state/types';
import { Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';
import { useToast } from './Toast';

const EVENT = 'lifeops:newplan';

export type TemplateId = 'admission' | 'passport' | 'license' | 'job' | 'blank';

/** Open the plan maker from anywhere, optionally with a template or a title. */
export const openPlanMaker = (opts: { template?: TemplateId; title?: string; editId?: string } = {}) =>
  window.dispatchEvent(new CustomEvent(EVENT, { detail: opts }));

/** Change a plan's name, date, fee or steps. Finished steps stay finished. */
export const editPlan = (id: string) => openPlanMaker({ editId: id });

interface Template {
  id: TemplateId;
  label: string;
  icon: IconName;
  title: string;
  steps: { title: string; docs?: string[] }[];
}

/** Common Bangladeshi processes, as editable starting points. */
const templates = (): Template[] => [
  {
    id: 'admission',
    label: tr('ভর্তি', 'Admission'),
    icon: 'cap',
    title: tr('বিশ্ববিদ্যালয় ভর্তি আবেদন', 'University admission'),
    steps: [
      { title: tr('অনলাইন ফর্ম পূরণ', 'Fill in the online form') },
      { title: tr('আবেদন ফি জমা', 'Pay the application fee') },
      { title: tr('নম্বরপত্র ও ছবি upload', 'Upload transcripts and photo'), docs: ['ssc', 'hsc', 'photo'] },
      { title: tr('Admit card ডাউনলোড', 'Download admit card') },
      { title: tr('ভর্তি পরীক্ষা', 'Admission test') },
    ],
  },
  {
    id: 'passport',
    label: tr('পাসপোর্ট', 'Passport'),
    icon: 'passport',
    title: tr('ই-পাসপোর্ট আবেদন', 'E-passport application'),
    steps: [
      { title: tr('অনলাইনে আবেদন ফর্ম পূরণ', 'Fill in the online application'), docs: ['nid'] },
      { title: tr('পাসপোর্ট ফি জমা', 'Pay the passport fee') },
      { title: tr('Appointment-এর তারিখ নিন', 'Book an appointment') },
      { title: tr('অফিসে ছবি ও আঙুলের ছাপ', 'Photo and fingerprints at the office'), docs: ['nid'] },
      { title: tr('পাসপোর্ট সংগ্রহ', 'Collect your passport') },
    ],
  },
  {
    id: 'license',
    label: tr('লাইসেন্স', 'Licence'),
    icon: 'idcard',
    title: tr('ড্রাইভিং লাইসেন্স', 'Driving licence'),
    steps: [
      { title: tr('লার্নার লাইসেন্সের আবেদন', 'Apply for a learner licence'), docs: ['nid', 'photo'] },
      { title: tr('মেডিকেল সার্টিফিকেট নিন', 'Get a medical certificate') },
      { title: tr('লিখিত, মৌখিক ও ফিল্ড টেস্ট', 'Written, oral and field test') },
      { title: tr('বায়োমেট্রিক দিন', 'Give biometrics') },
      { title: tr('স্মার্ট কার্ড সংগ্রহ', 'Collect the smart card') },
    ],
  },
  {
    id: 'job',
    label: tr('চাকরি', 'Job'),
    icon: 'briefcase',
    title: tr('চাকরির আবেদন', 'Job application'),
    steps: [
      { title: tr('সার্কুলার ভালো করে পড়ুন', 'Read the circular carefully') },
      { title: tr('কাগজপত্র তৈরি করুন', 'Get your documents ready'), docs: ['nid', 'photo'] },
      { title: tr('অনলাইনে আবেদন', 'Apply online') },
      { title: tr('আবেদন ফি জমা', 'Pay the application fee') },
      { title: tr('Admit card ডাউনলোড', 'Download admit card') },
    ],
  },
  { id: 'blank', label: tr('নিজে লিখব', 'From scratch'), icon: 'edit', title: '', steps: [] },
];

const isoDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Create a plan by hand: a name, a last date, and the steps. */
export function PlanMaker() {
  const { state, dispatch } = useStore();
  const now = useNow();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [tpl, setTpl] = useState<TemplateId>('blank');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => isoDate(addDays(now, 14).getTime()));
  const [fee, setFee] = useState('');
  const [steps, setSteps] = useState<{ title: string; docs?: string[]; id?: string }[]>([{ title: '' }]);
  const [editing, setEditing] = useState<Plan | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  const apply = (id: TemplateId, keepTitle?: string) => {
    const t = templates().find((x) => x.id === id)!;
    setTpl(id);
    setTitle(keepTitle || t.title);
    setSteps(t.steps.length ? t.steps : [{ title: '' }, { title: '' }]);
  };

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ template?: TemplateId; title?: string; editId?: string }>).detail ?? {};
      const plan = d.editId ? stateRef.current.plans.find((p) => p.id === d.editId) : undefined;
      if (plan) {
        setEditing(plan);
        setTitle(plan.title);
        setDate(isoDate(plan.deadline));
        setFee(plan.fee ? String(plan.fee) : '');
        setSteps(plan.steps.map((st) => ({ title: st.title, docs: st.docs, id: st.id })));
        setOpen(true);
        return;
      }
      setEditing(null);
      apply(d.template ?? 'blank', d.title);
      setDate(isoDate(addDays(Date.now(), 14).getTime()));
      setFee('');
      setOpen(true);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const list = steps.map((s) => ({ ...s, title: s.title.trim() })).filter((s) => s.title);
    if (!title.trim()) return toast(tr('প্ল্যানের নাম লিখুন', 'Give the plan a name'), 'warn');
    if (!list.length) return toast(tr('অন্তত একটা ধাপ লিখুন', 'Add at least one step'), 'warn');
    const [y, m, d] = date.split('-').map(Number);
    const deadline = new Date(y, m - 1, d, 23, 59).getTime();
    if (editing) {
      const old = new Map(editing.steps.map((st) => [st.id, st]));
      const used = new Set(list.map((st) => st.id).filter(Boolean));
      const plan: Plan = {
        ...editing,
        title: title.trim(),
        short: title.trim(),
        label: title.trim(),
        deadline,
        fee: Number(fee.replace(/[^\d]/g, '')) || 0,
        steps: list.map((st): PlanStep => {
          const was = st.id ? old.get(st.id) : undefined;
          if (was) return { ...was, title: st.title };
          let id = uid();
          while (used.has(id)) id = uid();
          return { id, title: st.title, docs: st.docs };
        }),
      };
      dispatch({ type: 'updatePlan', plan });
      setOpen(false);
      toast(tr('প্ল্যান আপডেট হলো', 'Plan updated'), 'ok');
      return;
    }
    const t = templates().find((x) => x.id === tpl)!;
    const known = new Set(state.docs.map((x) => x.id));
    const plan: Plan = {
      id: uid(),
      title: title.trim(),
      titleAccent: tpl === 'blank' ? '' : t.label,
      short: title.trim(),
      label: title.trim(),
      icon: tpl === 'blank' ? 'checklist' : t.icon,
      deadline,
      fee: Number(fee.replace(/[^\d]/g, '')) || 0,
      feePaid: false,
      reminders: true,
      steps: list.map(
        (s, i): PlanStep => ({ id: `s${i + 1}`, title: s.title, docs: s.docs?.filter((id) => known.has(id)) }),
      ),
      eligibility: [],
    };
    dispatch({ type: 'addPlan', plan });
    setOpen(false);
    toast(tr('প্ল্যান তৈরি হলো', 'Plan created'), 'ok');
    navigate(`/plan/${plan.id}`);
  };

  const updStep = (i: number, v: string) => setSteps((all) => all.map((s, n) => (n === i ? { ...s, title: v } : s)));

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={editing ? tr('প্ল্যান বদলান', 'Edit plan') : tr('নতুন প্ল্যান', 'New plan')}>
      <form className="col" style={{ gap: 14 }} onSubmit={submit}>
        {!editing && (
        <div className="field">
          <span>{tr('শুরু করুন', 'Start from')}</span>
          <div className="tpl-row" role="radiogroup" aria-label={tr('টেমপ্লেট', 'Template')}>
            {templates().map((t) => (
              <button type="button" key={t.id} role="radio" aria-checked={tpl === t.id} className={`chip${tpl === t.id ? ' on' : ''}`} onClick={() => apply(t.id)}>
                <Icon name={t.icon} size={16} /> {t.label}
              </button>
            ))}
          </div>
        </div>
        )}
        <label className="field">
          <span>{tr('কী কাজ', 'What is it')}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('যেমন: জন্ম নিবন্ধন সংশোধন', 'e.g. Birth certificate correction')} data-autofocus />
        </label>
        <div className="row" style={{ gap: 10 }}>
          <label className="field grow">
            <span>{tr('শেষ তারিখ', 'Last date')}</span>
            <input className="input" type="date" value={date} min={editing ? undefined : isoDate(now)} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field grow">
            <span>{tr('ফি (টাকা, থাকলে)', 'Fee (৳, if any)')}</span>
            <input className="input" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" />
          </label>
        </div>
        <div className="field">
          <span>{tr('ধাপগুলো', 'Steps')}</span>
          <ol className="col step-inputs" style={{ gap: 8 }}>
            {steps.map((s, i) => (
              <li key={s.id ?? `n${i}`} className="row" style={{ gap: 8 }}>
                <span className={`step-n${s.id && editing?.steps.find((x) => x.id === s.id)?.doneAt ? ' done' : ''}`}>{bn(i + 1)}</span>
                <input
                  className="input grow"
                  value={s.title}
                  onChange={(e) => updStep(i, e.target.value)}
                  placeholder={tr('ধাপের নাম', 'Step name')}
                  aria-label={tr(`ধাপ ${bn(i + 1)}`, `Step ${i + 1}`)}
                />
                {steps.length > 1 && (
                  <button type="button" className="ib sm" aria-label={tr('ধাপ সরান', 'Remove step')} onClick={() => setSteps((all) => all.filter((_, n) => n !== i))}>
                    <Icon name="close" size={17} />
                  </button>
                )}
              </li>
            ))}
          </ol>
          {steps.length < 12 && (
            <button type="button" className="link sm add-step" onClick={() => setSteps((all) => [...all, { title: '' }])}>
              + {tr('আরেকটা ধাপ', 'Add a step')}
            </button>
          )}
        </div>
        <p className="sm mut" style={{ lineHeight: 1.5 }}>
          {tr(
            'শেষ তারিখটা টাইমলাইনে যোগ হবে, আর তার আগে মনে করিয়ে দেব। টেমপ্লেটের ধাপগুলো সাধারণ নিয়ম, আপনার নোটিশের সাথে মিলিয়ে নিন।',
            "The last date goes on your timeline and you'll get reminders before it. Template steps are typical; check them against your own notice.",
          )}
        </p>
        <button className="btn bp" type="submit">
          <Icon name="check" stroke={2.5} /> {editing ? tr('পরিবর্তন রাখুন', 'Save changes') : tr('প্ল্যান তৈরি করুন', 'Create plan')}
        </button>
      </form>
    </Sheet>
  );
}
