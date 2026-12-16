import { bn, dayDiff, plural } from '../lib/bn';
import { tr } from '../lib/i18n';
import type { LifeEvent, Plan, PlanStep, State, VaultDoc } from './types';

export type StepStatus = 'done' | 'current' | 'todo';

export interface StepView extends PlanStep {
  index: number;
  status: StepStatus;
  /** the step's papers, resolved against the vault */
  papers: { doc: VaultDoc; ok: boolean }[];
}

export interface PlanView {
  plan: Plan;
  steps: StepView[];
  done: number;
  total: number;
  current?: StepView;
  /** papers the current step still needs */
  missing: VaultDoc[];
  /** the current step cannot start yet (e.g. admit card not released) */
  waiting: boolean;
  /** everything the user had to do before the deadline is done */
  applied: boolean;
  /** deadline within 3 days and not applied yet */
  urgent: boolean;
}

export function planView(plan: Plan, docs: VaultDoc[], now: number): PlanView {
  const firstOpen = plan.steps.findIndex((s) => !s.doneAt);
  const steps: StepView[] = plan.steps.map((s, i) => ({
    ...s,
    index: i,
    status: s.doneAt ? 'done' : i === firstOpen ? 'current' : 'todo',
    papers: (s.docs ?? [])
      .map((id) => docs.find((d) => d.id === id))
      .filter((d): d is VaultDoc => !!d)
      .map((doc) => ({ doc, ok: !!doc.addedAt })),
  }));
  const current = firstOpen >= 0 ? steps[firstOpen] : undefined;
  const missing = current ? current.papers.filter((p) => !p.ok).map((p) => p.doc) : [];
  const waiting = !!current?.availableFrom && current.availableFrom > now;
  // steps that must happen before the deadline: the ones without a later release date or TBA note
  const applied = plan.steps.filter((s) => !s.availableFrom && !s.pendingNote).every((s) => s.doneAt);
  const left = plan.deadline - now;
  const urgent = !applied && left > 0 && dayDiff(plan.deadline, now) <= 3;
  return {
    plan,
    steps,
    done: steps.filter((s) => s.status === 'done').length,
    total: steps.length,
    current,
    missing,
    waiting,
    applied,
    urgent,
  };
}

/** Upcoming events (today and later), soonest first. */
export function upcoming(events: LifeEvent[], now: number): LifeEvent[] {
  return events.filter((e) => dayDiff(e.at, now) >= 0).sort((a, b) => a.at - b.at);
}

/** A deadline event whose plan is already submitted is no longer a worry. */
export function eventSettled(e: LifeEvent, s: State, now: number): boolean {
  if (!e.deadlineOf) return false;
  const plan = s.plans.find((p) => p.id === e.deadlineOf);
  return !!plan && planView(plan, s.docs, now).applied;
}

export function eventNote(e: LifeEvent, s: State, now: number, where: 'home' | 'timeline'): string {
  const parts: string[] = [];
  if (e.deadlineOf) {
    const plan = s.plans.find((p) => p.id === e.deadlineOf);
    if (plan) {
      const v = planView(plan, s.docs, now);
      const left = v.total - v.done;
      return v.applied ? doneLabel(plan) : left > 0 ? tr(`${bn(left)}টা ধাপ বাকি`, `${plural(left, 'step')} left`) : '';
    }
  }
  if (e.needsDoc) {
    const doc = s.docs.find((d) => d.id === e.needsDoc);
    if (doc?.addedAt) parts.push(tr(`${doc.title} ভল্টে আছে`, `${doc.title} is in your vault`));
    else if (e.note) parts.push(e.note);
    return parts.join(' · ');
  }
  if (where === 'home' && e.homeNote) parts.push(e.homeNote);
  else if (e.note) parts.push(e.note);
  return parts.join(' · ');
}

export const EVENT_COLOR: Record<LifeEvent['type'], string> = {
  deadline: 'var(--ember)',
  reminder: 'var(--iris)',
  appointment: 'var(--sky)',
  good: 'var(--jade)',
};
export const EVENT_INK: Record<LifeEvent['type'], string> = {
  deadline: 'var(--ember-ink)',
  reminder: 'var(--iris-ink)',
  appointment: 'var(--sky-ink)',
  good: 'var(--jade-ink)',
};
/** What "finished before the deadline" means for this plan. */
export const doneLabel = (p: Plan): string => (p.notice ? tr('আবেদন জমা হয়ে গেছে', 'Application submitted') : tr('সব ধাপ শেষ', 'All steps done'));

export const eventLabel = (t: LifeEvent['type']): string =>
  ({
    deadline: tr('শেষ তারিখ', 'Deadline'),
    reminder: tr('রিমাইন্ডার', 'Reminder'),
    appointment: tr('অ্যাপয়েন্টমেন্ট', 'Appointment'),
    good: tr('ভালো খবর', 'Good news'),
  })[t];

/** The plan that needs attention first: unfinished, soonest deadline. */
export function focusPlan(s: State, now: number): Plan | undefined {
  const open = s.plans
    .map((p) => ({ p, v: planView(p, s.docs, now) }))
    .filter(({ v }) => v.done < v.total)
    .sort((a, b) => Number(a.v.applied) - Number(b.v.applied) || a.p.deadline - b.p.deadline);
  return open[0]?.p ?? s.plans[0];
}
