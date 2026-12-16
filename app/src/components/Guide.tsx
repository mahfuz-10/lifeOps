import { useEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../lib/device';
import { slogan, tr } from '../lib/i18n';
import { useStore } from '../state/store';
import { bn } from '../lib/bn';
import { Icon, type IconName } from './Icon';
import { ShaplaMark } from './Logo';
import { Sheet } from './Sheet';

/* ============ "how it works": a short tour + one tip per screen ============ */

const TOUR_EVENT = 'lifeops:tour';
/** Re-open the tour from anywhere (sidebar, vault, search). */
export const openTour = () => window.dispatchEvent(new Event(TOUR_EVENT));

/* ---- dismissed tips live apart from the demo data, so "reset demo" keeps them ---- */
const TIPS_KEY = 'lifeops.tips';
const TIPS_EVENT = 'lifeops:tips';
const readTips = (): string[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TIPS_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
export const resetTips = () => {
  localStorage.removeItem(TIPS_KEY);
  window.dispatchEvent(new Event(TIPS_EVENT));
};
function useTip(id: string): [boolean, () => void] {
  const [seen, setSeen] = useState(() => readTips().includes(id));
  useEffect(() => {
    const sync = () => setSeen(readTips().includes(id));
    window.addEventListener(TIPS_EVENT, sync);
    return () => window.removeEventListener(TIPS_EVENT, sync);
  }, [id]);
  const dismiss = () => {
    const list = readTips();
    if (!list.includes(id)) localStorage.setItem(TIPS_KEY, JSON.stringify([...list, id]));
    setSeen(true);
  };
  return [!seen, dismiss];
}

/**
 * A one-time card at the top of a screen: what this screen is for, in one or two lines,
 * plus the two or three things you can do here.
 */
export function PageTip({
  id,
  icon,
  tone = 'sj',
  title,
  children,
  points,
  crisis,
}: {
  id: string;
  icon: IconName;
  tone?: string;
  title: string;
  children: ReactNode;
  points?: { icon: IconName; text: string }[];
  crisis?: boolean;
}) {
  const { state } = useStore();
  const [show, dismiss] = useTip(id);
  const [leaving, setLeaving] = useState(false);
  // wait for the first-run tour to finish before teaching screen by screen
  if (!show || !state.welcomed) return null;
  const close = () => {
    if (prefersReducedMotion()) return dismiss();
    setLeaving(true);
    setTimeout(dismiss, 220);
  };
  return (
    <aside className={`glass tip${crisis ? ' crisis' : ''}${leaving ? ' out' : ''}`} aria-label={tr(`${title}: কীভাবে ব্যবহার করবেন`, `${title}: how to use it`)}>
      <div className="tip-head">
        <span className={`sq md ${tone}`}>
          <Icon name={icon} size={19} />
        </span>
        <div className="grow">
          <div className="tip-eyebrow">{tr('এই পাতায়', 'On this page')}</div>
          <div className="t1">{title}</div>
        </div>
        <button className="ib sm tip-x" onClick={close} aria-label={tr('গাইড বন্ধ করুন', 'Close tip')}>
          <Icon name="close" size={17} />
        </button>
      </div>
      <p className="tip-text">{children}</p>
      {points && (
        <ul className="tip-points">
          {points.map((p) => (
            <li key={p.text}>
              <Icon name={p.icon} size={15} />
              {p.text}
            </li>
          ))}
        </ul>
      )}
      <div className="tip-foot">
        <button className="tip-more" onClick={openTour}>
          <Icon name="info" size={15} /> {tr('পুরো app কীভাবে চলে', 'How the app works')}
        </button>
        <button className="tip-ok" onClick={close}>
          {tr('বুঝেছি', 'Got it')}
        </button>
      </div>
    </aside>
  );
}

/* ---------------- the tour ---------------- */

interface Slide {
  key: string;
  eyebrow: string;
  title: ReactNode;
  text: string;
  art: ReactNode;
  tone: 'jade' | 'iris' | 'sky' | 'ember' | 'holo';
}

const Tile = ({ icon, tone, label, delay = 0 }: { icon: IconName; tone: string; label?: string; delay?: number }) => (
  <span className="art-tile" style={{ animationDelay: `${delay}ms` }}>
    <span className={`sq lg ${tone}`}>
      <Icon name={icon} size={22} />
    </span>
    {label && <span className="art-label">{label}</span>}
  </span>
);
const Arrow = ({ delay = 0 }: { delay?: number }) => (
  <span className="art-arrow" style={{ animationDelay: `${delay}ms` }} aria-hidden="true">
    <Icon name="arrow" size={18} />
  </span>
);

const slides = (): Slide[] => [
  {
    key: 'what',
    eyebrow: tr('LifeOps কী', 'What is LifeOps'),
    title: <span className="grad">{slogan()}</span>,
    text: tr(
      'ভর্তি, পাসপোর্ট, হাসপাতাল, চাকরির আবেদন… যেসব কাজে নোটিশ বুঝতে, কাগজ জোগাড় করতে আর তারিখ মনে রাখতে হয়, সেগুলো ধাপে ধাপে সহজ করে দেয়।',
      'Admissions, passports, hospital visits, job applications: anything that means reading a notice, gathering papers and remembering dates, made simple, one step at a time.',
    ),
    art: (
      <div className="art art-hero">
        <ShaplaMark size={88} draw />
      </div>
    ),
    tone: 'holo',
  },
  {
    key: 'plan',
    eyebrow: tr('১ · নোটিশ থেকে প্ল্যান', '1 · Notice to plan'),
    title: tr('নোটিশ দিন, ধাপগুলো পান', 'Share a notice, get the steps'),
    text: tr(
      'নোটিশের ছবি বা PDF দিন, অথবা টেমপ্লেট থেকে প্ল্যান বানান। কী করতে হবে, কবের মধ্যে, কত টাকা, কী কাগজ লাগবে, সব ধাপে ধাপে সাজানো থাকবে।',
      'Add a photo or PDF of a notice, or start from a template. What to do, by when, the fee and the papers you need, all laid out step by step.',
    ),
    art: (
      <div className="art">
        <Tile icon="file" tone="sb" label={tr('নোটিশ', 'Notice')} />
        <Arrow delay={150} />
        <Tile icon="sparkle" tone="si" label={tr('পড়ে বোঝে', 'Understands')} delay={250} />
        <Arrow delay={400} />
        <Tile icon="checklist" tone="sj" label={tr('ধাপে ধাপে', 'Steps')} delay={500} />
      </div>
    ),
    tone: 'jade',
  },
  {
    key: 'vault',
    eyebrow: tr('২ · ভল্ট', '2 · Vault'),
    title: tr('কাগজপত্র এক জায়গায়', 'Your papers in one place'),
    text: tr(
      'NID, নম্বরপত্র, ছবি, রসিদ ভল্টে রাখুন, ফাইলসহ, ফোনের ভেতরেই। কোন কাজে কোন কাগজ লাগবে আর কোনটা এখনো নেই, app নিজেই মিলিয়ে বলে দেবে।',
      'Keep your ID, transcripts, photos and receipts in the vault, files included, right on your phone. LifeOps tells you which paper each task needs and what is still missing.',
    ),
    art: (
      <div className="art">
        <Tile icon="idcard" tone="sj" label={tr('আছে', 'Ready')} />
        <Tile icon="file" tone="sj" label={tr('আছে', 'Ready')} delay={120} />
        <Tile icon="plus" tone="ss" label={tr('নেই', 'Missing')} delay={240} />
      </div>
    ),
    tone: 'iris',
  },
  {
    key: 'time',
    eyebrow: tr('৩ · টাইমলাইন', '3 · Timeline'),
    title: tr('কোনো তারিখ মিস হবে না', 'Never miss a date'),
    text: tr(
      'শেষ তারিখ, রিমাইন্ডার আর appointment এক ক্যালেন্ডারে। লাল মানে শেষ তারিখ, বেগুনি রিমাইন্ডার, নীল appointment। সময়ের আগে ফোনে মনে করিয়ে দেবে।',
      'Deadlines, reminders and appointments on one calendar. Red is a deadline, purple a reminder, blue an appointment. You get an alert before each one.',
    ),
    art: (
      <div className="art">
        <Tile icon="clock" tone="se" label={tr('শেষ তারিখ', 'Deadline')} />
        <Tile icon="bell" tone="si" label={tr('রিমাইন্ডার', 'Reminder')} delay={120} />
        <Tile icon="calendar" tone="sb" label={tr('appointment', 'Appointment')} delay={240} />
      </div>
    ),
    tone: 'sky',
  },
  {
    key: 'sos',
    eyebrow: tr('৪ · জরুরি সাহায্য', '4 · Emergency help'),
    title: tr('বিপদে এক ট্যাপ', 'One tap in an emergency'),
    text: tr(
      'লাল SOS বোতাম সব পাতায় থাকে। ৯৯৯ বোতাম ৩ সেকেন্ড চেপে ধরলে কল যায়, ভুল করে ছুঁলে যায় না। কাছের হাসপাতাল, রক্ত, Medical ID আর পরিবারকে লোকেশন পাঠানো, সব এক জায়গায়।',
      'The red SOS button is on every screen. Hold 999 for 3 seconds to call; an accidental touch does nothing. Nearby hospitals, blood, your Medical ID and sharing your location with family, all in one place.',
    ),
    art: (
      <div className="art">
        <span className="art-sos" aria-hidden="true">
          {tr('৯৯৯', '999')}
        </span>
        <Tile icon="hospital" tone="se" label={tr('হাসপাতাল', 'Hospital')} delay={150} />
        <Tile icon="drop" tone="se" label={tr('রক্ত', 'Blood')} delay={270} />
      </div>
    ),
    tone: 'ember',
  },
];

/** First launch (and on demand): five short slides that explain what each part is for. */
export function Tour() {
  const { state, dispatch } = useStore();
  const [manual, setManual] = useState(false);
  const [i, setI] = useState(0);
  const open = !state.welcomed || manual;
  const SLIDES = slides();
  const last = i === SLIDES.length - 1;
  const s = SLIDES[i];
  const drag = useRef<{ x: number; dx: number } | null>(null);

  useEffect(() => {
    const show = () => {
      setI(0);
      setManual(true);
    };
    window.addEventListener(TOUR_EVENT, show);
    return () => window.removeEventListener(TOUR_EVENT, show);
  }, []);

  const close = () => {
    if (!state.welcomed) dispatch({ type: 'welcome' });
    setManual(false);
    setTimeout(() => setI(0), 250);
  };
  const go = (n: number) => setI(Math.max(0, Math.min(SLIDES.length - 1, n)));

  return (
    <Sheet open={open} onClose={close} label={tr('LifeOps কীভাবে চলে', 'How LifeOps works')}>
      <div
        className={`tour t-${s.tone}`}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') go(i + 1);
          if (e.key === 'ArrowLeft') go(i - 1);
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') drag.current = { x: e.clientX, dx: 0 };
        }}
        onPointerMove={(e) => {
          if (drag.current) drag.current.dx = e.clientX - drag.current.x;
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          if (d && Math.abs(d.dx) > 50) go(i + (d.dx < 0 ? 1 : -1));
        }}
      >
        <div className="row between">
          <span className="tour-step">
            {bn(i + 1)}/{bn(SLIDES.length)}
          </span>
          {!last && (
            <button className="tour-skip" onClick={close}>
              {tr('এড়িয়ে যান', 'Skip')}
            </button>
          )}
        </div>

        <div className="tour-slide" key={s.key} aria-live="polite">
          <div className="tour-art">{s.art}</div>
          <div className="tour-eyebrow">{s.eyebrow}</div>
          <h2 className="tour-title">{s.title}</h2>
          <p className="tour-text">{s.text}</p>
          {last && (
            <div className="glass welcome-note">
              <span className="sq si md">
                <Icon name="info" size={20} />
              </span>
              <span className="sm" style={{ lineHeight: 1.5 }}>
                {state.mode === 'demo'
                  ? tr(
                      'এটা ডেমো: নাম, নোটিশ আর তারিখগুলো নমুনা। সেটিংস থেকে নিজের তথ্য দিয়ে শুরু করতে পারবেন। সত্যিকারের বিপদে সরাসরি ৯৯৯-এ কল করুন।',
                      'This is the demo: names, notices and dates are samples. Start with your own details from Settings any time. In a real emergency, call 999 directly.',
                    )
                  : tr(
                      'আপনার দেওয়া কিছুই কোথাও পাঠানো হয় না, সব এই ডিভাইসে থাকে। সত্যিকারের বিপদে সরাসরি ৯৯৯-এ কল করুন।',
                      'Nothing you enter is sent anywhere; it all stays on this device. In a real emergency, call 999 directly.',
                    )}
              </span>
            </div>
          )}
        </div>

        <div className="tour-dots" role="tablist" aria-label={tr('ধাপ', 'Steps')}>
          {SLIDES.map((x, n) => (
            <button
              key={x.key}
              role="tab"
              aria-selected={n === i}
              aria-label={`${bn(n + 1)}: ${x.eyebrow}`}
              className={n === i ? 'on' : n < i ? 'past' : undefined}
              onClick={() => go(n)}
            />
          ))}
        </div>

        <div className="row" style={{ gap: 10 }}>
          {i > 0 && (
            <button className="btn bg auto" onClick={() => go(i - 1)} aria-label={tr('আগেরটা', 'Previous')}>
              <Icon name="back" size={18} />
            </button>
          )}
          <button className="btn bp" style={{ flex: 1 }} onClick={() => (last ? close() : go(i + 1))} data-autofocus>
            {last ? tr('শুরু করি', "Let's go") : i === 0 ? tr('দেখে নিই', 'Show me') : tr('পরেরটা', 'Next')} <Icon name="arrow" size={18} />
          </button>
        </div>
      </div>
    </Sheet>
  );
}
