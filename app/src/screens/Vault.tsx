import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { Icon, type IconName } from '../components/Icon';
import { MedicalIdCard, MedicalIdSheet } from '../components/MedicalId';
import { Sheet } from '../components/Sheet';
import { PageTip, openTour } from '../components/Guide';
import { openProfile, openSettings } from '../components/Settings';
import { AvatarFace, openAccount } from '../components/Account';
import { displayName } from '../state/account';
import { useToast } from '../components/Toast';
import { SectionHead, Switch } from '../components/bits';
import { addDays, bn, dayMonth, monthName } from '../lib/bn';
import { openFile } from '../lib/files';
import { resolvedTheme, tr, usePrefs } from '../lib/i18n';
import { useAttach, useRemoveDoc } from '../state/attach';
import { expiryOf } from '../lib/expiry';
import { addToCalendar } from '../lib/remind';
import { useNow, useStore } from '../state/store';
import type { DocKind, State, VaultDoc } from '../state/types';
import { cloudConfigured } from '../lib/cloud';

const KIND_ICON: Record<DocKind, IconName> = {
  nid: 'idcard',
  ssc: 'file',
  hsc: 'file',
  photo: 'camera',
  prescription: 'pulse',
  receipt: 'taka',
  other: 'file',
};
const DONATION_GAP_DAYS = 120;

/** Where a paper is used, so the vault can say why it matters. */
function usedFor(doc: VaultDoc, s: State): string[] {
  const out: string[] = [];
  for (const p of s.plans) {
    const step = p.steps.find((st) => st.docs?.includes(doc.id));
    if (step) out.push(`${p.short} · ${step.title}`);
  }
  for (const e of s.events) if (e.needsDoc === doc.id) out.push(e.title);
  if (doc.kind === 'nid') out.push(tr('পাসপোর্ট, ব্যাংক, সিম নিবন্ধন', 'Passport, bank, SIM registration'));
  if (doc.kind === 'prescription' && s.mode === 'demo') out.push(tr('আম্মুর হাসপাতাল appointment', "Mum's hospital appointment"));
  if (doc.kind === 'receipt') out.push(`${s.plans[0]?.short ?? tr('আবেদন', 'Application')} · ${tr('ফি জমার প্রমাণ', 'proof of payment')}`);
  return out;
}

