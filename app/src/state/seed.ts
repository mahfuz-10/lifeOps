import { addDays, bn, startOfDay } from '../lib/bn';
import { tr } from '../lib/i18n';
import type { ChecklistItem, Contact, Plan, Profile, State, VaultDoc } from './types';

export const VERSION = 4;

const atFrom = (now: number) => {
  const today = startOfDay(now);
  return (days: number, h = 9, m = 0) => {
    const d = addDays(today, days);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  };
};

/** The national health line is always on the list (it cannot be edited or removed). */
const hotline = (): Contact => ({
  id: 'health',
  name: tr('১৬২৬৩', '16263'),
  relation: tr('স্বাস্থ্য বাতায়ন', 'Health helpline'),
  phone: '16263',
  initial: tr('১৬', '16'),
  tone: 'rose',
  fixed: true,
});

const prepList = (demo: boolean): ChecklistItem[] => [
  {
    id: 'h1',
    label: tr('আগের prescription ও report', 'Previous prescriptions and reports'),
    meta: demo ? tr('ভল্টে আছে', 'In your vault') : undefined,
    done: demo,
  },
  demo
    ? { id: 'h2', label: tr('Serial নম্বর ১৪ · ৯:৩০-এ পৌঁছান', 'Serial no. 14 · arrive by 9:30'), done: true }
    : { id: 'h2', label: tr('Serial নম্বর আর পৌঁছানোর সময় লিখে রাখুন', 'Note your serial number and arrival time'), done: false },
  {
    id: 'h3',
    label: tr('খালি পেটে যেতে হবে কিনা, হাসপাতালে ফোন করে জেনে নিন', 'Call the hospital to ask whether you should fast'),
    done: false,
    call: true,
  },
];

/** The sample admission plan. Also used by the scan preview in "own" mode. */
export function samplePlan(now: number = Date.now()): Plan {
  const at = atFrom(now);
  return {
    id: 'rabi',
    title: tr('শাপলা বিজ্ঞান বিশ্ববিদ্যালয়', 'Shapla Science University'),
    titleAccent: tr('ভর্তি আবেদন', 'Admission application'),
    short: tr('শাপলা বিশ্ববিদ্যালয় ভর্তি', 'SSU admission'),
    label: tr('শাপলা বিশ্ববিদ্যালয় ভর্তি ২০২৬-২৭', 'SSU admission 2026–27'),
    icon: 'cap',
    source: { site: 'admission.ssu.example', checkedAt: at(-5) },
    notice: true,
    deadline: at(3, 23, 59),
    fee: 1000,
    feePaid: true,
    reminders: true,
    steps: [
      { id: 's1', title: tr('অনলাইন ফর্ম পূরণ', 'Fill in the online form'), doneAt: at(-5, 20, 10) },
      {
        id: 's2',
        title: tr('আবেদন ফি জমা', 'Pay the application fee'),
        doneAt: at(-4, 11),
        doneNote: tr('TrxID ভল্টে রাখা', 'TrxID saved in vault'),
      },
      {
        id: 's3',
        title: tr('নম্বরপত্র ও ছবি upload', 'Upload transcripts and photo'),
        doIt: tr('নম্বরপত্র ও ছবি upload করুন', 'Upload your transcripts and photo'),
        docs: ['hsc', 'photo', 'ssc'],
      },
      {
        id: 's4',
        title: tr('Admit card ডাউনলোড', 'Download admit card'),
        doIt: tr('Admit card ডাউনলোড করুন', 'Download your admit card'),
        availableFrom: at(13),
      },
      {
        id: 's5',
        title: tr('ভর্তি পরীক্ষা', 'Admission test'),
        doIt: tr('ভর্তি পরীক্ষা দিন', 'Sit the admission test'),
        pendingNote: tr('তারিখ পরে জানানো হবে', 'Date to be announced'),
      },
    ],
    eligibility: [
      { label: tr('HSC বা সমমান পাস', 'Passed HSC or equivalent'), source: { kind: 'notice', page: 1 } },
      { label: tr('GPA-র শর্ত পূরণ হয়েছে', 'Meets the GPA requirement'), source: { kind: 'ai', page: 2 } },
    ],
  };
}

/** Empty paper slots every new vault starts with. */
const starterDocs = (): VaultDoc[] => [
  { id: 'nid', kind: 'nid', title: tr('জাতীয় পরিচয়পত্র', 'National ID card') },
  { id: 'photo', kind: 'photo', title: tr('রঙিন ছবি', 'Passport-size photo') },
  { id: 'ssc', kind: 'ssc', title: tr('SSC নম্বরপত্র', 'SSC transcript') },
  { id: 'hsc', kind: 'hsc', title: tr('HSC নম্বরপত্র', 'HSC transcript') },
];

/**
 * Sample data for the demo, anchored to the day it is loaded, so
 * "3 days left" and the timeline always line up with the real calendar.
 * Names, notice details and numbers are examples, not real records.
 */
