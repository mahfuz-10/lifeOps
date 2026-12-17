import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { downloadBackup, readBackup, restoreFiles, type Backup } from '../lib/backup';
import { fullDate } from '../lib/bn';
import { pickFile } from '../lib/device';
import { tr } from '../lib/i18n';
import { displayName, modeLabel, profileItems, profileScore } from '../state/account';
import { upcoming } from '../state/derive';
import { useNow, useStore } from '../state/store';
import type { Profile } from '../state/types';
import { Icon, type IconName } from './Icon';
import { MedicalIdSheet } from './MedicalId';
import { openProfile, openSettings } from './Settings';
import { Sheet } from './Sheet';
import { openCloud, useSyncStatus } from './Cloud';
import { cloudConfigured } from '../lib/cloud';
import { syncLabel } from '../lib/sync';
import { useToast } from './Toast';

const ACCOUNT = 'lifeops:account';
export const openAccount = () => window.dispatchEvent(new Event(ACCOUNT));

/** The user's initials, or a person glyph for a guest. */
export function AvatarFace({ profile, size = 20 }: { profile: Profile; size?: number }) {
  return profile.initial ? <>{profile.initial}</> : <Icon name="user" size={size} stroke={2.2} />;
}

/** A ring that fills as the emergency profile is completed, around the avatar. */
function ScoreRing({ score, children }: { score: number; children: ReactNode }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  return (
    <div className="acct-ring">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id="acct-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--jade)" />
            <stop offset="0.6" stopColor="var(--iris)" />
            <stop offset="1" stopColor="var(--shapla)" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} className="track" />
        {score > 0 && <circle cx="50" cy="50" r={r} className="fill" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />}
      </svg>
      {children}
    </div>
  );
}

function Row({ icon, tone, title, sub, onClick, aside }: { icon: IconName; tone: string; title: string; sub?: string; onClick?: () => void; aside?: ReactNode }) {
  const inner = (
    <>
      <span className={`sq md ${tone}`}>
        <Icon name={icon} size={19} />
      </span>
      <span className="grow">
        <span className="t1" style={{ display: 'block' }}>
          {title}
        </span>
        {sub && (
          <span className="t2" style={{ display: 'block' }}>
            {sub}
          </span>
        )}
      </span>
      {aside ?? (onClick && <Icon name="chevron" size={18} className="mut" />)}
    </>
  );
  return onClick ? (
    <button className="li press set-row" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="li set-row">{inner}</div>
  );
}

