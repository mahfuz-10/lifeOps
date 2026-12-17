import { useStore } from '../state/store';
import type { Contact, State } from '../state/types';
import { bn } from '../lib/bn';
import { tr } from '../lib/i18n';
import { Icon } from './Icon';
import { QR } from './QR';
import { Sheet } from './Sheet';
import { openProfile } from './Settings';

/** "০১৭১১-•••৮২" — what we show for a contact's number. */
export function maskedPhone(c: Contact): string {
  if (c.phone) {
    const p = c.phone.replace(/\D/g, '');
    if (p.length >= 7) return bn(`${p.slice(0, 5)}-•••${p.slice(-2)}`);
    return bn(p);
  }
  return c.masked ?? tr('নম্বর নেই', 'No number');
}

export function medicalText(s: State): string {
  const fam = s.contacts.filter((c) => !c.fixed);
  return [
    'LifeOps Medical ID',
    // bilingual labels: whoever scans it can read it
    `Name / নাম: ${s.profile.name}`,
    `Blood group / রক্তের গ্রুপ: ${s.profile.blood || '-'}`,
    `Allergies / অ্যালার্জি: ${s.profile.allergies.join(', ') || 'None'}`,
    `Conditions / রোগ: ${s.profile.conditions.join(', ') || 'None'}`,
    `Emergency contacts / জরুরি যোগাযোগ: ${fam.map((c) => `${c.name} (${c.relation}) ${c.phone ?? c.masked ?? ''}`).join('; ') || '-'}`,
    `Area / এলাকা: ${s.profile.area || '-'}`,
  ].join('\n');
}

/** The holographic Medical ID card (vault). */
export function MedicalIdCard({ onOpen }: { onOpen: () => void }) {
  const { state } = useStore();
  const fam = state.contacts.filter((c) => !c.fixed);
  return (
    <button className="holo medid press" onClick={onOpen}>
      <span className="sr-only">{tr('বড় করে দেখুন: ', 'Open full size: ')}</span>
      <span className="in" style={{ display: 'block', padding: 16 }}>
        <span className="row between">
          <span className="tag ti">
            <Icon name="qr" /> Medical ID
          </span>
          <span className="sm mut">{tr('অফলাইনেও দেখা যায়', 'Works offline')}</span>
        </span>
        <span className="row" style={{ gap: 16, marginTop: 14 }}>
          <QR text={medicalText(state)} size={92} label={tr('Medical ID QR কোড', 'Medical ID QR code')} />
          <span className="col" style={{ minWidth: 0 }}>
            <span className="row" style={{ alignItems: 'baseline', gap: 8 }}>
              <span className="gradE blood">{state.profile.blood || '?'}</span>
              <span className="sm mut">{tr('রক্তের গ্রুপ', 'Blood group')}</span>
            </span>
            <span className="row" style={{ gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
              {state.profile.allergies.map((a) => (
                <span key={a} className="tag ts">
                  {tr(`${a}-এ অ্যালার্জি`, `Allergic to ${a}`)}
                </span>
              ))}
              {state.profile.conditions.map((c) => (
                <span key={c} className="tag tn">
                  {c}
                </span>
              ))}
            </span>
          </span>
        </span>
        <span className="dv" style={{ display: 'block', margin: '14px 0 10px' }} />
        <span className="row between sm" style={{ gap: 8 }}>
          {fam.slice(0, 2).map((c) => (
            <span key={c.id}>
              <span className="mut">{c.name}</span> · {maskedPhone(c)}
            </span>
          ))}
        </span>
      </span>
    </button>
  );
}

/** Full-size Medical ID for showing to a doctor or first responder. */
export function MedicalIdSheet({ open, onClose, tone }: { open: boolean; onClose: () => void; tone?: 'crisis' }) {
  const { state } = useStore();
  const fam = state.contacts.filter((c) => !c.fixed);
  return (
    <Sheet open={open} onClose={onClose} title="Medical ID" tone={tone}>
      <div className="medid-big">
        <QR text={medicalText(state)} size={208} label={tr('Medical ID QR কোড, ফোনের ক্যামেরা দিয়ে স্ক্যান করুন', 'Medical ID QR code. Scan it with a phone camera')} />
        <div className="col" style={{ alignItems: 'center', gap: 2 }}>
          <span className="gradE" style={{ fontSize: 56, fontWeight: 800, lineHeight: 1 }}>
            {state.profile.blood || '?'}
          </span>
          <span className="sm mut">
            {tr('রক্তের গ্রুপ', 'Blood group')}
            {state.profile.name ? ` · ${state.profile.name}` : ''}
          </span>
        </div>
      </div>
      <div className="glass" style={{ padding: '3px 0' }}>
        <div className="li">
          <span className="sq ss">
            <Icon name="info" />
          </span>
          <div className="grow">
            <div className="t1">
              {tr('অ্যালার্জি', 'Allergies')}: {state.profile.allergies.join(', ') || tr('নেই', 'None')}
            </div>
            <div className="t2">
              {tr('রোগ', 'Conditions')}: {state.profile.conditions.join(', ') || tr('নেই', 'None')}
            </div>
          </div>
        </div>
        {fam.map((c) => (
          <div key={c.id}>
            <div className="dv" />
            <div className="li">
              <span className={`avatar-sm ${c.tone}`}>{c.initial}</span>
              <div className="grow">
                <div className="t1">
                  {c.name} · {c.relation}
                </div>
                <div className="t2">{maskedPhone(c)}</div>
              </div>
              {c.phone && (
                <a className="ib sm" href={`tel:${c.phone}`} aria-label={tr(`${c.name}-কে কল করুন`, `Call ${c.name}`)}>
                  <Icon name="phone" size={18} />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>
      <p className="sm mut" style={{ lineHeight: 1.5 }}>
        {tr(
          'ডাক্তার বা উদ্ধারকারী ফোনের ক্যামেরা দিয়ে QR স্ক্যান করলেই এই তথ্যগুলো দেখতে পাবেন। ইন্টারনেট লাগে না।',
          'A doctor or first responder can scan the QR code with any phone camera to see these details. No internet needed.',
        )}
      </p>
      <button
        className="btn bg"
        onClick={() => {
          onClose();
          setTimeout(openProfile, 120);
        }}
      >
        <Icon name="edit" size={18} /> {tr('তথ্য বদলান', 'Edit details')}
      </button>
    </Sheet>
  );
}