export default function Vault() {
  const { state, dispatch } = useStore();
  const now = useNow();
  const toast = useToast();
  const prefs = usePrefs();
  const location = useLocation();
  const attach = useAttach();
  const donorRef = useRef<HTMLElement>(null);
  const [medOpen, setMedOpen] = useState(false);
  const [docOpen, setDocOpen] = useState<VaultDoc | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [donatedOpen, setDonatedOpen] = useState(false);

  useEffect(() => {
    if (location.hash !== '#donor') return;
    const t = setTimeout(() => donorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 380);
    return () => clearTimeout(t);
  }, [location.hash]);

  const have = state.docs.filter((d) => d.addedAt).length;
  const pairs: VaultDoc[][] = [];
  for (let i = 0; i < state.docs.length; i += 2) pairs.push(state.docs.slice(i, i + 2));

  const last = state.donor.lastDonated;
  const next = last ? addDays(last, DONATION_GAP_DAYS).getTime() : 0;
  const canNow = next <= now;
  const dark = resolvedTheme(prefs.theme) === 'dark';

  return (
    <div className="screen has-nav" data-screen="vault">
      <div className="wrap">
        <h1 className="sr-only">{tr('ভল্ট', 'Vault')}</h1>
        <header className="row between">
          <button className="row press vault-me" style={{ gap: 12, minWidth: 0 }} onClick={openAccount}>
            <span className="sr-only">{tr('অ্যাকাউন্ট: ', 'Account: ')}</span>
            <span className="avatar lg">
              <AvatarFace profile={state.profile} size={24} />
            </span>
            <span style={{ minWidth: 0, textAlign: 'left' }}>
              <span style={{ fontSize: 19, fontWeight: 700, display: 'block' }}>{displayName(state.profile)}</span>
              <span className="t2" style={{ display: 'block' }}>
                {state.profile.area || tr('এলাকা যোগ করুন', 'Add your area')}
              </span>
            </span>
          </button>
          <div className="row" style={{ gap: 6 }}>
            <button
              className="ib"
              aria-label={dark ? tr('লাইট মোড', 'Light mode') : tr('ডার্ক মোড', 'Dark mode')}
              title={dark ? tr('লাইট মোড', 'Light mode') : tr('ডার্ক মোড', 'Dark mode')}
              onClick={() => prefs.setTheme(dark ? 'light' : 'dark')}
            >
              <Icon name={dark ? 'sun' : 'moon'} />
            </button>
            <button
              className="ib lang-btn"
              aria-label={tr('EN, switch to English', 'বাং, বাংলায় দেখুন')}
              onClick={() => prefs.setLang(prefs.lang === 'bn' ? 'en' : 'bn')}
              lang={prefs.lang === 'bn' ? 'en' : 'bn'}
            >
              {prefs.lang === 'bn' ? 'EN' : 'বাং'}
            </button>
            <button className="ib" aria-label={tr('সেটিংস', 'Settings')} onClick={openSettings}>
              <Icon name="settings" />
            </button>
          </div>
        </header>

        <PageTip
          id="vault"
          icon="lock"
          tone="si"
          title={tr('ভল্ট: আপনার কাগজপত্র', 'Vault: your documents')}
          points={[
            { icon: 'plus', text: tr('হলুদ ড্যাশ দেওয়া বক্স = কাগজটা এখনো নেই', 'Dashed yellow box = paper still missing') },
            { icon: 'qr', text: tr('Medical ID বিপদে ডাক্তার বা উদ্ধারকারীকে দেখান', 'Show your Medical ID to a doctor or rescuer in an emergency') },
            { icon: 'drop', text: tr('রক্তদাতা চালু থাকলে কাছের কেউ খুঁজে পাবে', 'With donor mode on, people nearby can find you') },
          ]}
        >
          {tr(
            'কাগজ একবার রাখলেই হলো। ফাইলগুলো এই ফোনেই থাকে। কোন আবেদনে কোনটা লাগবে, app নিজেই মিলিয়ে নেবে।',
            'Add a paper once and you are done. Files stay on this phone, and LifeOps matches them to every application that needs them.',
          )}
        </PageTip>
        <div className="split rev vault-split">
          <div className="col-b sticky">
            <MedicalIdCard onOpen={() => setMedOpen(true)} />
            <section ref={donorRef} className="glass donor m-late" aria-labelledby="donor-h">
              <div className="row between" style={{ gap: 10 }}>
                <div className="row" style={{ gap: 12 }}>
                  <span className="sq se">
                    <Icon name="drop" />
                  </span>
                  <div>
                    <div className="t1" id="donor-h">
                      {state.donor.active ? tr('রক্তদাতা হিসেবে আছি', "I'm a blood donor") : tr('রক্তদাতা হিসেবে নেই', 'Not a blood donor')}
                    </div>
                    <div className="t2">
                      {!state.donor.active
                        ? tr('চালু করলে কাছের মানুষ দরকারে আপনাকে খুঁজে পাবে', 'Turn on so people nearby can find you when they need blood')
                        : canNow
                          ? tr('এখন রক্ত দিতে পারবেন', 'You can donate now')
                          : tr(`${dayMonth(next)} থেকে আবার দিতে পারবেন`, `You can donate again from ${dayMonth(next)}`)}
                    </div>
                  </div>
                </div>
                <Switch
                  tone="ember"
                  on={state.donor.active}
                  label={tr('রক্তদাতা হিসেবে থাকুন', 'Be a blood donor')}
                  onToggle={() => {
                    if (!state.donor.active && !state.profile.blood) {
                      toast(tr('আগে রক্তের গ্রুপ যোগ করুন', 'Add your blood group first'), 'warn');
                      openProfile();
                      return;
                    }
                    dispatch({ type: 'toggleDonor' });
                    if (cloudConfigured) {
                      const next: State = { ...state, donor: { ...state.donor, active: !state.donor.active } };
                      void import('../lib/donorClient').then(async (dc) => {
                        if (next.donor.active && !(await dc.placeDonor(state.profile.area))) {
                          toast(tr('লোকেশনের অনুমতি দিন বা প্রোফাইলে এলাকা লিখুন, তাহলে কাছের অনুরোধ আপনার কাছে আসবে', 'Allow location or add your area to the profile, so requests nearby can reach you'), 'warn');
                        }
                        await dc.syncDonor(next).catch(() => undefined);
                      });
                    }
                    toast(
                      state.donor.active ? tr('রক্তদাতার তালিকা থেকে সরানো হলো', 'Removed from the donor list') : tr('রক্তদাতা হিসেবে যুক্ত হলেন', "You're now listed as a donor"),
                      state.donor.active ? 'info' : 'ok',
                    );
                  }}
                />
              </div>
              <div className="dv" style={{ margin: '14px 0' }} />
              <div className="row" style={{ gap: 10 }}>
                <button className="donor-cell press" onClick={() => setDonatedOpen(true)}>
                  <span className="sm mut" style={{ display: 'block' }}>
                    {tr('শেষ দিয়েছেন', 'Last donated')}
                  </span>
                  <span style={{ fontSize: 17, fontWeight: 700, display: 'block' }}>
                    {last ? dayMonth(last) : tr('যোগ করুন', 'Add date')} <Icon name="edit" size={13} className="mut" />
                  </span>
                </button>
                <div style={{ flex: 1 }}>
                  <div className="sm mut">{tr('আবার পারবেন', 'Next possible')}</div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--jade-ink)' }}>{canNow ? tr('এখনই', 'Now') : dayMonth(next)}</div>
                </div>
              </div>
              <div className="sm mut" style={{ marginTop: 10, lineHeight: 1.45 }}>
                {tr(
                  'আপনার ঠিকানা বা নম্বর কেউ দেখবে না। শুধু এলাকা আর আনুমানিক দূরত্ব দেখানো হবে।',
                  'Nobody sees your address or number, only your area and a rough distance.',
                )}
              </div>
            </section>
          </div>
          <div className="col-a">
            <div className="sec">
              <h2>
                {tr('কাগজপত্র', 'Documents')} · {bn(have)}/{bn(state.docs.length)}
              </h2>
              <button className="link" style={{ color: 'var(--jade-ink)', fontWeight: 600, fontSize: 14 }} onClick={() => setAddOpen(true)}>
                + {tr('যোগ করুন', 'Add')}
              </button>
            </div>
            {state.docs.length === 0 && (
              <button className="dashed press" onClick={() => setAddOpen(true)}>
                <span className="sq sw">
                  <Icon name="plus" stroke={2.5} />
                </span>
                <span>
                  <span className="t1" style={{ display: 'block' }}>
                    {tr('প্রথম কাগজটা রাখুন', 'Add your first paper')}
                  </span>
                  <span className="t2" style={{ display: 'block' }}>
                    {tr('NID, সার্টিফিকেট, ছবি বা রসিদ', 'ID, certificate, photo or receipt')}
                  </span>
                </span>
              </button>
            )}
            <div className="col grid-rows g3" style={{ gap: 10 }}>
              {pairs.map((row, i) => (
                <div key={i} className="row grid-row" style={{ gap: 10, alignItems: 'stretch' }}>
                  {row.map((d) => {
                    const exp = expiryOf(d, now);
                    const flag = exp && exp.tone !== 'ok';
                    return d.addedAt ? (
                      <button key={d.id} className={`glass doc press${flag ? ' exp-' + exp.tone : ''}`} onClick={() => setDocOpen(d)}>
                        <span className="row between">
                          <span className="sq md sj">
                            <Icon name={KIND_ICON[d.kind]} />
                          </span>
                          {flag ? (
                            <span className="exp-chip">{exp.label}</span>
                          ) : (
                            <span style={{ color: 'var(--jade-ink)', display: 'flex' }} aria-hidden="true">
                              <Icon name="check" size={16} stroke={3} />
                            </span>
                          )}
                        </span>
                        <span>
                          <span className="doc-t">{d.title}</span>
                          <span className="t2" style={{ display: 'block' }}>
                            {exp ? exp.line : `${d.format} · ${monthName(d.addedAt)}`}
                          </span>
                        </span>
                      </button>
                    ) : (
                      <button
                        key={d.id}
                        className="doc missing press"
                        onClick={() => attach({ slot: { id: d.id, title: d.title } })}
                      >
                        <span className="row between">
                          <span className="sq md ss">
                            <Icon name="plus" size={19} stroke={2.5} />
                          </span>
                          <span className="tag ts" style={{ height: 22 }}>
                            {tr('নেই', 'Missing')}
                          </span>
                        </span>
                        <span>
                          <span className="doc-t" style={{ color: 'var(--saffron-ink)' }}>
                            {d.title}
                          </span>
                          <span className="t2" style={{ display: 'block' }}>
                            {d.neededFor ? tr(`লাগবে: ${d.neededFor}`, `Needed for: ${d.neededFor}`) : tr('যোগ করুন', 'Tap to add')}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                  {row.length === 1 && <span className="filler" style={{ flex: 1 }} />}
                </div>
              ))}
            </div>
            <div className="row sm mut" style={{ gap: 6, marginTop: -6 }}>
              <Icon name="lock" size={16} /> {tr('শুধু আপনি দেখতে পারবেন · ফাইল এই ডিভাইসেই থাকে', 'Only you can see these · files stay on this device')}
            </div>

            <button className="reset-link m-later" onClick={openTour}>
              <Icon name="info" size={16} /> {tr('LifeOps কীভাবে চলে', 'How LifeOps works')}
            </button>
            <button className="reset-link m-later" onClick={openSettings}>
              <Icon name="settings" size={16} /> {tr('সেটিংস: ভাষা, থিম, রিমাইন্ডার, ডেটা', 'Settings: language, theme, reminders, data')}
            </button>
          </div>
        </div>
      </div>

      <MedicalIdSheet open={medOpen} onClose={() => setMedOpen(false)} />
      <DocSheet doc={docOpen} onClose={() => setDocOpen(null)} />
      <AddDocSheet open={addOpen} onClose={() => setAddOpen(false)} />
      <DonatedSheet open={donatedOpen} onClose={() => setDonatedOpen(false)} />
    </div>
  );
}

function DocSheet({ doc, onClose }: { doc: VaultDoc | null; onClose: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const attach = useAttach();
  const removeDoc = useRemoveDoc();
  const [last, setLast] = useState(doc);
  if (doc && doc !== last) setLast(doc);
  const shown = doc ?? last;
  const d = (shown && state.docs.find((x) => x.id === shown.id)) ?? shown;
  if (!d) return null;
  const uses = usedFor(d, state);
  return (
    <Sheet open={!!doc} onClose={onClose} title={d.title}>
      <div className="glass li" style={{ padding: '14px 16px' }}>
        <span className="sq sj">
          <Icon name={KIND_ICON[d.kind]} />
        </span>
        <div className="grow">
          <div className="t1" style={{ overflowWrap: 'anywhere' }}>
            {d.fileName ?? `${d.title}.${(d.format ?? 'pdf').toLowerCase()}`}
          </div>
          <div className="t2">
            {d.format} · {tr('যোগ হয়েছে', 'added')} {d.addedAt ? dayMonth(d.addedAt) : ''}
          </div>
        </div>
      </div>
      {d.hasFile ? (
        <button
          className="btn bp"
          onClick={async () => {
            const ok = await openFile(d.id);
            if (!ok) toast(tr('ফাইলটা এই ডিভাইসে পাওয়া যায়নি', 'The file is not on this device'), 'warn');
          }}
        >
          <Icon name="eye" size={20} /> {tr('ফাইল খুলুন', 'Open file')}
        </button>
      ) : (
        <p className="sm mut" style={{ lineHeight: 1.5 }}>
          {state.mode === 'demo'
            ? tr('এটা ডেমোর নমুনা কাগজ, আসল ফাইল নেই। "বদলান" চেপে নিজের ফাইল দিন।', 'This is a sample paper with no real file. Tap "Replace" to add your own.')
            : tr('ফাইলটা এই ডিভাইসে রাখা নেই। "বদলান" চেপে আবার দিন।', 'The file is not stored on this device. Tap "Replace" to add it again.')}
        </p>
      )}
      {d.addedAt && <ExpiryEditor doc={d} />}
      {uses.length > 0 && (
        <div>
          <div className="sm mut" style={{ marginBottom: 8, fontWeight: 600 }}>
            {tr('যেখানে লাগবে', 'Used for')}
          </div>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {uses.map((u) => (
              <span key={u} className="tag tj">
                {u}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="row" style={{ gap: 10 }}>
        <button
          className="btn bg"
          style={{ flex: 1 }}
          onClick={async () => {
            if (await attach({ slot: { id: d.id, title: d.title } })) onClose();
          }}
        >
          <Icon name="upload" size={20} /> {tr('বদলান', 'Replace')}
        </button>
        <button
          className="btn bg"
          style={{ flex: 1, color: 'var(--ember-ink)' }}
          onClick={async () => {
            await removeDoc(d.id);
            toast(tr(`${d.title} মুছে ফেলা হলো`, `${d.title} deleted`), 'info');
            onClose();
          }}
        >
          <Icon name="trash" size={20} /> {tr('মুছুন', 'Delete')}
        </button>
      </div>
    </Sheet>
  );
}

function ExpiryEditor({ doc }: { doc: VaultDoc }) {
  const { dispatch } = useStore();
  const now = useNow();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState('');
  const exp = expiryOf(doc, now);

  const start = () => {
    setDate(doc.expiresAt ? isoDate(doc.expiresAt) : '');
    setEditing(true);
  };
  const save = () => {
    if (!date) return;
    const [y, m, dd] = date.split('-').map(Number);
    dispatch({ type: 'setDocExpiry', id: doc.id, at: new Date(y, m - 1, dd, 12).getTime() });
    setEditing(false);
    toast(tr('মেয়াদের তারিখ রাখা হলো। আগেই মনে করিয়ে দেব।', "Expiry saved. We'll remind you well before."), 'ok');
  };

  if (editing)
    return (
      <form
        className="glass exp-edit"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          <span>{tr('মেয়াদ শেষের তারিখ', 'Expiry date')}</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} required autoFocus />
        </label>
        <p className="sm mut" style={{ lineHeight: 1.45 }}>
          {tr('৯০, ৩০ আর ৭ দিন আগে আর শেষ দিনে মনে করিয়ে দেব।', 'We remind you 90, 30 and 7 days before, and on the day.')}
        </p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn bp sm" type="submit" style={{ flex: 1 }}>
            <Icon name="check" size={18} stroke={2.5} /> {tr('রাখুন', 'Save')}
          </button>
          {doc.expiresAt && (
            <button
              className="btn bg sm"
              type="button"
              onClick={() => {
                dispatch({ type: 'setDocExpiry', id: doc.id, at: undefined });
                setEditing(false);
                toast(tr('মেয়াদের তারিখ সরানো হলো', 'Expiry date removed'), 'info');
              }}
            >
              {tr('সরান', 'Remove')}
            </button>
          )}
          <button className="btn bg sm" type="button" onClick={() => setEditing(false)}>
            {tr('বাতিল', 'Cancel')}
          </button>
        </div>
      </form>
    );

  if (!exp)
    return (
      <button className="glass li press exp-row" onClick={start}>
        <span className="sq ss">
          <Icon name="bell" />
        </span>
        <span className="grow">
          <span className="t1" style={{ display: 'block' }}>
            {tr('মেয়াদের তারিখ যোগ করুন', 'Add an expiry date')}
          </span>
          <span className="t2" style={{ display: 'block' }}>
            {tr('পাসপোর্ট, লাইসেন্স বা ভিসা শেষ হওয়ার আগেই জানাব', 'For passport, licence or visa: we warn you in time')}
          </span>
        </span>
        <Icon name="plus" size={18} className="mut" />
      </button>
    );

  return (
    <div className={`glass exp-card exp-${exp.tone}`}>
      <div className="row" style={{ gap: 12 }}>
        <span className="exp-days">
          <b>{exp.days < 0 ? '!' : bn(exp.days)}</b>
          <small>{exp.days < 0 ? tr('শেষ', 'over') : tr('দিন', exp.days === 1 ? 'day' : 'days')}</small>
        </span>
        <span className="grow">
          <span className="t1" style={{ display: 'block' }}>
            {exp.label}
          </span>
          <span className="t2" style={{ display: 'block' }}>
            {exp.line}
          </span>
        </span>
      </div>
      <div className="row" style={{ gap: 8 }}>
        <button
          className="btn bg sm"
          style={{ flex: 1 }}
          onClick={() => {
            const at = doc.expiresAt!;
            addToCalendar(
              [{ id: `exp-${doc.id}`, type: 'deadline', allDay: true, at, title: tr(`মেয়াদ শেষ: ${doc.title}`, `${doc.title} expires`) }],
              'lifeops-expiry',
            );
          }}
        >
          <Icon name="calendar" size={18} /> {tr('ক্যালেন্ডারে', 'Add to calendar')}
        </button>
        <button className="btn bg sm" onClick={start}>
          <Icon name="edit" size={18} /> {tr('বদলান', 'Change')}
        </button>
      </div>
    </div>
  );
}

function AddDocSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const attach = useAttach();
  const [title, setTitle] = useState('');
  const missing = state.docs.filter((d) => !d.addedAt);

  const add = async (slot?: VaultDoc, camera = false) => {
    const name = slot ? slot.title : title.trim();
    if (!slot && !name) {
      toast(tr('কাগজের নাম লিখুন', 'Name the paper first'), 'warn');
      return;
    }
    const ok = await attach(slot ? { slot: { id: slot.id, title: slot.title }, camera } : { title: name, camera });
    if (!ok) return;
    setTitle('');
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={tr('কাগজ যোগ করুন', 'Add a paper')}>
      {missing.length > 0 && (
        <>
          <SectionHead title={tr('যেগুলো এখনো নেই', 'Still missing')} />
          <div className="glass" style={{ padding: '3px 0' }}>
            {missing.map((d, i) => (
              <div key={d.id}>
                {i > 0 && <div className="dv" />}
                <button className="li press" onClick={() => add(d)}>
                  <span className="sq ss">
                    <Icon name={KIND_ICON[d.kind]} />
                  </span>
                  <span className="grow">
                    <span className="t1" style={{ display: 'block' }}>
                      {d.title}
                    </span>
                    <span className="t2" style={{ display: 'block' }}>
                      {d.neededFor ? tr(`লাগবে: ${d.neededFor}`, `Needed for: ${d.neededFor}`) : tr('ফাইল বা ছবি দিন', 'Add a file or photo')}
                    </span>
                  </span>
                  <span className="mut">
                    <Icon name="upload" size={20} />
                  </span>
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <SectionHead title={tr('অন্য কাগজ', 'Another paper')} />
      <form
        className="col"
        style={{ gap: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <label className="field">
          <span>{tr('কাগজের নাম', 'Name of the paper')}</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr('যেমন: জন্ম নিবন্ধন সনদ', 'e.g. Birth certificate')} />
        </label>
        <div className="row" style={{ gap: 10 }}>
          <button className="btn bp" type="submit" style={{ flex: 1 }}>
            <Icon name="upload" /> {tr('ফাইল বাছুন', 'Choose file')}
          </button>
          <button className="btn bg auto" type="button" onClick={() => add(undefined, true)} aria-label={tr('ছবি তুলুন', 'Take photo')}>
            <Icon name="camera" />
          </button>
        </div>
      </form>
    </Sheet>
  );
}

const isoDate = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function DonatedSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [date, setDate] = useState(() => isoDate(state.donor.lastDonated || Date.now()));
  return (
    <Sheet open={open} onClose={onClose} title={tr('শেষ কবে রক্ত দিয়েছেন?', 'When did you last donate?')}>
      <form
        className="col"
        style={{ gap: 14 }}
        onSubmit={(e) => {
          e.preventDefault();
          const [y, m, d] = date.split('-').map(Number);
          dispatch({ type: 'setDonor', lastDonated: new Date(y, m - 1, d, 12).getTime() });
          toast(tr('তারিখ রাখা হলো', 'Date saved'), 'ok');
          onClose();
        }}
      >
        <label className="field">
          <span>{tr('তারিখ', 'Date')}</span>
          <input className="input" type="date" value={date} max={isoDate(Date.now())} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <p className="sm mut" style={{ lineHeight: 1.5 }}>
          {tr('দুইবার রক্ত দেওয়ার মাঝে অন্তত ৪ মাস বিরতি লাগে। পরের তারিখ নিজে থেকে হিসাব হবে।', 'Donations need at least 4 months in between. We work out your next date for you.')}
        </p>
        <button className="btn bp" type="submit">
          <Icon name="check" stroke={2.5} /> {tr('রাখুন', 'Save')}
        </button>
      </form>
    </Sheet>
  );
}
