import { useState, type FormEvent } from 'react';
import { slogan, tr, usePrefs } from '../lib/i18n';
import { askNotify, showNotification } from '../lib/remind';
import { useStore } from '../state/store';
import { Icon, type IconName } from './Icon';
import { ShaplaMark } from './Logo';
import { AboutFields, ContactsFields, HealthFields, splitList, useProfileDraft, type ContactDraft } from './ProfileForm';
import { useToast } from './Toast';
import { Switch } from './bits';

const STEPS = 4;

/**
 * First run: the user's own LifeOps in four short steps, or the demo.
 * Everything typed here stays on the device.
 */
export function Onboarding() {
  const { dispatch } = useStore();
  const prefs = usePrefs();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [d, set] = useProfileDraft({ name: '', area: '', blood: '', allergies: '', conditions: '' });
  const [contacts, setContacts] = useState<ContactDraft[]>([{ name: '', relation: '', phone: '' }]);
  const [donor, setDonor] = useState(false);
  const [notify, setNotify] = useState(false);

  const finish = () => {
    if (notify) prefs.setNotify(true);
    dispatch({
      type: 'setup',
      input: {
        profile: { name: d.name.trim(), area: d.area.trim(), blood: d.blood, allergies: splitList(d.allergies), conditions: splitList(d.conditions) },
        contacts,
        donor: donor && !!d.blood,
      },
    });
    window.scrollTo(0, 0);
  };

  const next = (e?: FormEvent) => {
    e?.preventDefault();
    if (step === 1 && !d.name.trim()) {
      toast(tr('আপনার নাম লিখুন', 'Please enter your name'), 'warn');
      return;
    }
    if (step === STEPS) return finish();
    setStep((s) => s + 1);
    window.scrollTo({ top: 0 });
  };

  const toggleNotify = async () => {
    if (notify) return setNotify(false);
    const ok = await askNotify();
    if (!ok) {
      toast(tr('অনুমতি পাওয়া যায়নি। পরে সেটিংস থেকে চালু করতে পারবেন', 'Permission was not given. You can turn this on later in Settings'), 'warn');
      return;
    }
    setNotify(true);
    void showNotification(tr('রিমাইন্ডার চালু হলো', 'Reminders are on'), tr('শেষ তারিখের আগে এভাবে মনে করিয়ে দেব।', "We'll remind you like this before each deadline."));
  };

  if (step === 0) return <Welcome onStart={() => setStep(1)} onGuest={() => dispatch({ type: 'guest' })} onDemo={() => dispatch({ type: 'loadDemo' })} />;

  const heads: { icon: IconName; eyebrow: string; title: string; text: string }[] = [
    {
      icon: 'user',
      eyebrow: tr('আপনার পরিচয়', 'About you'),
      title: tr('আপনাকে কী নামে ডাকব?', 'What should we call you?'),
      text: tr('নাম আর এলাকা দিলেই শুরু করা যায়।', 'Your name and area are all we need to begin.'),
    },
    {
      icon: 'pulse',
      eyebrow: tr('স্বাস্থ্য', 'Health'),
      title: tr('বিপদে যা কাজে লাগবে', 'What helps in an emergency'),
      text: tr(
        'এগুলো আপনার Medical ID-তে থাকবে। ডাক্তার বা উদ্ধারকারী QR স্ক্যান করে দেখতে পারবেন, ইন্টারনেট ছাড়াই।',
        'This goes on your Medical ID. A doctor or first responder can scan its QR code, even offline.',
      ),
    },
    {
      icon: 'users',
      eyebrow: tr('জরুরি যোগাযোগ', 'Emergency contacts'),
      title: tr('বিপদে কাকে জানাব?', 'Who should we alert?'),
      text: tr('SOS পাতা থেকে এক ট্যাপে কল বা লোকেশন পাঠানো যাবে।', 'From the SOS screen you can call them or send your location in one tap.'),
    },
    {
      icon: 'bell',
      eyebrow: tr('রিমাইন্ডার', 'Reminders'),
      title: tr('কোনো তারিখ মিস হবে না', 'Never miss a deadline'),
      text: tr(
        'শেষ তারিখের আগের দিন আর শেষ দিন সকালে ফোনে জানাব। চাইলে পরে সেটিংস থেকে বদলাতে পারবেন।',
        "We'll alert you the day before and on the morning of every deadline. You can change this any time in Settings.",
      ),
    },
  ];
  const h = heads[step - 1];

  return (
    <div className="screen onb" data-screen="onboarding">
      <form className="wrap onb-wrap" onSubmit={next}>
        <div className="row between onb-top">
          <button type="button" className="ib" aria-label={tr('আগের ধাপ', 'Previous step')} onClick={() => setStep((s) => s - 1)}>
            <Icon name="back" />
          </button>
          <div className="onb-bar" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS} aria-valuenow={step} aria-label={tr('ধাপ', 'Step')}>
            {Array.from({ length: STEPS }, (_, i) => (
              <i key={i} className={i < step ? 'on' : undefined} />
            ))}
          </div>
          <span className="sm mut onb-count">
            {step}/{STEPS}
          </span>
        </div>

        <div className="onb-head" key={step}>
          <span className="sq lg sj">
            <Icon name={h.icon} />
          </span>
          <div className="eyebrow">{h.eyebrow}</div>
          <h1 className="h1">{h.title}</h1>
          <p className="mut onb-text">{h.text}</p>
        </div>

        <div className="col onb-body" style={{ gap: 14 }} key={`b${step}`}>
          {step === 1 && <AboutFields d={d} set={set} />}
          {step === 2 && (
            <>
              <HealthFields d={d} set={set} />
              <div className="glass li" style={{ padding: '14px 16px' }}>
                <span className="sq md se">
                  <Icon name="drop" size={19} />
                </span>
                <span className="grow">
                  <span className="t1" style={{ display: 'block' }}>
                    {tr('আমি রক্ত দিতে রাজি', "I'm willing to donate blood")}
                  </span>
                  <span className="t2" style={{ display: 'block' }}>
                    {tr('নাম বা নম্বর কেউ দেখবে না, শুধু এলাকা', 'Nobody sees your name or number, only your area')}
                  </span>
                </span>
                <Switch tone="ember" on={donor} onToggle={() => setDonor((x) => !x)} label={tr('রক্তদাতা', 'Blood donor')} />
              </div>
            </>
          )}
          {step === 3 && (
            <>
              <ContactsFields list={contacts} set={setContacts} />
              <p className="sm mut" style={{ lineHeight: 1.5 }}>
                {tr('১৬২৬৩ (স্বাস্থ্য বাতায়ন) আর ৯৯৯ সবসময় থাকবে।', '16263 (health helpline) and 999 are always included.')}
              </p>
            </>
          )}
          {step === 4 && (
            <div className="glass li" style={{ padding: '14px 16px' }}>
              <span className="sq md si">
                <Icon name="bell" size={19} />
              </span>
              <span className="grow">
                <span className="t1" style={{ display: 'block' }}>
                  {tr('ফোনে নোটিফিকেশন', 'Phone notifications')}
                </span>
                <span className="t2" style={{ display: 'block' }}>
                  {notify ? tr('চালু', 'On') : tr('Browser অনুমতি চাইবে', 'Your browser will ask for permission')}
                </span>
              </span>
              <Switch on={notify} onToggle={toggleNotify} label={tr('ফোনে নোটিফিকেশন', 'Phone notifications')} />
            </div>
          )}
        </div>

        <div className="onb-foot">
          <button className="btn bp" type="submit">
            {step === STEPS ? tr('LifeOps শুরু করুন', 'Open my LifeOps') : tr('পরেরটা', 'Continue')} <Icon name="arrow" size={18} />
          </button>
          {(step === 2 || step === 3) && (
            <button type="button" className="btn bg" onClick={() => next()}>
              {tr('এখন না, পরে দেব', 'Skip for now')}
            </button>
          )}
          <p className="sm mut onb-privacy">
            <Icon name="lock" size={14} /> {tr('সব তথ্য শুধু এই ডিভাইসে থাকে', 'Everything stays on this device')}
          </p>
        </div>
      </form>
    </div>
  );
}

