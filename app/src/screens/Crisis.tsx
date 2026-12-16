import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { MedicalIdSheet } from '../components/MedicalId';
import { ContactsFields, type ContactDraft } from '../components/ProfileForm';
import { tr } from '../lib/i18n';
import { initialOf } from '../state/seed';
import type { Contact } from '../state/types';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { SectionHead } from '../components/bits';
import { bn } from '../lib/bn';
import { locate, shareOrCopy, vibrate } from '../lib/device';
import { useStore } from '../state/store';

const HOLD_MS = 3000;

const needs = (): { id: string; label: string; sub: string; icon: IconName; to?: string; medical?: boolean; hot?: boolean }[] => [
  { id: 'hospital', label: tr('হাসপাতাল', 'Hospital'), sub: tr('কাছেরটা ম্যাপে', 'Nearest on the map'), icon: 'hospital', to: '/sos/map/hospital', hot: true },
  { id: 'blood', label: tr('রক্ত', 'Blood'), sub: tr('অনুরোধ ও ব্লাড ব্যাংক', 'Request and blood banks'), icon: 'drop', to: '/sos/blood' },
  { id: 'police', label: tr('পুলিশ', 'Police'), sub: tr('কাছের থানা · ৯৯৯', 'Nearest station · 999'), icon: 'shield', to: '/sos/map/police' },
  { id: 'fire', label: tr('ফায়ার', 'Fire'), sub: tr('কাছের স্টেশন · ৯৯৯', 'Nearest station · 999'), icon: 'flame', to: '/sos/map/fire' },
  { id: 'pharmacy', label: tr('ফার্মেসি', 'Pharmacy'), sub: tr('খোলা আছে কাছে', 'Open near you'), icon: 'pill', to: '/sos/map/pharmacy' },
  { id: 'medid', label: 'Medical ID', sub: 'QR', icon: 'qr', medical: true },
];

