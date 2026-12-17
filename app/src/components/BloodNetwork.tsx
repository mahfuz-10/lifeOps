// The live donor network on the Find blood screen (when the cloud is set up):
// ask the willing donors nearby, see who said yes, and, for donors, answer
// requests that reached you.
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { useToast } from './Toast';
import { openCloud } from './Cloud';
import { bn, bnKm, clock } from '../lib/bn';
import { useCloudUser } from '../lib/cloud';
import { tr } from '../lib/i18n';
import {
  askDonors,
  closeRequest,
  donorInbox,
  myRequest,
  offerBlood,
  rememberPhone,
  roughPlace,
  savedPhone,
  type InboxItem,
  type MyRequest,
  type Offer,
} from '../lib/donorClient';
import { useStore } from '../state/store';

const POLL_MS = 15_000;
const local = (phone: string) => phone.replace(/^88/, '');

/** Re-runs `load` now, every 15 s while the page is visible, and on return to the app. */
function usePoll(load: () => void, on: boolean) {
  useEffect(() => {
    if (!on) return;
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    const back = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', back);
    };
  }, [load, on]);
}

export function BloodNetwork({ group }: { group: string }) {
  const user = useCloudUser();
  const { state } = useStore();
  if (user === undefined) return null;
  if (!user)
    return (
      <div className="glass li" style={{ alignItems: 'flex-start', padding: 16 }}>
        <span className="sq se">
          <Icon name="users" />
        </span>
        <div className="grow">
          <div className="t1">{tr('কাছের donor-দের কাছে অনুরোধ পাঠান', 'Ask donors near you')}</div>
          <div className="t2" style={{ lineHeight: 1.5, marginTop: 2 }}>
            {tr(
              'Sign in করলে আপনার অনুরোধ কাছের রাজি donor-দের কাছে যাবে। আপনার নাম-নম্বর কেউ দেখবে না।',
              'Sign in and your request reaches willing donors nearby. Nobody sees your name or number.',
            )}
          </div>
          <button className="btn be sm" style={{ marginTop: 12 }} onClick={openCloud}>
            <Icon name="user" size={16} /> {tr('Sign in করুন', 'Sign in')}
          </button>
        </div>
      </div>
    );
  return (
    <>
      <MyRequestCard group={group} />
      {state.donor.active ? (
        <DonorInbox />
      ) : (
        <Link to="/vault#donor" className="glass li press" style={{ padding: 14 }}>
          <span className="sq se">
            <Icon name="drop" />
          </span>
          <span className="grow t2">{tr('আপনিও donor হতে পারেন: ভল্ট থেকে চালু করুন', 'You can be a donor too: turn it on in the Vault')}</span>
          <Icon name="chevron" size={16} />
        </Link>
      )}
    </>
  );
}

/* ---------- asking ---------- */

