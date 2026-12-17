import { createContext, useContext, useEffect, useReducer, useState, type Dispatch, type ReactNode } from 'react';
import { ownState, relocalize, seed, setupState, initialOf, VERSION, type SetupInput } from './seed';
import type { ChatMsg, Contact, LifeEvent, Plan, Profile, State } from './types';

const KEY = 'lifeops.v2';

export type Action =
  | { type: 'welcome' }
  | { type: 'notifSeen' }
  | { type: 'setup'; input: SetupInput }
  | { type: 'guest' }
  | { type: 'loadDemo' }
  | { type: 'replace'; state: State }
  | { type: 'restart' }
  | { type: 'relocalize' }
  | { type: 'updateProfile'; profile: Partial<Omit<Profile, 'initial'>> }
  | { type: 'setContacts'; contacts: Contact[] }
  | { type: 'setDonor'; active?: boolean; lastDonated?: number }
  | { type: 'addPlan'; plan: Plan }
  | { type: 'removePlan'; id: string }
  | { type: 'updatePlan'; plan: Plan }
  | { type: 'noticeAsked'; planId: string; entry: NonNullable<NonNullable<Plan['read']>['chat']>[number] }
  | { type: 'restorePlan'; plan: Plan; events: LifeEvent[] }
  | { type: 'addDoc'; id?: string; newId?: string; title?: string; format: string; fileName: string; hasFile?: boolean }
  | { type: 'removeDoc'; id: string }
  | { type: 'setDocExpiry'; id: string; at?: number }
  | { type: 'completeStep'; planId: string; stepId: string }
  | { type: 'toggleReminders'; planId: string }
  | { type: 'toggleDonor' }
  | { type: 'togglePrep'; id: string }
  | { type: 'addEvent'; event: LifeEvent }
  | { type: 'removeEvent'; id: string }
  | { type: 'updateContact'; id: string; name: string; phone: string }
  | { type: 'chat'; msg: ChatMsg }
  | { type: 'bloodNeed'; group: string; quote?: string }
  | { type: 'bloodRequest'; to: number }
  | { type: 'cancelBlood' }
  | { type: 'reset' };

