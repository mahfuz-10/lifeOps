import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { clearFiles } from '../lib/files';
import { tr, usePrefs, type Lang, type Theme } from '../lib/i18n';
import { addToCalendar, askNotify, notifyPermission, showNotification } from '../lib/remind';
import { upcoming } from '../state/derive';
import { useNow, useStore } from '../state/store';
import type { Contact } from '../state/types';
import { openTour, resetTips } from './Guide';
import { Icon, type IconName } from './Icon';
import { AboutFields, ContactsFields, HealthFields, splitList, useProfileDraft, type ContactDraft } from './ProfileForm';
import { Sheet } from './Sheet';
import { useToast } from './Toast';
import { Switch } from './bits';
import { initialOf } from '../state/seed';
import { openAccount } from './Account';
import { useInstall } from '../lib/install';
import { displayName, modeLabel } from '../state/account';

const SETTINGS = 'lifeops:settings';
const PROFILE = 'lifeops:profile';
export const openSettings = () => window.dispatchEvent(new Event(SETTINGS));
export const openProfile = () => window.dispatchEvent(new Event(PROFILE));

function useOpener(event: string): [boolean, (o: boolean) => void] {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(event, on);
    return () => window.removeEventListener(event, on);
  }, [event]);
  return [open, setOpen];
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="set-group">
      <h3 className="eyebrow">{title}</h3>
      {children}
    </section>
  );
}