/** Who you are in LifeOps: profile strength, your data at a glance, backup and restore. */
export function AccountSheet() {
  const { state, dispatch } = useStore();
  const now = useNow();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [medOpen, setMedOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Backup | null>(null);
  const sync = useSyncStatus();
  const syncOn = cloudConfigured && sync.phase !== 'off';

  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(ACCOUNT, on);
    return () => window.removeEventListener(ACCOUNT, on);
  }, []);

  const close = () => {
    setOpen(false);
    setPending(null);
  };
  const then = (fn: () => void) => {
    close();
    setTimeout(fn, 140);
  };

  const p = state.profile;
  const guest = state.mode === 'guest';
  const demo = state.mode === 'demo';
  const score = profileScore(state);
  const missing = profileItems(state).filter((i) => !i.done);
  const activePlans = state.plans.filter((pl) => pl.steps.some((st) => !st.doneAt)).length;
  const ready = state.docs.filter((d) => d.addedAt).length;
  const soon = upcoming(state.events, now).length;

  const backup = async () => {
    setBusy(true);
    try {
      const n = await downloadBackup(state);
      toast(n ? tr(`Backup তৈরি, ${n}টা কাগজসহ`, `Backup saved, with ${n} ${n === 1 ? 'paper' : 'papers'}`) : tr('Backup তৈরি হলো', 'Backup saved'), 'ok');
    } catch {
      toast(tr('Backup তৈরি করা গেল না', 'Could not make the backup'), 'warn');
    } finally {
      setBusy(false);
    }
  };

  const pickBackup = async () => {
    const picked = await pickFile({ accept: 'application/json,.json' });
    if (!picked) return;
    const res = await readBackup(picked.file);
    if (!res.ok) {
      toast(
        res.reason === 'version'
          ? tr('এই backup অন্য version-এর, খোলা গেল না', 'This backup is from a different version of LifeOps')
          : tr('এটা LifeOps-এর backup ফাইল নয়', 'This is not a LifeOps backup file'),
        'warn',
      );
      return;
    }
    setPending(res.backup);
  };

  const restore = async () => {
    if (!pending) return;
    setBusy(true);
    await restoreFiles(pending);
    dispatch({ type: 'replace', state: pending.state });
    dispatch({ type: 'relocalize' });
    setBusy(false);
    close();
    navigate('/', { replace: true });
    toast(tr('Backup থেকে সব ফিরে এসেছে', 'Everything is restored from the backup'), 'ok');
  };

  return (
    <>
      <Sheet open={open} onClose={close} title={tr('অ্যাকাউন্ট', 'Account')}>
        {pending ? (
          <div className="col" style={{ gap: 14 }}>
            <div className="glass li" style={{ padding: '14px 16px', alignItems: 'flex-start' }}>
              <span className="sq md sb">
                <Icon name="refresh" size={19} />
              </span>
              <span style={{ fontSize: 15, lineHeight: 1.55 }}>
                <b style={{ display: 'block', marginBottom: 2 }}>{displayName(pending.state.profile)}</b>
                {tr(
                  `${fullDate(pending.exportedAt)}-এর backup। এখন এই ডিভাইসে যা আছে তার জায়গায় backup-এর প্ল্যান, তারিখ আর ${pending.files.length}টা কাগজ আসবে।`,
                  `Backup from ${fullDate(pending.exportedAt)}. Its plans, dates and ${pending.files.length} ${pending.files.length === 1 ? 'paper' : 'papers'} will replace what is on this device now.`,
                )}
              </span>
            </div>
            <button className="btn bp" onClick={restore} disabled={busy}>
              <Icon name="refresh" size={18} /> {tr('হ্যাঁ, ফিরিয়ে আনুন', 'Restore this backup')}
            </button>
            <button className="btn bg" onClick={() => setPending(null)} data-autofocus>
              {tr('থাক', 'Cancel')}
            </button>
          </div>
        ) : (
          <div className="col settings" style={{ gap: 18 }}>
            <div className="holo acct-card">
              <div className="in">
                <div className="acct-id">
                  <ScoreRing score={score}>
                    <span className="avatar acct-avatar">
                      <AvatarFace profile={p} size={30} />
                    </span>
                  </ScoreRing>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="acct-name">{displayName(p)}</div>
                    <div className="t2">{p.area || (guest ? tr('কোনো তথ্য ছাড়াই ব্যবহার করছেন', 'Using LifeOps without details') : tr('এলাকা দেওয়া হয়নি', 'No area yet'))}</div>
                    <div className="row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                      <span className={`acct-badge ${state.mode}`}>{modeLabel(state.mode)}</span>
                      {p.blood && <span className="acct-badge blood">{p.blood}</span>}
                      <span className="acct-badge local">
                        <Icon name="lock" size={12} /> {tr('এই ডিভাইসে', 'On this device')}
                      </span>
                    </div>
                  </div>
                </div>

                {missing.length > 0 && !demo ? (
                  <div className="acct-todo">
                    <div className="row between">
                      <span className="t1">{guest ? tr('আপনার তথ্য যোগ করুন', 'Add your details') : tr('প্রোফাইল শেষ করুন', 'Finish your profile')}</span>
                      <span className="acct-pct">{score}%</span>
                    </div>
                    <ul>
                      {missing.map((m) => (
                        <li key={m.id}>
                          <button className="press" onClick={() => then(openProfile)}>
                            <Icon name="plus" size={15} stroke={2.5} />
                            <span className="grow">
                              <b>{m.label}</b>
                              <span className="t2">{m.why}</span>
                            </span>
                            <Icon name="chevron" size={16} className="mut" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  !demo && (
                    <p className="acct-done">
                      <Icon name="check" size={16} stroke={2.6} /> {tr('প্রোফাইল সম্পূর্ণ: বিপদে Medical ID আর SOS পুরো কাজ করবে', 'Profile complete: Medical ID and SOS are fully ready')}
                    </p>
                  )
                )}
              </div>
            </div>

            <div className="acct-stats">
              <button className="glass press" onClick={() => then(() => navigate('/plans'))}>
                <b>{activePlans}</b>
                <span>{tr('চলমান প্ল্যান', activePlans === 1 ? 'Active plan' : 'Active plans')}</span>
              </button>
              <button className="glass press" onClick={() => then(() => navigate('/vault'))}>
                <b>
                  {ready}
                  <small>/{state.docs.length}</small>
                </b>
                <span>{tr('কাগজ তৈরি', 'Papers ready')}</span>
              </button>
              <button className="glass press" onClick={() => then(() => navigate('/timeline'))}>
                <b>{soon}</b>
                <span>{tr('সামনের তারিখ', 'Dates ahead')}</span>
              </button>
            </div>

            <section className="set-group">
              <h3 className="eyebrow">{tr('প্রোফাইল', 'Profile')}</h3>
              <div className="glass" style={{ padding: '3px 0' }}>
                <Row
                  icon="user"
                  tone="sj"
                  title={tr('ব্যক্তিগত ও স্বাস্থ্য তথ্য', 'Personal and health details')}
                  sub={tr('নাম, এলাকা, রক্তের গ্রুপ, অ্যালার্জি', 'Name, area, blood group, allergies')}
                  onClick={() => then(openProfile)}
                />
                <div className="dv" />
                <Row
                  icon="users"
                  tone="si"
                  title={tr('জরুরি যোগাযোগ', 'Emergency contacts')}
                  sub={(() => {
                    const n = state.contacts.filter((c) => !c.fixed).length;
                    return n ? tr(`${n} জন`, `${n} ${n === 1 ? 'person' : 'people'}`) : tr('এখনো কেউ নেই', 'None yet');
                  })()}
                  onClick={() => then(openProfile)}
                />
                <div className="dv" />
                <Row icon="qr" tone="se" title="Medical ID" sub={tr('ডাক্তারকে দেখানোর QR', 'A QR code to show a doctor')} onClick={() => then(() => setMedOpen(true))} />
              </div>
            </section>

            <section className="set-group">
              <h3 className="eyebrow">{tr('Backup', 'Backup')}</h3>
              <div className="glass" style={{ padding: '3px 0' }}>
                <Row
                  icon="download"
                  tone="sb"
                  title={tr('Backup ডাউনলোড করুন', 'Download a backup')}
                  sub={tr('প্ল্যান, তারিখ আর ভল্টের কাগজ, একটা ফাইলে', 'Plans, dates and vault papers in one file')}
                  onClick={busy ? undefined : backup}
                />
                <div className="dv" />
                <Row
                  icon="upload"
                  tone="si"
                  title={tr('Backup থেকে ফিরিয়ে আনুন', 'Restore from a backup')}
                  sub={tr('নতুন ফোনে বা ব্রাউজারে আগের সব ফেরত', 'Move everything to a new phone or browser')}
                  onClick={pickBackup}
                />
              </div>
            </section>

            <section className="set-group">
              <h3 className="eyebrow">{tr('একাধিক ডিভাইস', 'Across devices')}</h3>
              <div className="glass acct-sync">
                {cloudConfigured ? (
                  <Row
                    icon="cloud"
                    tone="sj"
                    title={tr('Sign in ও sync', 'Sign in and sync')}
                    sub={syncOn ? syncLabel(sync) : tr('ফোন আর কম্পিউটারে একই LifeOps, তালা দেওয়া cloud backup আর SMS reminder সহ', 'The same LifeOps on your phone and computer, with a locked cloud backup and SMS reminders')}
                    onClick={() => then(openCloud)}
                  />
                ) : (
                  <Row
                    icon="cloud"
                    tone="sj"
                    title={tr('Sign in ও sync', 'Sign in and sync')}
                    sub={tr('ফোন আর কম্পিউটারে একই LifeOps, নিরাপদ cloud backup সহ', 'The same LifeOps on your phone and computer, with a secure cloud backup')}
                    aside={<span className="acct-soon">{tr('শীঘ্রই', 'Soon')}</span>}
                  />
                )}
              </div>
            </section>

            <button className="btn bg" onClick={() => then(openSettings)}>
              <Icon name="settings" size={18} /> {tr('সেটিংস', 'Settings')}
            </button>
            <p className="sm mut set-foot">
              <Icon name="lock" size={15} />{' '}
              {syncOn
                ? tr('sync চালু: তথ্য ফোনেই তালা দিয়ে cloud-এ যায়।', 'Sync is on: your data is locked on the phone before it goes to the cloud.')
                : tr('কোনো সার্ভারে কিছু যায় না। Backup ফাইলটা আপনার কাছেই থাকে।', 'Nothing goes to a server. Your backup file stays with you.')}
            </p>
          </div>
        )}
      </Sheet>
      <MedicalIdSheet open={medOpen} onClose={() => setMedOpen(false)} />
    </>
  );
}