export function seed(now: number = Date.now()): State {
  const at = atFrom(now);
  return {
    v: VERSION,
    mode: 'demo',
    seededAt: now,
    welcomed: false,
    notifSeen: false,
    profile: {
      name: tr('রিমা আক্তার', 'Rima Akter'),
      initial: tr('রি', 'R'),
      area: tr('মিরপুর ১০, ঢাকা', 'Mirpur 10, Dhaka'),
      blood: 'B+',
      allergies: ['Penicillin'],
      conditions: [tr('অ্যাজমা', 'Asthma')],
    },
    donor: { active: true, lastDonated: at(-92) },
    docs: [
      { id: 'nid', kind: 'nid', title: tr('জাতীয় পরিচয়পত্র', 'National ID card'), format: 'PDF', addedAt: at(-120) },
      { id: 'ssc', kind: 'ssc', title: tr('SSC নম্বরপত্র', 'SSC transcript'), neededFor: tr('শাপলা বি., GST', 'SSU, GST') },
      { id: 'hsc', kind: 'hsc', title: tr('HSC নম্বরপত্র', 'HSC transcript'), format: 'PDF', addedAt: at(-30) },
      { id: 'photo', kind: 'photo', title: tr('রঙিন ছবি', 'Passport-size photo'), format: 'JPG', addedAt: at(-28) },
      { id: 'rx', kind: 'prescription', title: 'Prescription', format: tr('ছবি', 'Photo'), addedAt: at(-3) },
      { id: 'receipt', kind: 'receipt', title: tr('ফি-র রসিদ', 'Fee receipt'), format: 'TrxID', addedAt: at(-4) },
    ],
    plans: [samplePlan(now)],
    events: [
      {
        id: 'e1',
        type: 'reminder',
        title: tr('রিমাইন্ডার: নম্বরপত্র upload', 'Reminder: upload transcripts'),
        homeTitle: tr('নম্বরপত্র upload-এর রিমাইন্ডার', 'Reminder to upload transcripts'),
        at: at(1, 9),
        note: tr('নোটিফিকেশন', 'Notification'),
        planId: 'rabi',
      },
      {
        id: 'e2',
        type: 'deadline',
        title: tr('শাপলা বি. ভর্তি · শেষ দিন', 'SSU admission · last day'),
        at: at(3, 23, 59),
        planId: 'rabi',
        deadlineOf: 'rabi',
      },
      {
        id: 'e3',
        type: 'appointment',
        title: tr('আম্মুর হাসপাতাল appointment', "Mum's hospital appointment"),
        at: at(4, 10),
        note: tr('serial ১৪', 'serial 14'),
        homeNote: tr('প্রস্তুতির তালিকা তৈরি', 'Checklist ready'),
        link: '/plans#hospital',
      },
      {
        id: 'e4',
        type: 'deadline',
        title: tr('GST গুচ্ছ আবেদন শেষ', 'GST cluster application closes'),
        at: at(12, 23, 59),
        allDay: true,
        note: tr('SSC নম্বরপত্র লাগবে', 'SSC transcript needed'),
        needsDoc: 'ssc',
      },
      {
        id: 'e5',
        type: 'appointment',
        title: tr('পাসপোর্ট biometric', 'Passport biometrics'),
        at: at(22, 9, 30),
        note: tr('আগারগাঁও অফিস', 'Agargaon office'),
      },
      {
        id: 'e6',
        type: 'good',
        title: tr('আবার রক্ত দিতে পারবেন', 'You can donate blood again'),
        at: at(28, 9),
        allDay: true,
        note: tr('Donor status নিজে থেকে চালু হবে', 'Donor status turns on by itself'),
        link: '/vault#donor',
      },
    ],
    contacts: [
      hotline(),
      { id: 'mom', name: tr('আম্মু', 'Mum'), relation: tr('মা', 'Mother'), masked: bn('01711-•••82'), initial: tr('আ', 'M'), tone: 'jade' },
      { id: 'rafi', name: tr('রাফি', 'Rafi'), relation: tr('ভাই', 'Brother'), masked: bn('01819-•••47'), initial: tr('রা', 'R'), tone: 'iris' },
    ],
    hospitalPrep: prepList(true),
    chat: [
      { id: 'c1', from: 'me', text: tr('আমার GPA ৪.৫, আবেদন করতে পারব?', 'My GPA is 4.5. Can I apply?') },
      {
        id: 'c2',
        from: 'ai',
        text: tr(
          'নোটিশের ২ নম্বর পাতায় GPA-র শর্ত আছে। আপনার ফলাফল ওই অংশের সাথে মিলিয়ে নিশ্চিত হয়ে নিন।',
          'The GPA requirement is on page 2 of the notice. Check your results against that section to be sure.',
        ),
        page: 2,
      },
    ],
    bloodNeed: { group: 'B+' },
  };
}

