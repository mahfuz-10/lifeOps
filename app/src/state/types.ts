import type { IconName } from '../components/Icon';

export type DocKind = 'nid' | 'ssc' | 'hsc' | 'photo' | 'prescription' | 'receipt' | 'other';

export interface VaultDoc {
  id: string;
  kind: DocKind;
  title: string;
  /** 'PDF' | 'JPG' | 'ছবি' | 'TrxID' … */
  format?: string;
  /** undefined → the slot exists but the paper is still missing */
  addedAt?: number;
  fileName?: string;
  /** who asks for it, shown on missing slots: "SSU, GST" */
  neededFor?: string;
  /** the file itself is kept on this device (IndexedDB) */
  hasFile?: boolean;
  /** when the paper stops being valid (passport, licence, NID…) */
  expiresAt?: number;
}

export interface PlanStep {
  id: string;
  title: string;
  /** imperative form for the home card: "নম্বরপত্র ও ছবি upload করুন" */
  doIt?: string;
  doneAt?: number;
  doneNote?: string;
  /** vault doc ids this step needs */
  docs?: string[];
  /** the step cannot start before this time (e.g. admit card release) */
  availableFrom?: number;
  pendingNote?: string;
  /** papers the step needs that have no vault slot (e.g. "Birth certificate") */
  bring?: string[];
  /** one helpful sentence from the notice */
  detail?: string;
}

export type SourceRef = { kind: 'notice'; page: number } | { kind: 'ai'; page: number };

export interface Plan {
  id: string;
  title: string;
  titleAccent: string;
  short: string;
  label: string;
  icon: IconName;
  /** where the facts were checked; absent for plans the user wrote themselves */
  source?: { site: string; checkedAt: number };
  /** the plan was read from the sample notice (source viewer + notice Q&A) */
  notice?: boolean;
  deadline: number;
  fee: number;
  feePaid: boolean;
  reminders: boolean;
  steps: PlanStep[];
  eligibility: { label: string; source: SourceRef }[];
  /** the plan was read from the user's own notice by AI */
  read?: {
    fileName: string;
    pages: number;
    at: number;
    authority?: string;
    /** who can apply, with the notice page: for the user to check, not verified */
    requirements: { label: string; page?: number }[];
    /** things the reader could not make out or the user must double-check */
    warnings: string[];
    /** the notice itself, kept on this device (IndexedDB ids), for viewing and questions */
    files?: { id: string; type: string }[];
    /** questions asked about this notice */
    chat?: { id: string; q: string; a: string; pages: number[]; found: boolean }[];
    /** a fingerprint of the notice, to spot the same notice read twice */
    hash?: string;
  };
}

export type EventType = 'deadline' | 'reminder' | 'appointment' | 'good';

export interface LifeEvent {
  id: string;
  title: string;
  at: number;
  type: EventType;
  /** no clock time shown */
  allDay?: boolean;
  note?: string;
  /** alternative wording on the home screen */
  homeTitle?: string;
  homeNote?: string;
  planId?: string;
  /** this event is the plan's deadline */
  deadlineOf?: string;
  /** the note changes once this vault doc exists */
  needsDoc?: string;
  /** in-app route for "open" */
  link?: string;
  custom?: boolean;
}

export interface Contact {
  id: string;
  name: string;
  relation: string;
  /** dialable number; absent for the sample contacts until the user adds one */
  phone?: string;
  /** what the card shows when there is no real number yet */
  masked?: string;
  initial: string;
  tone: 'rose' | 'jade' | 'iris';
  /** national hotline, not editable */
  fixed?: boolean;
}

export interface ChecklistItem {
  id: string;
  label: string;
  meta?: string;
  done: boolean;
  call?: boolean;
}

export interface ChatMsg {
  id: string;
  from: 'me' | 'ai';
  text: string;
  page?: number;
}

export interface Profile {
  name: string;
  initial: string;
  area: string;
  blood: string;
  allergies: string[];
  conditions: string[];
}

export interface BloodRequest {
  group: string;
  sentAt: number;
  to: number;
}

/** setup = first run (onboarding) · demo = sample data · own = the user's real data */
/** setup: first run · guest: using the app without details · own: personal · demo: sample data */
export type Mode = 'setup' | 'guest' | 'demo' | 'own';

export interface State {
  v: number;
  mode: Mode;
  seededAt: number;
  welcomed: boolean;
  notifSeen: boolean;
  profile: Profile;
  /** lastDonated 0 = never recorded */
  donor: { active: boolean; lastDonated: number };
  docs: VaultDoc[];
  plans: Plan[];
  events: LifeEvent[];
  contacts: Contact[];
  hospitalPrep: ChecklistItem[];
  chat: ChatMsg[];
  bloodRequest?: BloodRequest;
  /** quote is what the user said aloud; otherwise a default sentence is shown */
  bloodNeed: { group: string; quote?: string };
}