function MyRequestCard({ group }: { group: string }) {
  const toast = useToast();
  const [mine, setMine] = useState<{ request: MyRequest | null; offers: Offer[] } | null>(null);
  const [asking, setAsking] = useState(false);
  const [closing, setClosing] = useState(false);

  const load = useCallback(() => {
    myRequest().then(setMine, () => setMine((m) => m ?? { request: null, offers: [] }));
  }, []);
  usePoll(load, true);

  if (!mine) return <div className="glass li" style={{ minHeight: 64 }} aria-busy="true" />;
  const r = mine.request;
  if (!r)
    return (
      <>
        <div className="glass li" style={{ alignItems: 'flex-start', padding: 16 }}>
          <span className="sq se">
            <Icon name="send" />
          </span>
          <div className="grow">
            <div className="t1">{tr(`কাছের ${group} donor-দের জানান`, `Tell ${group}-compatible donors nearby`)}</div>
            <div className="t2" style={{ lineHeight: 1.5, marginTop: 2 }}>
              {tr(
                '১০ কি.মি.-এর মধ্যে যারা এখন দিতে পারবেন, তাঁদের ফোনে নোটিফিকেশন যাবে। কেউ রাজি হলে তাঁর নম্বর এখানে দেখবেন।',
                'Donors within 10 km who can give now get a notification. When one says yes, you see their number here.',
              )}
            </div>
            <button className="btn be sm" style={{ marginTop: 12 }} onClick={() => setAsking(true)}>
              <Icon name="send" size={16} /> {tr('donor-দের কাছে অনুরোধ পাঠান', 'Ask donors nearby')}
            </button>
          </div>
        </div>
        <AskSheet
          open={asking}
          group={group}
          onClose={() => setAsking(false)}
          onSent={(matched) => {
            setAsking(false);
            if (matched === 0)
              toast(
                tr('এই মুহূর্তে কাছে কোনো donor নেই। অনুরোধ শেয়ার করুন আর ব্লাড ব্যাংকে কল করুন।', 'No donors nearby right now. Share the request and call a blood bank.'),
                'warn',
              );
            else toast(tr(`${bn(matched)} জন donor-এর কাছে অনুরোধ গেছে`, `Request sent to ${matched} donors`), 'ok');
            load();
          }}
        />
      </>
    );

  return (
    <section className="glass" style={{ padding: 16 }} aria-labelledby="myreq-h">
      <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
        <span className="pulse-dot" aria-hidden="true" style={{ marginTop: 6 }} />
        <div className="grow" style={{ minWidth: 0 }}>
          <h2 className="t1" id="myreq-h" style={{ margin: 0, fontSize: 'inherit' }}>
            {tr(`${bn(r.matched)} জন donor-এর কাছে অনুরোধ গেছে`, `Request sent to ${r.matched} donors`)} · {r.group}
          </h2>
          <div className="t2">
            {r.place} · {clock(r.at)}
          </div>
        </div>
      </div>
      <div role="status" aria-live="polite">
        {mine.offers.length === 0 ? (
          <p className="t2" style={{ margin: '12px 0 0', lineHeight: 1.5 }}>
            {tr('কেউ রাজি হলে এখানে নম্বর আসবে, নোটিফিকেশনও পাবেন। ততক্ষণ নিচের উপায়গুলোও চেষ্টা করুন।', "When a donor says yes, their number appears here and you get a notification. Meanwhile, try the other ways below.")}
          </p>
        ) : (
          <ul className="offers" style={{ listStyle: 'none', margin: '12px 0 0', padding: 0 }}>
            {mine.offers.map((o) => (
              <li key={o.phone + o.at} className="li" style={{ padding: '8px 0' }}>
                <span className="sq se" style={{ fontWeight: 800, fontSize: 15 }}>
                  {o.group ?? '?'}
                </span>
                <span className="grow">
                  <span className="t1" style={{ display: 'block' }}>
                    {tr('রাজি হয়েছেন', 'Said yes')} · {local(o.phone)}
                  </span>
                  <span className="t2" style={{ display: 'block' }}>
                    {o.km != null ? tr(`${bnKm(o.km)} কি.মি. দূরে`, `${bnKm(o.km)} km away`) + ' · ' : ''}
                    {clock(o.at)}
                  </span>
                </span>
                <a className="btn bp sm" href={`tel:+${o.phone}`}>
                  <Icon name="phone" size={16} /> {tr('কল', 'Call')}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      <button
        className="link sm"
        style={{ color: 'var(--ember-ink)', fontWeight: 600, marginTop: 10 }}
        disabled={closing}
        onClick={async () => {
          setClosing(true);
          try {
            await closeRequest(r.id);
            toast(tr('অনুরোধ বন্ধ হলো', 'Request closed'), 'ok');
            load();
          } catch (e) {
            toast(e instanceof Error ? e.message : String(e), 'warn');
          } finally {
            setClosing(false);
          }
        }}
      >
        {tr('রক্ত পেয়েছি, অনুরোধ বন্ধ করুন', 'I have blood now, close the request')}
      </button>
    </section>
  );
}

function AskSheet({ open, group, onClose, onSent }: { open: boolean; group: string; onClose: () => void; onSent: (matched: number) => void }) {
  const { state } = useStore();
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const where = await roughPlace(place, state.profile.area);
      if (!where) throw new Error(tr('জায়গা বোঝা গেল না। লোকেশনের অনুমতি দিন, বা হাসপাতাল ও এলাকার নাম লিখুন।', 'We could not tell where. Allow location, or write the hospital and area.'));
      const out = await askDonors({ group, lat: where.lat, lng: where.lng, place: place.trim(), note: note.trim() });
      setNote('');
      onSent(out.matched);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={tr(`${group} রক্তের অনুরোধ`, `Request for ${group} blood`)} tone="crisis">
      <form className="cloud-form" onSubmit={(e) => void submit(e)}>
        <label className="field">
          <span>{tr('কোথায় লাগবে', 'Where it is needed')}</span>
          <input
            className="input"
            value={place}
            onChange={(e) => setPlace(e.target.value)}
            maxLength={80}
            required
            placeholder={tr('হাসপাতাল ও এলাকা, যেমন ঢাকা মেডিকেল কলেজ', 'Hospital and area, e.g. Dhaka Medical College')}
            data-autofocus
          />
        </label>
        <label className="field">
          <span>{tr('আরও কিছু (না দিলেও চলবে)', 'Anything else (optional)')}</span>
          <textarea
            className="input"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder={tr('কত ব্যাগ, কখন, কোন ওয়ার্ড', 'How many bags, when, which ward')}
          />
        </label>
        <p className="sm mut" style={{ lineHeight: 1.5, margin: 0 }}>
          {tr(
            'donor-রা দেখবেন গ্রুপ, জায়গা আর এই লেখা। আপনার নাম বা নম্বর না। যিনি রাজি হবেন, তাঁর নম্বর আপনি পাবেন। দিনে ৩টা অনুরোধ, প্রতিটা ২৪ ঘণ্টা খোলা থাকে।',
            'Donors see the group, the place and this note, not your name or number. A donor who says yes shares their number with you. Up to 3 requests a day; each stays open for 24 hours.',
          )}
        </p>
        {error && (
          <p className="cloud-err" role="alert">
            {error}
          </p>
        )}
        <button className="btn be" disabled={busy || place.trim().length < 2}>
          {busy ? <span className="spinner" /> : <Icon name="send" />} {busy ? tr('পাঠাচ্ছি…', 'Sending…') : tr('অনুরোধ পাঠান', 'Send the request')}
        </button>
      </form>
    </Sheet>
  );
}

/* ---------- answering, for donors ---------- */

function DonorInbox() {
  const toast = useToast();
  const [params] = useSearchParams();
  const focus = params.get('r');
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [answering, setAnswering] = useState<InboxItem | null>(null);

  const load = useCallback(() => {
    donorInbox().then(
      (r) => setItems(r.requests),
      () => setItems((i) => i ?? []),
    );
  }, []);
  usePoll(load, true);

  // opened from a notification: offer to answer that one, once
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!focus || !items || shown.current === focus) return;
    const hit = items.find((i) => i.id === focus && !i.offered);
    if (!hit) return;
    shown.current = focus;
    setAnswering(hit);
  }, [focus, items]);

  if (!items) return null;
  return (
    <section className="glass" style={{ padding: '14px 16px' }} aria-labelledby="inbox-h">
      <h2 className="t1" id="inbox-h" style={{ margin: 0, fontSize: 'inherit' }}>
        {tr('কাছে যাঁদের রক্ত দরকার', 'People near you who need blood')}
      </h2>
      {items.length === 0 ? (
        <p className="t2" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>
          {tr('এখন কোনো অনুরোধ নেই। কাছে কারো দরকার হলে নোটিফিকেশন পাবেন।', 'No requests right now. You will get a notification when someone nearby needs you.')}
        </p>
      ) : (
        <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
          {items.map((i) => (
            <li key={i.id} className="li" style={{ padding: '8px 0', alignItems: 'flex-start' }}>
              <span className="sq se" style={{ fontWeight: 800, fontSize: 15 }}>
                {i.group}
              </span>
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="t1" style={{ display: 'block' }}>
                  {i.place}
                </span>
                <span className="t2" style={{ display: 'block' }}>
                  {i.km != null ? tr(`${bnKm(i.km)} কি.মি. দূরে`, `${bnKm(i.km)} km away`) + ' · ' : ''}
                  {clock(i.at)}
                  {i.note ? ` · ${i.note}` : ''}
                </span>
              </span>
              {i.offered ? (
                <span className="tag tj">{tr('জানিয়েছেন', 'You said yes')}</span>
              ) : (
                <button className="btn be sm" onClick={() => setAnswering(i)}>
                  {tr('দিতে পারব', 'I can give')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <OfferSheet
        item={answering}
        onClose={() => setAnswering(null)}
        onDone={() => {
          setAnswering(null);
          toast(tr('ধন্যবাদ! উনি আপনাকে কল করবেন।', 'Thank you! They will call you.'), 'ok');
          load();
        }}
      />
    </section>
  );
}

function OfferSheet({ item, onClose, onDone }: { item: InboxItem | null; onClose: () => void; onDone: () => void }) {
  const [phone, setPhone] = useState(savedPhone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Sheet open={!!item} onClose={onClose} title={tr('রক্ত দিতে পারবেন?', 'Can you give blood?')} tone="crisis">
      {item && (
        <form
          className="cloud-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              await offerBlood(item.id, phone);
              rememberPhone(phone);
              onDone();
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="t2" style={{ margin: 0, lineHeight: 1.5 }}>
            {item.group} · {item.place}
            {item.km != null ? ` · ${tr(`${bnKm(item.km)} কি.মি.`, `${bnKm(item.km)} km`)}` : ''}
          </p>
          <label className="field">
            <span>{tr('আপনার মোবাইল নম্বর', 'Your mobile number')}</span>
            <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" data-autofocus />
          </label>
          <p className="sm mut" style={{ lineHeight: 1.5, margin: 0 }}>
            {tr(
              'শুধু যিনি অনুরোধ করেছেন তিনি এই নম্বর দেখবেন, আর আপনাকে কল করবেন। রক্ত দেওয়ার আগে শরীর ভালো আছে কিনা নিশ্চিত হোন।',
              'Only the person who asked sees this number, and they will call you. Before giving, make sure you feel well.',
            )}
          </p>
          {error && (
            <p className="cloud-err" role="alert">
              {error}
            </p>
          )}
          <button className="btn be" disabled={busy || phone.replace(/\D/g, '').length < 11}>
            {busy ? <span className="spinner" /> : <Icon name="check" stroke={2.5} />} {tr('হ্যাঁ, দিতে পারব', 'Yes, I can give')}
          </button>
        </form>
      )}
    </Sheet>
  );
}