const uid = () => Math.random().toString(36).slice(2, 10);

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'setup':
      return ownState(a.input);
    case 'guest':
      return { ...ownState({ profile: { name: '', area: '', blood: '', allergies: [], conditions: [] }, contacts: [], donor: false }), mode: 'guest' };
    case 'loadDemo':
      return seed();
    case 'replace':
      return a.state;
    case 'restart':
      return setupState();
    case 'relocalize':
      return relocalize(s);
    case 'updateProfile': {
      const profile = { ...s.profile, ...a.profile };
      // a guest who gives their name now has a personal LifeOps
      const mode = s.mode === 'guest' && profile.name.trim() ? 'own' : s.mode;
      return { ...s, mode, profile: { ...profile, initial: profile.name.trim() ? initialOf(profile.name) : '' } };
    }
    case 'setContacts':
      return { ...s, contacts: [...s.contacts.filter((c) => c.fixed), ...a.contacts.filter((c) => !c.fixed)] };
    case 'setDonor':
      return { ...s, donor: { active: a.active ?? s.donor.active, lastDonated: a.lastDonated ?? s.donor.lastDonated } };
    case 'addPlan':
      return {
        ...s,
        plans: [...s.plans, a.plan],
        events: [
          ...s.events,
          { id: `dl-${a.plan.id}`, type: 'deadline', title: a.plan.short, at: a.plan.deadline, planId: a.plan.id, deadlineOf: a.plan.id, custom: true },
        ],
      };
    case 'removePlan':
      return { ...s, plans: s.plans.filter((p) => p.id !== a.id), events: s.events.filter((e) => e.planId !== a.id && e.deadlineOf !== a.id) };
    case 'noticeAsked':
      return { ...s, plans: s.plans.map((p) => (p.id === a.planId && p.read ? { ...p, read: { ...p.read, chat: [...(p.read.chat ?? []), a.entry].slice(-30) } } : p)) };
    case 'updatePlan':
      return {
        ...s,
        plans: s.plans.map((p) => (p.id === a.plan.id ? a.plan : p)),
        // the plan's own deadline entry follows its new date and name
        events: s.events.map((e) => (e.deadlineOf === a.plan.id && e.type === 'deadline' ? { ...e, at: a.plan.deadline, title: a.plan.short } : e)),
      };
    case 'restorePlan':
      if (s.plans.some((p) => p.id === a.plan.id)) return s;
      return { ...s, plans: [...s.plans, a.plan], events: [...s.events, ...a.events.filter((e) => !s.events.some((x) => x.id === e.id))] };
    case 'welcome':
      return { ...s, welcomed: true };
    case 'notifSeen':
      return { ...s, notifSeen: true };
    case 'addDoc': {
      const now = Date.now();
      const existing = a.id ? s.docs.find((d) => d.id === a.id) : undefined;
      if (existing) {
        return {
          ...s,
          docs: s.docs.map((d) => (d.id === a.id ? { ...d, format: a.format, fileName: a.fileName, addedAt: now, hasFile: a.hasFile } : d)),
        };
      }
      return {
        ...s,
        docs: [...s.docs, { id: a.newId ?? uid(), kind: 'other', title: a.title || a.fileName, format: a.format, fileName: a.fileName, addedAt: now, hasFile: a.hasFile }],
      };
    }
    case 'removeDoc': {
      const doc = s.docs.find((d) => d.id === a.id);
      if (!doc) return s;
      // seeded slots stay as "missing"; papers the user added are removed entirely
      if (doc.kind === 'other') return { ...s, docs: s.docs.filter((d) => d.id !== a.id) };
      return { ...s, docs: s.docs.map((d) => (d.id === a.id ? { ...d, addedAt: undefined, fileName: undefined, hasFile: undefined, expiresAt: undefined } : d)) };
    }
    case 'setDocExpiry':
      return { ...s, docs: s.docs.map((d) => (d.id === a.id ? { ...d, expiresAt: a.at } : d)) };
    case 'completeStep':
      return {
        ...s,
        plans: s.plans.map((p) =>
          p.id !== a.planId ? p : { ...p, steps: p.steps.map((st) => (st.id === a.stepId ? { ...st, doneAt: Date.now() } : st)) },
        ),
      };
    case 'toggleReminders':
      return { ...s, plans: s.plans.map((p) => (p.id === a.planId ? { ...p, reminders: !p.reminders } : p)) };
    case 'toggleDonor':
      return { ...s, donor: { ...s.donor, active: !s.donor.active } };
    case 'togglePrep':
      return { ...s, hospitalPrep: s.hospitalPrep.map((i) => (i.id === a.id ? { ...i, done: !i.done } : i)) };
    case 'addEvent':
      return { ...s, events: [...s.events, a.event] };
    case 'removeEvent':
      return { ...s, events: s.events.filter((e) => e.id !== a.id) };
    case 'updateContact':
      return {
        ...s,
        contacts: s.contacts.map((c) =>
          c.id === a.id ? { ...c, name: a.name || c.name, phone: a.phone || undefined, initial: initialOf(a.name || c.name) } : c,
        ),
      };
    case 'chat':
      return { ...s, chat: [...s.chat, a.msg].slice(-30) };
    case 'bloodNeed':
      return { ...s, bloodNeed: { group: a.group, quote: a.quote }, bloodRequest: undefined };
    case 'bloodRequest':
      return { ...s, bloodRequest: { group: s.bloodNeed.group, sentAt: Date.now(), to: a.to } };
    case 'cancelBlood':
      return { ...s, bloodRequest: undefined };
    case 'reset':
      return { ...seed(), welcomed: true };
    default:
      return s;
  }
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as State;
      const lists = [parsed?.plans, parsed?.docs, parsed?.events, parsed?.contacts, parsed?.hospitalPrep, parsed?.chat];
      // the app's own sample text is refreshed, so wording changes reach saved data too
      if (parsed?.v === VERSION && parsed.profile && lists.every(Array.isArray)) return relocalize(parsed);
    }
  } catch {
    /* corrupted or blocked storage → start fresh */
  }
  return setupState();
}

const Ctx = createContext<{ state: State; dispatch: Dispatch<Action> } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* private mode: keep working in memory */
    }
  }, [state]);
  return <Ctx.Provider value={{ state, dispatch }}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}

/** Wall clock that ticks every 30s, so countdowns and greetings stay current. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export { uid };
