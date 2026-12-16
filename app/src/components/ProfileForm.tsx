import { useState } from 'react';
import { tr } from '../lib/i18n';
import { Icon } from './Icon';

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export interface ProfileDraft {
  name: string;
  area: string;
  blood: string;
  allergies: string;
  conditions: string;
}
export interface ContactDraft {
  name: string;
  relation: string;
  phone: string;
}

export const splitList = (s: string) =>
  s
    .split(/[,،;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

/** Name + area. */
export function AboutFields({ d, set }: { d: ProfileDraft; set: (p: Partial<ProfileDraft>) => void }) {
  return (
    <>
      <label className="field">
        <span>{tr('আপনার নাম', 'Your name')}</span>
        <input
          className="input"
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={tr('যেমন: রিমা আক্তার', 'e.g. Rima Akter')}
          autoComplete="name"
          data-autofocus
        />
      </label>
      <label className="field">
        <span>{tr('এলাকা', 'Area')}</span>
        <input
          className="input"
          value={d.area}
          onChange={(e) => set({ area: e.target.value })}
          placeholder={tr('যেমন: মিরপুর ১০, ঢাকা', 'e.g. Mirpur 10, Dhaka')}
          autoComplete="address-level2"
        />
        <small className="field-hint">{tr('কাছের হাসপাতাল আর রক্তদাতা খুঁজতে কাজে লাগে।', 'Used to find hospitals and donors near you.')}</small>
      </label>
    </>
  );
}

/** Blood group, allergies, conditions. */
export function HealthFields({ d, set }: { d: ProfileDraft; set: (p: Partial<ProfileDraft>) => void }) {
  return (
    <>
      <div className="field">
        <span>{tr('রক্তের গ্রুপ', 'Blood group')}</span>
        <div className="groups compact" role="radiogroup" aria-label={tr('রক্তের গ্রুপ', 'Blood group')}>
          {BLOOD_GROUPS.map((g) => (
            <button
              type="button"
              key={g}
              role="radio"
              aria-checked={d.blood === g}
              className={`group-btn press${d.blood === g ? ' on' : ''}`}
              onClick={() => set({ blood: d.blood === g ? '' : g })}
            >
              {g}
            </button>
          ))}
        </div>
        <small className="field-hint">{tr('জানা না থাকলে ফাঁকা রাখুন, পরে দিতে পারবেন।', 'Not sure? Leave it empty and add it later.')}</small>
      </div>
      <label className="field">
        <span>{tr('অ্যালার্জি', 'Allergies')}</span>
        <input
          className="input"
          value={d.allergies}
          onChange={(e) => set({ allergies: e.target.value })}
          placeholder={tr('যেমন: Penicillin, চিংড়ি', 'e.g. Penicillin, shrimp')}
        />
      </label>
      <label className="field">
        <span>{tr('দীর্ঘমেয়াদি রোগ', 'Long-term conditions')}</span>
        <input
          className="input"
          value={d.conditions}
          onChange={(e) => set({ conditions: e.target.value })}
          placeholder={tr('যেমন: অ্যাজমা, ডায়াবেটিস', 'e.g. Asthma, diabetes')}
        />
        <small className="field-hint">{tr('কমা দিয়ে আলাদা করুন। Medical ID-তে দেখাবে।', 'Separate with commas. Shown on your Medical ID.')}</small>
      </label>
    </>
  );
}

/** Up to four people to call in an emergency. */
export function ContactsFields({ list, set }: { list: ContactDraft[]; set: (l: ContactDraft[]) => void }) {
  const upd = (i: number, p: Partial<ContactDraft>) => set(list.map((c, n) => (n === i ? { ...c, ...p } : c)));
  return (
    <div className="col" style={{ gap: 12 }}>
      {list.map((c, i) => (
        <fieldset key={i} className="glass contact-edit">
          <legend className="sr-only">{tr(`যোগাযোগ ${i + 1}`, `Contact ${i + 1}`)}</legend>
          <div className="row" style={{ gap: 10 }}>
            <label className="field grow">
              <span>{tr('নাম', 'Name')}</span>
              <input className="input" value={c.name} onChange={(e) => upd(i, { name: e.target.value })} placeholder={tr('যেমন: আম্মু', 'e.g. Mum')} />
            </label>
            <label className="field grow">
              <span>{tr('সম্পর্ক', 'Relation')}</span>
              <input className="input" value={c.relation} onChange={(e) => upd(i, { relation: e.target.value })} placeholder={tr('যেমন: মা', 'e.g. Mother')} />
            </label>
          </div>
          <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
            <label className="field grow">
              <span>{tr('মোবাইল নম্বর', 'Mobile number')}</span>
              <input
                className="input"
                type="tel"
                inputMode="tel"
                value={c.phone}
                onChange={(e) => upd(i, { phone: e.target.value })}
                placeholder="01XXXXXXXXX"
              />
            </label>
            {list.length > 1 && (
              <button type="button" className="ib" aria-label={tr('এই যোগাযোগ সরান', 'Remove this contact')} onClick={() => set(list.filter((_, n) => n !== i))}>
                <Icon name="trash" size={19} />
              </button>
            )}
          </div>
        </fieldset>
      ))}
      {list.length < 4 && (
        <button type="button" className="btn bg" onClick={() => set([...list, { name: '', relation: '', phone: '' }])}>
          <Icon name="plus" stroke={2.5} /> {tr('আরেকজন যোগ করুন', 'Add another person')}
        </button>
      )}
    </div>
  );
}

export function useProfileDraft(init: ProfileDraft) {
  const [d, setD] = useState(init);
  return [d, (p: Partial<ProfileDraft>) => setD((x) => ({ ...x, ...p })), setD] as const;
}
