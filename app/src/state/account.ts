import { tr } from '../lib/i18n';
import type { Mode, Profile, State } from './types';

/** The name to show, with a friendly stand-in for a guest. */
export const displayName = (p: Profile): string => p.name.trim() || tr('অতিথি', 'Guest');

export interface ProfileItem {
  id: 'name' | 'blood' | 'contact' | 'area';
  done: boolean;
  label: string;
  why: string;
}

/** What makes a profile useful in an emergency, in order of importance. */
export function profileItems(s: State): ProfileItem[] {
  return [
    {
      id: 'name',
      done: !!s.profile.name.trim(),
      label: tr('আপনার নাম', 'Your name'),
      why: tr('Medical ID আর রিমাইন্ডারে', 'For your Medical ID and reminders'),
    },
    {
      id: 'blood',
      done: !!s.profile.blood,
      label: tr('রক্তের গ্রুপ', 'Blood group'),
      why: tr('বিপদে ডাক্তারের প্রথম প্রশ্ন', "A doctor's first question in an emergency"),
    },
    {
      id: 'contact',
      done: s.contacts.some((c) => !c.fixed && (c.phone || c.masked)),
      label: tr('একজন জরুরি যোগাযোগ', 'An emergency contact'),
      why: tr('SOS থেকে এক ট্যাপে কল', 'One tap to call from SOS'),
    },
    {
      id: 'area',
      done: !!s.profile.area.trim(),
      label: tr('আপনার এলাকা', 'Your area'),
      why: tr('কাছের হাসপাতাল আর রক্তদাতা খুঁজতে', 'To find hospitals and donors nearby'),
    },
  ];
}

/** 0–100: how much of the emergency profile is filled in. */
export function profileScore(s: State): number {
  const items = profileItems(s);
  return Math.round((items.filter((i) => i.done).length / items.length) * 100);
}

export function modeLabel(mode: Mode): string {
  switch (mode) {
    case 'guest':
      return tr('অতিথি', 'Guest');
    case 'demo':
      return tr('ডেমো', 'Demo');
    default:
      return tr('ব্যক্তিগত', 'Personal');
  }
}