function Row({ icon, tone, title, sub, children, onClick }: { icon: IconName; tone: string; title: string; sub?: string; children?: ReactNode; onClick?: () => void }) {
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
      {children ?? (onClick && <Icon name="chevron" size={18} className="mut" />)}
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

/** Language, look, reminders, profile and data: everything a user may want to change. */
export function Settings() {
  const [open, setOpen] = useOpener(SETTINGS);
  const { state, dispatch } = useStore();
  const now = useNow();
  const prefs = usePrefs();
  const toast = useToast();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<null | 'demo' | 'own' | 'erase'>(null);
  const [perm, setPerm] = useState(notifyPermission());

  const close = () => {
    setOpen(false);
    setConfirm(null);
  };

  const toggleNotify = async () => {
    if (prefs.notify) {
      prefs.setNotify(false);
      toast(tr('নোটিফিকেশন বন্ধ', 'Notifications off'), 'info');
      return;
    }
    const ok = await askNotify();
    setPerm(notifyPermission());
    if (!ok) {
      toast(
        perm === 'unsupported'
          ? tr('এই browser-এ নোটিফিকেশন চলে না', 'This browser does not support notifications')
          : tr('Browser-এর সেটিংস থেকে নোটিফিকেশনের অনুমতি দিন', 'Allow notifications in your browser settings'),
        'warn',
      );
      return;
    }
    prefs.setNotify(true);
    void showNotification(tr('রিমাইন্ডার চালু হলো', 'Reminders are on'), tr('শেষ তারিখের আগে এভাবে মনে করিয়ে দেব।', "We'll remind you like this before each deadline."), '/timeline');
  };

  const permText =
    perm === 'unsupported'
      ? tr('এই browser-এ চলে না, নিচের ক্যালেন্ডার ব্যবহার করুন', 'Not supported here; use the calendar option below')
      : perm === 'denied'
        ? tr('Browser-এ বন্ধ করা আছে', 'Blocked in browser settings')
        : prefs.notify
          ? tr('App খোলা থাকলে সময়মতো জানাবে', 'Alerts arrive on time while the app is open')
          : tr('শেষ তারিখের আগে ফোনে জানাবে', 'Get alerts before deadlines');

  const LANGS: { id: Lang; label: string }[] = [
    { id: 'en', label: 'English' },
    { id: 'bn', label: 'বাংলা' },
  ];
  const THEMES: { id: Theme; label: string; icon: IconName }[] = [
    { id: 'system', label: tr('ফোনের মতো', 'Auto'), icon: 'monitor' },
    { id: 'dark', label: tr('ডার্ক', 'Dark'), icon: 'moon' },
    { id: 'light', label: tr('লাইট', 'Light'), icon: 'sun' },
  ];

  const doConfirm = async () => {
    await clearFiles();
    // notices waiting for the internet had their files in there
    localStorage.removeItem('lifeops.queue');
    // this device stops syncing (the cloud copy stays until deleted from Account)
    localStorage.removeItem('lifeops.sync');
    if (confirm === 'demo') {
      dispatch({ type: 'loadDemo' });
      toast(tr('ডেমো চালু হলো', 'Demo loaded'), 'ok');
    } else if (confirm === 'own' || confirm === 'erase') {
      localStorage.removeItem('lifeops.fired');
      resetTips();
      dispatch({ type: 'restart' });
    }
    close();
    navigate('/', { replace: true });
  };

  return (
    <Sheet open={open} onClose={close} title={tr('সেটিংস', 'Settings')}>
      {confirm ? (
        <div className="col" style={{ gap: 14 }}>
          <div className="glass li" style={{ padding: '14px 16px', alignItems: 'flex-start' }}>
            <span className="sq md se">
              <Icon name={confirm === 'demo' ? 'eye' : 'trash'} size={19} />
            </span>
            <p style={{ fontSize: 15, lineHeight: 1.55 }}>
              {confirm === 'demo'
                ? tr(
                    'ডেমোতে নমুনা তথ্য দেখাবে। এখন যা আছে (প্রোফাইল, প্ল্যান, তারিখ) সেগুলোর জায়গায় নমুনা আসবে। পরে সেটিংস থেকে আবার নিজের তথ্য দিয়ে শুরু করতে পারবেন।',
                    'The demo shows sample data in place of what you have now (profile, plans, dates). You can start again with your own details from Settings at any time.',
                  )
                : tr(
                    'এই ডিভাইস থেকে সব তথ্য, ফাইল আর তারিখ মুছে যাবে। এটা ফেরানো যাবে না।',
                    'All your details, files and dates will be erased from this device. This cannot be undone.',
                  )}
            </p>
          </div>
          <button className={`btn ${confirm === 'demo' ? 'bp' : 'be'}`} onClick={doConfirm}>
            {confirm === 'demo' ? tr('হ্যাঁ, ডেমো দেখান', 'Yes, show the demo') : tr('হ্যাঁ, সব মুছে নতুন শুরু', 'Yes, erase and start over')}
          </button>
          <button className="btn bg" onClick={() => setConfirm(null)} data-autofocus>
            {tr('থাক', 'Cancel')}
          </button>
        </div>
      ) : (
        <div className="col settings" style={{ gap: 18 }}>
          <Group title={tr('ভাষা', 'Language')}>
            <div className="seg" role="radiogroup" aria-label={tr('ভাষা', 'Language')}>
              {LANGS.map((l) => (
                <button key={l.id} role="radio" aria-checked={prefs.lang === l.id} aria-pressed={prefs.lang === l.id} onClick={() => prefs.setLang(l.id)} lang={l.id}>
                  {l.label}
                </button>
              ))}
            </div>
          </Group>

          <Group title={tr('দেখতে কেমন', 'Appearance')}>
            <div className="seg" role="radiogroup" aria-label={tr('থিম', 'Theme')}>
              {THEMES.map((t) => (
                <button key={t.id} role="radio" aria-checked={prefs.theme === t.id} aria-pressed={prefs.theme === t.id} onClick={() => prefs.setTheme(t.id)}>
                  <Icon name={t.icon} size={17} /> {t.label}
                </button>
              ))}
            </div>
          </Group>

          <InstallRow />

          <Group title={tr('রিমাইন্ডার', 'Reminders')}>
            <div className="glass" style={{ padding: '3px 0' }}>
              <Row icon="bell" tone="si" title={tr('ফোনে নোটিফিকেশন', 'Phone notifications')} sub={permText}>
                <Switch on={prefs.notify && perm === 'granted'} onToggle={toggleNotify} label={tr('ফোনে নোটিফিকেশন', 'Phone notifications')} />
              </Row>
              <div className="dv" />
              <Row
                icon="calendar"
                tone="sb"
                title={tr('সব তারিখ ক্যালেন্ডারে যোগ করুন', 'Add all dates to my calendar')}
                sub={tr('ফোনের ক্যালেন্ডার app বন্ধ থাকলেও মনে করিয়ে দেবে', 'Your calendar app reminds you even when LifeOps is closed')}
                onClick={() => {
                  const list = [
                    ...upcoming(state.events, now),
                    ...state.docs
                      .filter((d) => d.addedAt && d.expiresAt && d.expiresAt > now)
                      .map((d) => ({ id: `exp-${d.id}`, type: 'deadline' as const, allDay: true, at: d.expiresAt!, title: tr(`মেয়াদ শেষ: ${d.title}`, `${d.title} expires`) })),
                  ];
                  if (!list.length) return toast(tr('সামনে কোনো তারিখ নেই', 'No upcoming dates yet'), 'info');
                  addToCalendar(list);
                  toast(tr('ক্যালেন্ডার ফাইল তৈরি, খুলে যোগ করুন', 'Calendar file ready. Open it to add the dates'), 'ok');
                }}
              />
            </div>
          </Group>

          <Group title={tr('আপনার তথ্য', 'Your details')}>
            <div className="glass" style={{ padding: '3px 0' }}>
              <Row
                icon="user"
                tone="sj"
                title={tr('অ্যাকাউন্ট ও প্রোফাইল', 'Account and profile')}
                sub={[displayName(state.profile), modeLabel(state.mode), state.profile.blood].filter(Boolean).join(' · ')}
                onClick={() => {
                  close();
                  setTimeout(openAccount, 120);
                }}
              />
              <div className="dv" />
              {state.mode === 'demo' ? (
                <Row icon="sparkle" tone="sj" title={tr('নিজের তথ্য দিয়ে শুরু করুন', 'Start with my own details')} sub={tr('ডেমোর নমুনা তথ্য মুছে যাবে', 'Replaces the sample data')} onClick={() => setConfirm('own')} />
              ) : (
                <Row icon="eye" tone="si" title={tr('ডেমো দেখুন', 'Explore the demo')} sub={tr('নমুনা তথ্য দিয়ে সব feature দেখুন', 'See every feature with sample data')} onClick={() => setConfirm('demo')} />
              )}
              <div className="dv" />
              <Row icon="trash" tone="se" title={tr('সব তথ্য মুছুন', 'Erase all data')} sub={tr('এই ডিভাইস থেকে', 'From this device')} onClick={() => setConfirm('erase')} />
            </div>
          </Group>

          <Group title={tr('সাহায্য', 'Help')}>
            <div className="glass" style={{ padding: '3px 0' }}>
              <Row
                icon="info"
                tone="si"
                title={tr('LifeOps কীভাবে চলে', 'How LifeOps works')}
                sub={tr('৫টা ছোট ধাপে', 'In 5 short steps')}
                onClick={() => {
                  close();
                  setTimeout(openTour, 120);
                }}
              />
              <div className="dv" />
              <Row
                icon="refresh"
                tone="sb"
                title={tr('পাতার টিপস আবার দেখান', 'Show page tips again')}
                onClick={() => {
                  resetTips();
                  toast(tr('টিপস আবার দেখাবে', 'Tips will show again'), 'ok');
                }}
              />
            </div>
          </Group>

          <p className="sm mut set-foot">
            <Icon name="lock" size={15} /> {tr('আপনার তথ্য শুধু এই ডিভাইসে থাকে। শুধু যে নোটিশ আপনি পড়াতে দেন, সেটা AI-তে যায়।', 'Your data stays on this device. Only a notice you choose to have read goes to the AI.')}{' '}
            <button className="link-btn" onClick={() => { close(); navigate('/privacy'); }}>
              {tr('গোপনীয়তা', 'Privacy')}
            </button>
          </p>
        </div>
      )}
    </Sheet>
  );
}

/** Edit name, area, health details and emergency contacts. */
export function ProfileSheet() {
  const [open, setOpen] = useOpener(PROFILE);
  const { state, dispatch } = useStore();
  const toast = useToast();
  const p = state.profile;
  const init = () => ({ name: p.name, area: p.area, blood: p.blood, allergies: p.allergies.join(', '), conditions: p.conditions.join(', ') });
  const [d, set, reset] = useProfileDraft(init());
  const editable = state.contacts.filter((c) => !c.fixed);
  const toDraft = (): ContactDraft[] =>
    editable.length ? editable.map((c) => ({ name: c.name, relation: c.relation, phone: c.phone ?? '' })) : [{ name: '', relation: '', phone: '' }];
  const [contacts, setContacts] = useState<ContactDraft[]>(toDraft);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      reset(init());
      setContacts(toDraft());
    }
  }

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!d.name.trim()) {
      toast(tr('আপনার নাম লিখুন', 'Please enter your name'), 'warn');
      return;
    }
    dispatch({
      type: 'updateProfile',
      profile: { name: d.name.trim(), area: d.area.trim(), blood: d.blood, allergies: splitList(d.allergies), conditions: splitList(d.conditions) },
    });
    const tones: Contact['tone'][] = ['jade', 'iris', 'rose'];
    dispatch({
      type: 'setContacts',
      contacts: contacts
        .filter((c) => c.name.trim() || c.phone.trim())
        .map((c, i) => {
          const old = editable[i];
          const phone = c.phone.replace(/[^\d+]/g, '');
          return {
            id: old?.id ?? `c${Date.now().toString(36)}${i}`,
            name: c.name.trim() || tr('জরুরি যোগাযোগ', 'Emergency contact'),
            relation: c.relation.trim(),
            phone: phone || undefined,
            masked: phone ? undefined : old?.masked,
            initial: initialOf(c.name || '?'),
            tone: tones[i % tones.length],
          };
        }),
    });
    setOpen(false);
    toast(state.mode === 'guest' ? tr(`স্বাগতম, ${d.name.trim()}!`, `Welcome, ${d.name.trim()}!`) : tr('প্রোফাইল আপডেট হলো', 'Profile updated'), 'ok');
  };

  return (
    <Sheet open={open} onClose={() => setOpen(false)} title={state.mode === 'guest' ? tr('আপনার তথ্য', 'Your details') : tr('প্রোফাইল', 'Profile')}>
      <form className="col" style={{ gap: 14 }} onSubmit={save}>
        <AboutFields d={d} set={set} />
        <HealthFields d={d} set={set} />
        <h3 className="eyebrow" style={{ marginTop: 6 }}>
          {tr('জরুরি যোগাযোগ', 'Emergency contacts')}
        </h3>
        <ContactsFields list={contacts} set={setContacts} />
        <button className="btn bp" type="submit">
          <Icon name="check" stroke={2.5} /> {tr('রাখুন', 'Save')}
        </button>
      </form>
    </Sheet>
  );
}

/** Install as an app: a real prompt where the browser offers one, instructions on iPhone. */
function InstallRow() {
  const { state, install } = useInstall();
  const toast = useToast();
  if (state === 'installed' || state === 'unavailable') return null;
  return (
    <Group title={tr('অ্যাপ', 'App')}>
      <div className="glass" style={{ padding: '3px 0' }}>
        <Row
          icon="download"
          tone="sj"
          title={tr('ফোনে LifeOps ইনস্টল করুন', 'Install LifeOps on this phone')}
          sub={
            state === 'ios'
              ? tr('Safari-তে Share চেপে "Add to Home Screen" দিন', 'In Safari, tap Share, then "Add to Home Screen"')
              : tr('হোম স্ক্রিনে আইকন, ইন্টারনেট ছাড়াও খোলে', 'An icon on your home screen; opens even offline')
          }
          onClick={
            state === 'ready'
              ? async () => {
                  if (await install()) toast(tr('LifeOps ইনস্টল হলো', 'LifeOps is installed'), 'ok');
                }
              : undefined
          }
        />
      </div>
    </Group>
  );
}
