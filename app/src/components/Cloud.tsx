// Sign-in, encrypted sync and SMS reminders: the sheet, the conflict question,
// and the hook that keeps the phone and the cloud in step.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';
import { useToast } from './Toast';
import { CloudError, cloudConfigured, cloudError, cloudMessage, sendCode, signOutCloud, toCloudError, useCloudUser, verifyCode } from '../lib/cloud';
import { cryptoReady } from '../lib/crypto';
import { tr } from '../lib/i18n';
import { forgetDonor, leaveNetwork, syncDonor } from '../lib/donorClient';
import { PushDenied, disablePush, enablePush, needsInstallForPush, pushIsOn, pushReminders, pushSupported } from '../lib/push';
import { pushSmsReminders, setSmsOn, smsSettings, startSms, verifySms, type SmsSettings } from '../lib/smsClient';
import {
  acceptCloud,
  deleteAccount,
  hasCloudCopy,
  lockSync,
  markConflict,
  markError,
  markOff,
  markSynced,
  markSyncing,
  onSyncChange,
  pullState,
  pushState,
  readMeta,
  syncLabel,
  syncState,
  syncStatus,
  unlockSync,
} from '../lib/sync';
import { useStore } from '../state/store';
import type { State } from '../state/types';

const OPEN = 'lifeops-cloud-open';
const NOW = 'lifeops-sync-now';
export const openCloud = () => window.dispatchEvent(new Event(OPEN));
const syncNow = () => window.dispatchEvent(new Event(NOW));

export function useSyncStatus() {
  const [s, setS] = useState(syncStatus);
  useEffect(() => onSyncChange(() => setS(syncStatus())), []);
  return s;
}

/* ---------- keeping the phone and the cloud in step ---------- */

let conflictState: State | null = null;
const CONFLICT = 'lifeops-sync-conflict';

/** Mounted once (in the shell): reads on start, on return to the app and when online; writes a few seconds after a change. */
export function useCloudSync() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const latest = useRef(state);
  latest.current = state;
  const busy = useRef(false);
  const again = useRef(false);

  const run = useCallback(async () => {
    if (!cloudConfigured) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    const st = await syncState().catch(() => 'off' as const);
    if (st !== 'on') return markOff(st === 'locked');
    if (!navigator.onLine) return;
    busy.current = true;
    markSyncing();
    try {
      const pulled = await pullState(latest.current);
      if (pulled.kind === 'conflict') {
        conflictState = pulled.state;
        window.dispatchEvent(new Event(CONFLICT));
        markConflict();
        return;
      }
      if (pulled.kind === 'apply') {
        // the change itself triggers the next round, which then finds nothing to write
        dispatch({ type: 'replace', state: pulled.state });
        toast(tr('অন্য ডিভাইসের পরিবর্তন আনা হলো', 'Changes from your other device are here'), 'ok');
        markSynced();
        return;
      }
      if ((await pushState(latest.current)) === 'conflict') again.current = true;
      await pushSmsReminders(latest.current, Date.now()).catch(() => undefined);
      await pushReminders(latest.current, Date.now()).catch(() => undefined);
      await syncDonor(latest.current).catch(() => undefined);
      markSynced();
    } catch (e) {
      markError(e);
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        setTimeout(() => void run(), 1500);
      }
    }
  }, [dispatch, toast]);

  // a few seconds after the last change
  useEffect(() => {
    if (!cloudConfigured || !readMeta()) return;
    const t = setTimeout(() => void run(), 4000);
    return () => clearTimeout(t);
  }, [state, run]);

  useEffect(() => {
    if (!cloudConfigured) return;
    const now = () => void run();
    const visible = () => document.visibilityState === 'visible' && now();
    now();
    window.addEventListener(NOW, now);
    window.addEventListener('online', now);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener(NOW, now);
      window.removeEventListener('online', now);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [run]);
}