/** First run: nothing filled in yet. */
export function setupState(now: number = Date.now()): State {
  return {
    v: VERSION,
    mode: 'setup',
    seededAt: now,
    welcomed: false,
    notifSeen: true,
    profile: { name: '', initial: '', area: '', blood: '', allergies: [], conditions: [] },
    donor: { active: false, lastDonated: 0 },
    docs: [],
    plans: [],
    events: [],
    contacts: [hotline()],
    hospitalPrep: [],
    chat: [],
    bloodNeed: { group: 'B+' },
  };
}

export interface SetupInput {
  profile: Omit<Profile, 'initial'>;
  contacts: { name: string; relation: string; phone: string }[];
  donor: boolean;
}

export const initialOf = (name: string): string => {
  const t = name.trim();
  if (!t) return '?';
  const parts = t.split(/\s+/);
  // Latin names: two initials; Bangla: first grapheme pair reads better
  if (/^[A-Za-z]/.test(t)) return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
  return Array.from(t).slice(0, 2).join('');
};

const TONES: Contact['tone'][] = ['jade', 'iris', 'rose'];

/** The user's own LifeOps, from the onboarding answers. */
export function ownState(input: SetupInput, now: number = Date.now()): State {
  return {
    ...setupState(now),
    mode: 'own',
    profile: { ...input.profile, initial: input.profile.name.trim() ? initialOf(input.profile.name) : '' },
    donor: { active: input.donor, lastDonated: 0 },
    docs: starterDocs(),
    contacts: [
      hotline(),
      ...input.contacts
        .filter((c) => c.name.trim() || c.phone.trim())
        .map((c, i) => ({
          id: `c${i + 1}`,
          name: c.name.trim() || tr('জরুরি যোগাযোগ', 'Emergency contact'),
          relation: c.relation.trim(),
          phone: c.phone.replace(/[^\d+]/g, '') || undefined,
          initial: initialOf(c.name || '?'),
          tone: TONES[i % TONES.length],
        })),
    ],
    hospitalPrep: prepList(false),
    bloodNeed: { group: input.profile.blood || 'B+' },
  };
}

/**
 * After a language switch, rewrite the text the app itself wrote (sample data,
 * starter slots, hotline, checklists) in the new language. Anything the user
 * typed or changed stays exactly as it is.
 */
export function relocalize(s: State): State {
  if (s.mode === 'setup') return { ...s, contacts: [hotline()] };
  const fresh = s.mode === 'demo' ? seed(s.seededAt) : { ...ownState({ profile: s.profile, contacts: [], donor: false }, s.seededAt) };
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));

  const fDocs = byId(fresh.docs);
  const fPlans = byId(fresh.plans);
  const fEvents = byId(fresh.events);
  const fContacts = byId(fresh.contacts);
  const fPrep = byId(fresh.hospitalPrep);
  const fChat = byId(fresh.chat);

  return {
    ...s,
    profile: s.mode === 'demo' ? { ...s.profile, name: fresh.profile.name, initial: fresh.profile.initial, area: fresh.profile.area, conditions: fresh.profile.conditions } : s.profile,
    docs: s.docs.map((d) => {
      const f = fDocs.get(d.id);
      if (!f) return d;
      const format = d.format === 'ছবি' || d.format === 'Photo' ? tr('ছবি', 'Photo') : d.format;
      return { ...d, title: f.title, neededFor: f.neededFor, format };
    }),
    plans: s.plans.map((p) => {
      const f = fPlans.get(p.id);
      if (!f) return p;
      const steps = byId(f.steps);
      return {
        ...p,
        title: f.title,
        titleAccent: f.titleAccent,
        short: f.short,
        label: f.label,
        eligibility: f.eligibility,
        // the sample plan's website is the app's own text too
        source: p.source && f.source ? { ...p.source, site: f.source.site } : p.source,
        steps: p.steps.map((st) => {
          const fs = steps.get(st.id);
          return fs ? { ...st, title: fs.title, doIt: fs.doIt, doneNote: st.doneNote && fs.doneNote ? fs.doneNote : st.doneNote, pendingNote: fs.pendingNote } : st;
        }),
      };
    }),
    events: s.events.map((e) => {
      const f = fEvents.get(e.id);
      return f && !e.custom ? { ...e, title: f.title, homeTitle: f.homeTitle, note: f.note, homeNote: f.homeNote } : e;
    }),
    contacts: s.contacts.map((c) => {
      const f = fContacts.get(c.id);
      if (!f) return c;
      if (c.fixed) return f;
      // sample contacts the user has not edited yet
      return s.mode === 'demo' && !c.phone ? { ...c, name: f.name, relation: f.relation, masked: f.masked, initial: f.initial } : c;
    }),
    hospitalPrep: s.hospitalPrep.map((i) => {
      const f = fPrep.get(i.id);
      return f ? { ...i, label: f.label, meta: f.meta } : i;
    }),
    chat: s.chat.map((m) => {
      const f = fChat.get(m.id);
      return f ? { ...m, text: f.text } : m;
    }),
  };
}