function Welcome({ onStart, onGuest, onDemo }: { onStart: () => void; onGuest: () => void; onDemo: () => void }) {
  const { lang, setLang } = usePrefs();
  const points: { icon: IconName; tone: string; title: string; text: string }[] = [
    {
      icon: 'checklist',
      tone: 'sj',
      title: tr('নোটিশ থেকে প্ল্যান', 'Notices into plans'),
      text: tr('কী করতে হবে, কবের মধ্যে, কী কাগজ লাগবে, ধাপে ধাপে।', 'What to do, by when, and which papers you need, step by step.'),
    },
    {
      icon: 'lock',
      tone: 'si',
      title: tr('কাগজপত্র তৈরি', 'Documents ready'),
      text: tr('NID, সার্টিফিকেট, রসিদ এক ভল্টে, ফোনের ভেতরেই।', 'ID, certificates and receipts in one vault, on your phone.'),
    },
    {
      icon: 'bell',
      tone: 'sb',
      title: tr('সময়মতো মনে করানো', 'Reminders on time'),
      text: tr('শেষ তারিখ, appointment, কিছুই মিস হবে না।', 'Deadlines and appointments, never missed.'),
    },
    {
      icon: 'shield',
      tone: 'se',
      title: tr('বিপদে সাহায্য', 'Help in an emergency'),
      text: tr('৯৯৯, কাছের হাসপাতাল, রক্ত আর Medical ID।', '999, nearby hospitals, blood donors and your Medical ID.'),
    },
  ];
  return (
    <div className="screen onb" data-screen="welcome">
      <div className="wrap onb-wrap welcome">
        <div className="row between onb-top">
          <span className="brand">
            <ShaplaMark size={36} />
            <span className="name" style={{ fontSize: 19 }}>
              LifeOps
            </span>
          </span>
          <div className="seg lang-seg" role="radiogroup" aria-label="Language / ভাষা">
            <button role="radio" aria-checked={lang === 'en'} aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en">
              English
            </button>
            <button role="radio" aria-checked={lang === 'bn'} aria-pressed={lang === 'bn'} onClick={() => setLang('bn')} lang="bn">
              বাংলা
            </button>
          </div>
        </div>

        <div className="welcome-hero">
          <div className="welcome-mark">
            <ShaplaMark size={84} draw />
          </div>
          <h1 className="welcome-title">
            <span className="grad">{slogan()}</span>
          </h1>
          <p className="welcome-sub">
            {tr(
              'ভর্তি, পাসপোর্ট, চাকরি বা হাসপাতাল: অফিসিয়াল কাজের নোটিশ বুঝে সহজ ধাপে সাজিয়ে দেয়, আর বিপদে পাশে থাকে।',
              'Admissions, passports, jobs, hospital visits. LifeOps turns official paperwork into clear steps, and stands by you in an emergency.',
            )}
          </p>
        </div>

        <ul className="welcome-points">
          {points.map((p) => (
            <li key={p.title} className="glass">
              <span className={`sq md ${p.tone}`}>
                <Icon name={p.icon} size={19} />
              </span>
              <span>
                <b>{p.title}</b>
                <span className="t2">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="onb-foot">
          <button className="btn bp" onClick={onStart} data-autofocus>
            {tr('শুরু করুন', 'Get started')} <Icon name="arrow" size={18} />
          </button>
          <button className="btn bg" onClick={onGuest}>
            <Icon name="user" size={19} /> {tr('অতিথি হিসেবে চালিয়ে যান', 'Continue as guest')}
          </button>
          <button className="welcome-alt" onClick={onDemo}>
            {tr('নমুনা তথ্য দিয়ে ডেমো দেখুন', 'Or explore a demo with sample data')}
          </button>
          <p className="sm mut onb-privacy">
            <Icon name="lock" size={14} /> {tr('Sign up লাগে না · সব তথ্য এই ডিভাইসে থাকে', 'No sign-up needed · everything stays on this device')}
          </p>
        </div>
      </div>
    </div>
  );
}