/** Press and hold for three seconds to call 999; an accidental tap does nothing. */
function HoldToCall() {
  const ring = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const started = useRef(0);
  const phase = useRef<'idle' | 'holding' | 'calling'>('idle');
  const [ui, setUi] = useState<'idle' | 'holding' | 'calling'>('idle');
  const [left, setLeft] = useState(3);

  const setP = (p: number) => ring.current?.style.setProperty('--p', String(p));

  const fire = () => {
    phase.current = 'calling';
    setUi('calling');
    vibrate([90, 60, 90]);
    window.location.href = 'tel:999';
    setTimeout(() => {
      phase.current = 'idle';
      setUi('idle');
      setP(0);
    }, 5000);
  };
  const tick = (t: number) => {
    const p = Math.min(1, (t - started.current) / HOLD_MS);
    setP(p);
    setLeft(Math.max(1, Math.ceil(3 - p * 3)));
    if (p >= 1) {
      fire();
      return;
    }
    raf.current = requestAnimationFrame(tick);
  };
  const begin = () => {
    if (phase.current !== 'idle') return;
    phase.current = 'holding';
    setUi('holding');
    setLeft(3);
    vibrate(25);
    started.current = performance.now();
    raf.current = requestAnimationFrame(tick);
  };
  const cancel = () => {
    if (phase.current !== 'holding') return;
    cancelAnimationFrame(raf.current);
    phase.current = 'idle';
    setUi('idle');
    setP(0);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  return (
    <div className={`hold ${ui}`}>
      <div className="hold-halo" aria-hidden="true" />
      <div className="hold-track" aria-hidden="true" />
      <div className="hold-ring" ref={ring} aria-hidden="true" />
      <button
        className="hold-btn"
        aria-label={tr('৯৯৯-এ কল করতে তিন সেকেন্ড চেপে ধরুন', 'Press and hold for three seconds to call 999')}
        aria-describedby="hold-help"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          begin();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            begin();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') cancel();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <span className="hold-num">{tr('৯৯৯', '999')}</span>
        <span className="hold-cap" aria-live="assertive">
          {ui === 'calling' ? tr('কল হচ্ছে…', 'Calling…') : ui === 'holding' ? tr(`ধরে রাখুন · ${bn(left)}`, `Keep holding · ${left}`) : tr('চেপে ধরুন', 'Press and hold')}
        </span>
      </button>
    </div>
  );
}

export default function Crisis() {
  const { state, dispatch } = useStore();
  const navigate = useNavigate();
  const toast = useToast();
  const [medOpen, setMedOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const family = state.contacts.filter((c) => !c.fixed);

  const exit = () => navigate(sessionStorage.getItem('lifeops.lastCalm') ?? '/');

  const sendLocation = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const pos = await locate();
      const url = `https://maps.google.com/?q=${pos.lat.toFixed(6)},${pos.lng.toFixed(6)}`;
      const r = await shareOrCopy({
        title: tr('আমার লোকেশন', 'My location'),
        text: tr('আমি এখানে আছি, দরকার হলে যোগাযোগ করো। (LifeOps)', "I'm here. Please get in touch if needed. (LifeOps)"),
        url,
      });
      if (r === 'copied') toast(tr('লোকেশনের লিংক কপি হয়েছে, পরিবারকে পাঠান', 'Location link copied. Send it to your family'), 'ok');
      else if (r === 'shared') toast(tr('লোকেশন পাঠানো হয়েছে', 'Location sent'), 'ok');
      else if (r === 'failed') toast(`${tr('লোকেশন', 'Location')}: ${url}`, 'info');
    } catch {
      toast(tr('লোকেশন পাওয়া যায়নি। ফোনের লোকেশন চালু করে অনুমতি দিন', "Couldn't get your location. Turn on location and allow access"), 'warn');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="screen" data-screen="crisis">
      <div className="wrap">
        <header className="row between">
          <div className="row" style={{ gap: 8 }}>
            <span className="live-dot" aria-hidden="true" />
            <h1 style={{ fontSize: 17, fontWeight: 700 }}>{tr('জরুরি সাহায্য', 'Emergency help')}</h1>
          </div>
          <button className="chip" style={{ height: 40 }} onClick={exit}>
            <Icon name="close" />
            {tr('বের হন', 'Exit')}
          </button>
        </header>
        <div className="split crisis-split">
        <div className="col-a">
        <div className="row" style={{ gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <span className="tag te">
            <Icon name="pin" /> {state.profile.area || tr('এলাকা দেওয়া নেই', 'Area not set')}
          </span>
          <span className="tag offline-tag">
            {tr('ইন্টারনেট ছাড়াও চলবে', 'Works without internet')}
          </span>
        </div>

        <HoldToCall />
        <div id="hold-help" className="sm mut" style={{ textAlign: 'center', marginTop: -10 }}>
          {tr('৩ সেকেন্ড চেপে রাখলে কল যাবে, ভুল করে চাপলে যাবে না', 'Hold for 3 seconds to call. A quick tap does nothing')}
        </div>

        <button className="btn bw locate m-last" onClick={sendLocation} disabled={sharing}>
          <span className="row" style={{ gap: 12 }}>
            {sharing ? <span className="spinner" /> : <Icon name="pin" />}
            <span style={{ textAlign: 'left' }}>
              <span style={{ display: 'block', fontSize: 16 }}>{sharing ? tr('লোকেশন খুঁজছি…', 'Finding your location…') : tr('পরিবারকে লোকেশন পাঠান', 'Send my location to family')}</span>
              <span className="locate-sub">
                {[family.map((c) => c.name).join(', '), tr('এখনকার লোকেশনের লিংক', 'a link to where you are now')].filter(Boolean).join(' · ')}
              </span>
            </span>
          </span>
          <span className="locate-go" aria-hidden="true">
            <Icon name="arrow" />
          </span>
        </button>
        </div>
        <div className="col-b">
        <SectionHead title={tr('কী দরকার?', 'What do you need?')} aside={tr('যেখানেই থাকুন', 'Anywhere in Bangladesh')} />
        <div className="needs">
          {needs().map((n) =>
            n.medical ? (
              <button key={n.id} className="glass need press" onClick={() => setMedOpen(true)}>
                <span className="need-ic">
                  <Icon name={n.icon} />
                </span>
                <span>
                  <span className="need-t">{n.label}</span>
                  <span className="t2" style={{ display: 'block' }}>
                    {state.profile.blood || '?'} · QR
                  </span>
                </span>
              </button>
            ) : (
              <Link key={n.id} to={n.to!} className={`glass need press${n.hot ? ' hot' : ''}`}>
                <span className="need-ic">
                  <Icon name={n.icon} />
                </span>
                <span>
                  <span className="need-t">{n.label}</span>
                  <span className="t2" style={{ display: 'block' }}>
                    {n.sub}
                  </span>
                </span>
              </Link>
            ),
          )}
        </div>

        <div className="sec">
          <h2>{tr('জরুরি যোগাযোগ', 'Emergency contacts')}</h2>
          <button className="link" style={{ color: 'var(--ember-ink)', fontWeight: 600, fontSize: 14 }} onClick={() => setEditOpen(true)}>
            {family.length ? tr('বদলান', 'Edit') : tr('যোগ করুন', 'Add')}
          </button>
        </div>
        <div className="contacts">
          {state.contacts.map((c) =>
            c.phone ? (
              <a key={c.id} href={`tel:${c.phone}`} className="glass contact press" aria-label={tr(`${c.name} (${c.relation})-কে কল করুন`, `Call ${c.name} (${c.relation})`)}>
                <span className={`avatar-sm ${c.tone}`}>{c.initial}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="contact-n">{c.name}</span>
                  <span className="t2" style={{ fontSize: 12, display: 'block' }}>
                    {c.relation}
                  </span>
                </span>
              </a>
            ) : (
              <button
                key={c.id}
                className="glass contact press"
                onClick={() => {
                  toast(tr(`${c.name}-এর আসল নম্বর আগে যোগ করুন`, `Add a real number for ${c.name} first`), 'warn');
                  setEditOpen(true);
                }}
                aria-label={tr(`${c.name} (${c.relation}), নম্বর যোগ করা হয়নি`, `${c.name} (${c.relation}), no number yet`)}
              >
                <span className={`avatar-sm ${c.tone}`}>{c.initial}</span>
                <span style={{ minWidth: 0 }}>
                  <span className="contact-n">{c.name}</span>
                  <span className="t2" style={{ fontSize: 12, display: 'block' }}>
                    {c.relation}
                  </span>
                </span>
              </button>
            ),
          )}
        </div>

        </div>
        </div>
      </div>

      <MedicalIdSheet open={medOpen} onClose={() => setMedOpen(false)} tone="crisis" />
      <ContactsSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSave={(list) => {
          dispatch({ type: 'setContacts', contacts: list });
          setEditOpen(false);
          toast(tr('জরুরি যোগাযোগ আপডেট হলো', 'Emergency contacts updated'), 'ok');
        }}
      />
    </div>
  );
}

function ContactsSheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (list: Contact[]) => void }) {
  const { state } = useStore();
  const editable = state.contacts.filter((c) => !c.fixed);
  const toDraft = (): ContactDraft[] =>
    editable.length ? editable.map((c) => ({ name: c.name, relation: c.relation, phone: c.phone ?? '' })) : [{ name: '', relation: '', phone: '' }];
  const [draft, setDraft] = useState<ContactDraft[]>(toDraft);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDraft(toDraft());
  }
  const tones: Contact['tone'][] = ['jade', 'iris', 'rose'];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(
      draft
        .filter((d) => d.name.trim() || d.phone.trim())
        .map((d, i) => {
          const old = editable[i];
          const phone = d.phone.replace(/[^\d+]/g, '');
          return {
            id: old?.id ?? `c${Date.now().toString(36)}${i}`,
            name: d.name.trim() || tr('জরুরি যোগাযোগ', 'Emergency contact'),
            relation: d.relation.trim(),
            phone: phone || undefined,
            masked: phone ? undefined : old?.masked,
            initial: initialOf(d.name || '?'),
            tone: tones[i % tones.length],
          };
        }),
    );
  };
  return (
    <Sheet open={open} onClose={onClose} title={tr('জরুরি যোগাযোগ', 'Emergency contacts')} tone="crisis">
      <form className="col" style={{ gap: 14 }} onSubmit={submit}>
        <ContactsFields list={draft} set={setDraft} />
        <p className="sm mut" style={{ lineHeight: 1.5 }}>
          {tr('নম্বরগুলো শুধু এই ফোনে থাকে। ১৬২৬৩ (স্বাস্থ্য বাতায়ন) সবসময় তালিকায় থাকবে।', 'Numbers stay on this phone only. 16263 (health helpline) is always on the list.')}
        </p>
        <button className="btn be" type="submit">
          <Icon name="check" stroke={2.5} /> {tr('রাখুন', 'Save')}
        </button>
      </form>
    </Sheet>
  );
}