/** Both the phone and the cloud changed: the user picks one. */
export function ConflictSheet() {
  const { state, dispatch } = useStore();
  const toast = useToast();
  const [cloudCopy, setCloudCopy] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const on = () => setCloudCopy(conflictState);
    window.addEventListener(CONFLICT, on);
    return () => window.removeEventListener(CONFLICT, on);
  }, []);
  const done = () => {
    conflictState = null;
    setCloudCopy(null);
    setBusy(false);
  };
  const keepPhone = async () => {
    setBusy(true);
    try {
      await pushState(state, true);
      markSynced();
      toast(tr('এই ডিভাইসের তথ্য cloud-এ রাখা হলো', "This device's copy is now in the cloud"), 'ok');
    } catch (e) {
      markError(e);
    }
    done();
  };
  const useCloud = () => {
    if (!cloudCopy) return;
    acceptCloud(cloudCopy);
    dispatch({ type: 'replace', state: cloudCopy });
    markSynced();
    toast(tr('cloud-এর তথ্য আনা হলো', 'The cloud copy is now on this device'), 'ok');
    done();
  };
  const count = (s: State) => tr(`${s.plans.length}টা প্ল্যান, ${s.docs.filter((d) => d.addedAt).length}টা কাগজ`, `${s.plans.length} plans, ${s.docs.filter((d) => d.addedAt).length} papers`);
  return (
    <Sheet open={!!cloudCopy} onClose={done} title={tr('কোন তথ্য রাখবেন?', 'Which copy should stay?')}>
      <p className="t2" style={{ lineHeight: 1.5, marginTop: -4 }}>
        {tr(
          'এই ডিভাইসে আর cloud-এ, দুই জায়গাতেই আলাদা পরিবর্তন হয়েছে। একটা বেছে নিন; অন্যটা মুছে যাবে।',
          'This device and the cloud both changed separately. Pick one; the other is replaced.',
        )}
      </p>
      {cloudCopy && (
        <div className="cloud-choice">
          <button className="glass press" disabled={busy} onClick={() => void keepPhone()}>
            <Icon name="phone" size={22} />
            <b>{tr('এই ডিভাইসেরটা', 'This device')}</b>
            <span>{count(state)}</span>
          </button>
          <button className="glass press" disabled={busy} onClick={useCloud}>
            <Icon name="cloud" size={22} />
            <b>{tr('cloud-এরটা', 'The cloud copy')}</b>
            <span>{count(cloudCopy)}</span>
          </button>
        </div>
      )}
    </Sheet>
  );
}

/* ---------- the sheet ---------- */

function Line({ icon, tone, title, sub, children }: { icon: IconName; tone: string; title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="li set-row" style={{ alignItems: 'flex-start' }}>
      <span className={`sq md ${tone}`}>
        <Icon name={icon} size={19} />
      </span>
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="t1" style={{ display: 'block' }}>
          {title}
        </span>
        {sub && (
          <span className="t2" style={{ display: 'block' }}>
            {sub}
          </span>
        )}
        {children}
      </span>
    </div>
  );
}

type Step = 'email' | 'code' | 'password' | 'on';

export function CloudSheet() {
  const { state } = useStore();
  const toast = useToast();
  const user = useCloudUser();
  const status = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [existing, setExisting] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN, on);
    return () => window.removeEventListener(OPEN, on);
  }, []);

  // where to start: signed out → e-mail; signed in → password or status
  useEffect(() => {
    if (!open || user === undefined) return;
    setError('');
    if (!user) return setStep((s) => (s === 'code' ? s : 'email'));
    void syncState().then((st) => {
      setStep(st === 'on' ? 'on' : 'password');
      if (st !== 'on') void hasCloudCopy().then(setExisting, () => setExisting(false));
    });
  }, [open, user]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(toCloudError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (fn: () => Promise<void>) => (e: FormEvent) => {
    e.preventDefault();
    void act(fn);
  };

  const strong = pw.length >= 8;
  const close = () => {
    setOpen(false);
    setPw('');
    setPw2('');
    setCode('');
    setConfirmDelete(false);
  };

  return (
    <Sheet open={open} onClose={close} title={tr('Sign in ও sync', 'Sign in and sync')}>
      {step === 'email' && (
        <form onSubmit={submit(async () => (await sendCode(email), setStep('code')))} className="cloud-form">
          <p className="t2">
            {tr(
              'ইমেইলে একটা sign-in link পাঠাব। পাসওয়ার্ড মনে রাখতে হবে না। ফোন আর কম্পিউটারে একই LifeOps পাবেন।',
              "We'll e-mail you a sign-in link, no password to remember. Then the same LifeOps is on your phone and computer.",
            )}
          </p>
          <label className="field">
            <span>{tr('ইমেইল', 'E-mail')}</span>
            <input className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required data-autofocus />
          </label>
          {error && <p className="cloud-err" role="alert">{error}</p>}
          <button className="btn bp" disabled={busy || !/\S+@\S+\.\S+/.test(email)}>
            {busy ? <span className="spinner" /> : <Icon name="send" size={18} />} {tr('Link পাঠান', 'Send the link')}
          </button>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={submit(async () => void (await verifyCode(email, code)))} className="cloud-form">
          <p className="t2">
            {tr(
              `${email}-এ একটা ইমেইল গেছে। তাতে থাকা "Sign in" link-এ চাপুন, অথবা কোড থাকলে এখানে দিন।`,
              `We sent an e-mail to ${email}. Tap its "Sign in" link, or enter the code here if it has one.`,
            )}
          </p>
          <label className="field">
            <span>{tr('কোড', 'Code')}</span>
            <input
              className="input cloud-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              data-autofocus
            />
          </label>
          {error && <p className="cloud-err" role="alert">{error}</p>}
          <button className="btn bp" disabled={busy || code.length < 6}>
            {busy ? <span className="spinner" /> : <Icon name="check" size={18} stroke={2.5} />} {tr('যাচাই করুন', 'Verify')}
          </button>
          <button type="button" className="reset-link" onClick={() => setStep('email')}>
            {tr('অন্য ইমেইল দিন', 'Use another e-mail')}
          </button>
        </form>
      )}

      {step === 'password' && user && (
        <form
          className="cloud-form"
          onSubmit={submit(async () => {
            if (!existing && pw !== pw2) throw new CloudError('mismatch', tr('দুইবার একই password দিন।', 'The two passwords differ.'));
            await unlockSync(pw);
            setStep('on');
            syncNow();
            toast(existing ? tr('sync চালু, তথ্য আনা হচ্ছে', 'Sync is on, bringing your data') : tr('sync চালু হলো', 'Sync is on'), 'ok');
          })}
        >
          <p className="t2">
            {tr(`${user.email ?? ''} দিয়ে sign in করা আছে।`, `Signed in as ${user.email ?? ''}.`)}{' '}
            {existing
              ? tr('আগের ডিভাইসে যে sync password দিয়েছিলেন সেটা দিন।', 'Enter the sync password you set on your first device.')
              : tr('একটা sync password বানান। এটা দিয়ে আপনার তথ্য ফোনেই তালা দেওয়া হয়, তারপর cloud-এ যায়। আমরাও এটা পড়তে পারি না।', 'Make a sync password. Your data is locked with it on the phone before it goes to the cloud. Not even we can read it.')}
          </p>
          {!cryptoReady() ? (
            <p className="cloud-err">{cloudMessage('insecure')}</p>
          ) : (
            <>
              <label className="field">
                <span>{tr('Sync password', 'Sync password')}</span>
                <input className="input" type="password" autoComplete={existing ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} data-autofocus />
                {!existing && <small className="field-hint">{tr('অন্তত ৮ অক্ষর।', 'At least 8 characters.')}</small>}
              </label>
              {existing === false && (
                <>
                  <label className="field">
                    <span>{tr('আবার দিন', 'Type it again')}</span>
                    <input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
                  </label>
                  <p className="cloud-warn">
                    <Icon name="info" size={16} />{' '}
                    {tr('এই password ভুলে গেলে cloud-এর কপি আর খোলা যাবে না (ফোনের তথ্য থাকবে)। কোথাও লিখে রাখুন।', 'If you forget it, the cloud copy can never be opened (your phone keeps its data). Write it down somewhere safe.')}
                  </p>
                </>
              )}
              {error && <p className="cloud-err" role="alert">{error}</p>}
              <button className="btn bp" disabled={busy || existing === null || (existing ? !pw : !strong || !pw2)}>
                {busy ? <span className="spinner" /> : <Icon name="lock" size={18} />} {existing ? tr('খুলুন', 'Unlock') : tr('sync চালু করুন', 'Turn on sync')}
              </button>
            </>
          )}
          <button type="button" className="reset-link" onClick={() => void act(async () => (await signOutCloud(), setStep('email')))}>
            {tr('Sign out', 'Sign out')}
          </button>
        </form>
      )}

      {step === 'on' && user && (
        <div className="cloud-form">
          <div className="glass" style={{ padding: '3px 0' }}>
            <Line icon="cloud" tone={status.phase === 'error' ? 'se' : 'sj'} title={user.email ?? tr('Sign in করা আছে', 'Signed in')} sub={syncLabel(status)}>
              <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <button className="btn bg sm" disabled={status.phase === 'syncing'} onClick={syncNow}>
                  <Icon name="refresh" size={16} /> {tr('এখনই sync', 'Sync now')}
                </button>
              </div>
            </Line>
          </div>
          <p className="sm mut" style={{ lineHeight: 1.5 }}>
            <Icon name="lock" size={14} />{' '}
            {tr('আপনার তথ্য ফোনেই তালা দিয়ে cloud-এ যায়, sync password ছাড়া কেউ পড়তে পারে না।', 'Your data is locked on the phone before it goes up; without your sync password nobody can read it.')}
          </p>

          <PushPanel state={state} />
          <SmsPanel state={state} />

          {error && <p className="cloud-err" role="alert">{error}</p>}
          <div className="cloud-links">
            <button className="reset-link" onClick={() => void act(async () => (await leaveCloud(), await lockSync(), await signOutCloud(), setStep('email')))}>
              <Icon name="back" size={15} /> {tr('এই ডিভাইসে sign out', 'Sign out on this device')}
            </button>
            {!confirmDelete ? (
              <button className="reset-link danger" onClick={() => setConfirmDelete(true)}>
                <Icon name="trash" size={15} /> {tr('Account আর cloud-এর তথ্য মুছুন', 'Delete my account and cloud data')}
              </button>
            ) : (
              <div className="glass cloud-confirm">
                <p className="t2">{tr('Account, cloud-এর সব তথ্য, ফাইল আর SMS নম্বর মুছে যাবে, ফেরত আনা যাবে না। এই ফোনের তথ্য থাকবে।', 'Your account and all cloud data, files and SMS number are deleted for good. This phone keeps its data.')}</p>
                <div className="row" style={{ gap: 8 }}>
                  <button className="btn bg sm" onClick={() => setConfirmDelete(false)}>
                    {tr('না', 'Cancel')}
                  </button>
                  <button
                    className="btn be sm" style={{ flex: 1 }}
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await disablePush().catch(() => undefined);
                        forgetDonor();
                        const r = await deleteAccount();
                        setConfirmDelete(false);
                        setStep('email');
                        toast(
                          r === 'done'
                            ? tr('Account আর cloud-এর সব তথ্য মুছে ফেলা হলো', 'Your account and cloud data are deleted')
                            : tr('cloud-এর তথ্য মুছেছে; login account মুছতে সার্ভারে সেটিং লাগবে', 'Cloud data deleted; removing the login needs a server setting'),
                          r === 'done' ? 'ok' : 'warn',
                        );
                      })
                    }
                  >
                    <Icon name="trash" size={16} /> {tr('মুছুন', 'Delete')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {user === undefined && open && (
        <div className="row" style={{ justifyContent: 'center', padding: 24 }}>
          <span className="spinner" />
        </div>
      )}
    </Sheet>
  );
}

/* ---------- SMS reminders ---------- */

/** Signing out on this phone: no more notifications here, and off the donor list. */
const leaveCloud = async () => {
  await disablePush().catch(() => undefined);
  await leaveNetwork().catch(() => undefined);
};

/**
 * Signs out on this device. With `remove`, the latest changes are saved to the
 * cloud first (it refuses when that is not possible), then the caller erases the phone.
 */
export async function signOutHere(s: State, remove: boolean): Promise<void> {
  if (remove && (await syncState().catch(() => 'off')) === 'on') {
    if (!navigator.onLine) throw cloudError('offline');
    if ((await pushState(s, true)) === 'conflict')
      throw new CloudError('conflict', tr('ফোন আর cloud দুটোতেই পরিবর্তন আছে। আগে Sign in ও sync খুলে কোনটা রাখবেন বেছে নিন।', 'Both this phone and the cloud have changes. Open Sign in and sync and choose which to keep first.'));
  }
  await leaveCloud();
  await lockSync();
  await signOutCloud();
}

/** Notifications that arrive while LifeOps is closed: last dates, and blood requests for donors. */
function PushPanel({ state }: { state: State }) {
  const toast = useToast();
  const [on, setOn] = useState<boolean | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    pushIsOn().then(setOn, () => setOn(false));
  }, []);
  if (!pushSupported() && !needsInstallForPush()) return null;

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      if (on) {
        await disablePush();
        setOn(false);
        toast(tr('এই ফোনে নোটিফিকেশন বন্ধ হলো', 'Notifications are off on this phone'), 'ok');
      } else {
        await enablePush(state);
        setOn(true);
        toast(tr('নোটিফিকেশন চালু হলো', 'Notifications are on'), 'ok');
      }
    } catch (e) {
      setError(
        e instanceof PushDenied
          ? tr('নোটিফিকেশনের অনুমতি দেওয়া হয়নি। browser-এর site settings থেকে অনুমতি দিন।', 'Notifications are blocked. Allow them in the browser’s site settings.')
          : e instanceof Error
            ? e.message
            : String(e),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass sms-panel">
      <Line
        icon="bell"
        tone="sj"
        title={tr('app বন্ধ থাকলেও নোটিফিকেশন', 'Notifications when LifeOps is closed')}
        sub={
          needsInstallForPush()
            ? tr('iPhone-এ আগে Share → Add to Home Screen দিয়ে LifeOps যোগ করুন, তারপর সেখান থেকে খুলে চালু করুন।', 'On iPhone, first add LifeOps with Share → Add to Home Screen, then open it from there to turn this on.')
            : on
              ? tr('চালু · প্রতিটা তারিখের আগের দিন রাত ৯টায় আর ২ ঘণ্টা আগে, আর donor হলে কাছের রক্তের অনুরোধ', 'On · the night before (9 pm) and 2 hours before every date, and blood requests nearby if you are a donor')
              : tr('app বন্ধ থাকলেও প্রতিটা তারিখের আগের দিন রাতে আর ২ ঘণ্টা আগে নোটিফিকেশন আসবে; donor হলে কাছের রক্তের অনুরোধও।', 'Even with LifeOps closed: a notification the night before and 2 hours before every date and, if you are a donor, blood requests nearby.')
        }
      />
      {!needsInstallForPush() && on !== undefined && (
        <div style={{ padding: '0 16px 14px' }}>
          {error && (
            <p className="cloud-err" role="alert">
              {error}
            </p>
          )}
          <button className={`btn ${on ? 'bg' : 'bp'} sm`} disabled={busy} onClick={() => void toggle()}>
            {busy ? <span className="spinner" /> : <Icon name="bell" size={16} />} {on ? tr('বন্ধ করুন', 'Turn off') : tr('চালু করুন', 'Turn on')}
          </button>
        </div>
      )}
    </section>
  );
}

function SmsPanel({ state }: { state: State }) {
  const toast = useToast();
  const [settings, setSettings] = useState<SmsSettings | null | undefined>(undefined);
  const [on, setOn] = useState(() => !!readMeta()?.sms);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    smsSettings().then(setSettings, () => setSettings(null));
  }, []);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const verified = settings?.verified && on;
  const local = settings?.phone?.replace(/^88/, '') ?? '';

  return (
    <section className="glass sms-panel">
      <Line
        icon="phone"
        tone="si"
        title={tr('SMS-এ মনে করিয়ে দেওয়া', 'SMS reminders')}
        sub={
          verified
            ? tr(`চালু · ${local}-এ শেষ তারিখের ৩ দিন আর ১ দিন আগে, সকাল ৯টায়`, `On · to ${local}, 3 days and 1 day before each last date, at 9 am`)
            : tr('নেট বা app ছাড়াও শেষ তারিখের আগে SMS পাবেন।', 'Get an SMS before each last date, even without internet or the app.')
        }
      />
      {settings === undefined ? null : verified ? (
        <div className="row" style={{ gap: 8, padding: '0 16px 14px' }}>
          <button
            className="btn bg sm"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await setSmsOn(false);
                setOn(false);
                setSettings(null);
                toast(tr('SMS বন্ধ হলো, নম্বর মুছে ফেলা হলো', 'SMS is off and your number is removed'), 'ok');
              })
            }
          >
            {tr('SMS বন্ধ করুন', 'Turn off SMS')}
          </button>
        </div>
      ) : (
        <div className="cloud-form" style={{ padding: '0 16px 14px' }}>
          {!sent ? (
            <form
              className="cloud-form"
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await startSms(phone);
                  setSent(true);
                });
              }}
            >
              <label className="field">
                <span>{tr('মোবাইল নম্বর', 'Mobile number')}</span>
                <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01XXXXXXXXX" />
              </label>
              <p className="sm mut" style={{ lineHeight: 1.5, margin: 0 }}>
                {tr(
                  'SMS পাঠাতে নম্বর আর ছোট বার্তা (প্ল্যানের নাম আর শেষ তারিখ) সার্ভারে রাখতে হয়। বন্ধ করলে মুছে যায়।',
                  'To send them, your number and the short messages (plan name and last date) are kept on the server. Turning SMS off removes them.',
                )}
              </p>
              {error && <p className="cloud-err" role="alert">{error}</p>}
              <button className="btn bp sm" disabled={busy || phone.replace(/\D/g, '').length < 11}>
                {busy ? <span className="spinner" /> : <Icon name="send" size={16} />} {tr('কোড পাঠান', 'Send a code')}
              </button>
            </form>
          ) : (
            <form
              className="cloud-form"
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await verifySms(code);
                  await setSmsOn(true, state);
                  setOn(true);
                  setSettings(await smsSettings());
                  setSent(false);
                  setCode('');
                  toast(tr('SMS চালু হলো', 'SMS reminders are on'), 'ok');
                });
              }}
            >
              <label className="field">
                <span>{tr('SMS-এ আসা ৬ অঙ্কের কোড', 'The 6-digit code from the SMS')}</span>
                <input className="input cloud-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
              </label>
              {error && <p className="cloud-err" role="alert">{error}</p>}
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn bg sm" onClick={() => setSent(false)}>
                  {tr('নম্বর বদলান', 'Change number')}
                </button>
                <button className="btn bp sm" disabled={busy || code.length !== 6}>
                  {busy ? <span className="spinner" /> : <Icon name="check" size={16} stroke={2.5} />} {tr('চালু করুন', 'Turn on')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
