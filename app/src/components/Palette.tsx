import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router';
import { bn, clock, dayMonthShort, daysAhead, daysLeft } from '../lib/bn';
import { doneLabel, eventLabel, planView, upcoming } from '../state/derive';
import { tr } from '../lib/i18n';
import { openPlanMaker } from './PlanMaker';
import { openSettings } from './Settings';
import { openAccount } from './Account';
import { guides } from '../state/guides';
import { useNow, useStore } from '../state/store';
import { Icon, type IconName } from './Icon';
import { MedicalIdSheet } from './MedicalId';
import { Sheet } from './Sheet';
import { openTour } from './Guide';

const OPEN_EVENT = 'lifeops:palette';
/** Open the command palette from anywhere (buttons, shortcuts). */
export const openPalette = () => window.dispatchEvent(new Event(OPEN_EVENT));

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const shortcutLabel = () => (isMac() ? '⌘K' : 'Ctrl K');

type GroupId = 'sos' | 'do' | 'page' | 'plan' | 'doc' | 'soon' | 'guide';
const groupName = (g: GroupId) =>
  ({
    sos: tr('জরুরি', 'Emergency'),
    do: tr('কাজ', 'Actions'),
    page: tr('পাতা', 'Pages'),
    plan: tr('প্ল্যান', 'Plans'),
    doc: tr('কাগজপত্র', 'Documents'),
    soon: tr('সামনে', 'Coming up'),
    guide: tr('গাইড', 'Guides'),
  })[g];

interface Item {
  id: string;
  group: GroupId;
  title: string;
  sub?: string;
  icon: IconName;
  tone: string;
  keys?: string;
  run: () => void;
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * One search box for the whole app: jump to a plan, a paper, a date, a guide,
 * or straight to emergency help. ⌘K / Ctrl K or "/" opens it.
 */
export function Palette() {
  const { state } = useStore();
  const now = useNow();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [medOpen, setMedOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const show = () => {
      setQ('');
      setActive(0);
      setOpen(true);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable="true"]');
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => {
          if (!o) {
            setQ('');
            setActive(0);
          }
          return !o;
        });
      } else if (e.key === '/' && !typing && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener(OPEN_EVENT, show);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => navigate(to);
    const blood = state.profile.blood;
    const list: Item[] = [
      {
        id: 'sos',
        group: 'sos',
        title: tr('জরুরি সাহায্য · ৯৯৯', 'Emergency help · 999'),
        sub: tr('চেপে ধরে কল, হাসপাতাল, রক্ত', 'Hold to call, hospitals, blood'),
        icon: 'shield',
        tone: 'se',
        keys: 'sos 999 জরুরি বিপদ emergency পুলিশ police অ্যাম্বুলেন্স ambulance',
        run: go('/sos'),
      },
      {
        id: 'blood',
        group: 'sos',
        title: tr('রক্ত খুঁজুন', 'Find blood'),
        sub: blood ? tr(`আপনার গ্রুপ ${blood}`, `Your group: ${blood}`) : undefined,
        icon: 'drop',
        tone: 'se',
        keys: 'রক্ত blood donor ডোনার',
        run: go('/sos/blood'),
      },
      {
        id: 'hospital',
        group: 'sos',
        title: tr('কাছের হাসপাতাল', 'Nearby hospitals'),
        sub: tr('ম্যাপে রাস্তা দেখুন', 'Directions on the map'),
        icon: 'hospital',
        tone: 'se',
        keys: 'হাসপাতাল hospital map ম্যাপ ফার্মেসি pharmacy',
        run: go('/sos/map/hospital'),
      },
      {
        id: 'medid',
        group: 'sos',
        title: tr('Medical ID দেখান', 'Show Medical ID'),
        sub: `${blood || '?'} · QR`,
        icon: 'qr',
        tone: 'si',
        keys: 'medical id qr অ্যালার্জি allergy রক্তের গ্রুপ blood group',
        run: () => setMedOpen(true),
      },
      {
        id: 'new-plan',
        group: 'do',
        title: tr('নতুন প্ল্যান তৈরি করুন', 'Create a new plan'),
        sub: tr('টেমপ্লেট বা নিজের মতো', 'From a template or from scratch'),
        icon: 'plus',
        tone: 'sj',
        keys: 'new plan নতুন প্ল্যান create template টেমপ্লেট',
        run: () => openPlanMaker(),
      },
      {
        id: 'scan',
        group: 'do',
        title: tr('নোটিশ স্ক্যান করুন', 'Scan a notice'),
        sub: tr('ছবি বা PDF থেকে প্ল্যান', 'Turn a photo or PDF into a plan'),
        icon: 'scan',
        tone: 'sj',
        keys: 'scan স্ক্যান notice নোটিশ pdf ছবি photo',
        run: go('/scan'),
      },
      {
        id: 'add-event',
        group: 'do',
        title: tr('নতুন তারিখ যোগ করুন', 'Add a date'),
        sub: tr('রিমাইন্ডার বা appointment', 'Reminder or appointment'),
        icon: 'calendar',
        tone: 'sb',
        keys: 'তারিখ date রিমাইন্ডার reminder appointment যোগ add event',
        run: go('/timeline?add=1'),
      },
      {
        id: 'account',
        group: 'do',
        title: tr('অ্যাকাউন্ট', 'Account'),
        sub: tr('প্রোফাইল, Medical ID, backup', 'Profile, Medical ID, backup'),
        icon: 'user',
        tone: 'sj',
        keys: 'account অ্যাকাউন্ট profile প্রোফাইল backup ব্যাকআপ restore medical guest অতিথি',
        run: openAccount,
      },
      {
        id: 'settings',
        group: 'do',
        title: tr('সেটিংস', 'Settings'),
        sub: tr('ভাষা, থিম, রিমাইন্ডার, প্রোফাইল', 'Language, theme, reminders, profile'),
        icon: 'settings',
        tone: 'si',
        keys: 'settings সেটিংস language ভাষা english bangla বাংলা theme থিম dark light ডার্ক লাইট notification profile প্রোফাইল',
        run: openSettings,
      },
      { id: 'home', group: 'page', title: tr('হোম', 'Home'), icon: 'home', tone: 'sj', keys: 'home হোম', run: go('/') },
      { id: 'plans', group: 'page', title: tr('প্ল্যান', 'Plans'), icon: 'checklist', tone: 'sj', keys: 'plans প্ল্যান guide গাইড', run: go('/plans') },
      { id: 'timeline', group: 'page', title: tr('টাইমলাইন', 'Timeline'), icon: 'calendar', tone: 'sb', keys: 'timeline টাইমলাইন calendar ক্যালেন্ডার', run: go('/timeline') },
      {
        id: 'tour',
        group: 'page',
        title: tr('LifeOps কীভাবে চলে', 'How LifeOps works'),
        sub: tr('৫টা ছোট ধাপে পুরো app', 'The whole app in 5 short steps'),
        icon: 'info',
        tone: 'si',
        keys: 'help সাহায্য গাইড কীভাবে tour শিখুন learn',
        run: openTour,
      },
      { id: 'vault', group: 'page', title: tr('ভল্ট', 'Vault'), icon: 'lock', tone: 'si', keys: 'vault ভল্ট কাগজ document', run: go('/vault') },
    ];
    for (const p of state.plans) {
      const v = planView(p, state.docs, now);
      const step = Math.min(v.done + 1, v.total);
      list.push({
        id: `plan-${p.id}`,
        group: 'plan',
        title: p.short,
        sub: `${tr(`ধাপ ${bn(step)}/${bn(v.total)}`, `Step ${step}/${v.total}`)} · ${v.applied ? doneLabel(p) : daysLeft(p.deadline, now)}`,
        icon: p.icon,
        tone: v.urgent ? 'ss' : 'sj',
        keys: `${p.label} plan প্ল্যান`,
        run: go(`/plan/${p.id}`),
      });
    }
    for (const d of state.docs)
      list.push({
        id: `doc-${d.id}`,
        group: 'doc',
        title: d.title,
        sub: d.addedAt ? `${d.format ?? ''} · ${tr('ভল্টে আছে', 'In your vault')}` : tr('এখনো নেই · যোগ করুন', 'Missing · add it'),
        icon: d.addedAt ? 'file' : 'plus',
        tone: d.addedAt ? 'sj' : 'ss',
        keys: `${d.kind} কাগজ document`,
        run: go('/vault'),
      });
    for (const e of upcoming(state.events, now).slice(0, 6))
      list.push({
        id: `ev-${e.id}`,
        group: 'soon',
        title: e.title,
        sub: `${dayMonthShort(e.at)} · ${daysAhead(e.at, now)}${e.allDay ? '' : ' · ' + clock(e.at)}`,
        icon: e.type === 'appointment' ? 'calendar' : e.type === 'deadline' ? 'clock' : 'bell',
        tone: e.type === 'deadline' ? 'se' : e.type === 'appointment' ? 'sb' : 'si',
        keys: eventLabel(e.type),
        run: go(e.link ?? '/timeline'),
      });
    for (const g of guides())
      list.push({ id: `guide-${g.id}`, group: 'guide', title: g.title, sub: g.sub, icon: g.icon, tone: g.tone, keys: g.keys, run: go(`/plans?start=${g.id}`) });
    return list;
  }, [state, now, navigate]);

  const results = useMemo(() => {
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return items.filter((i) => i.group !== 'guide' && i.group !== 'page' && i.group !== 'doc');
    return items.filter((i) => {
      const hay = norm(`${i.title} ${i.sub ?? ''} ${i.keys ?? ''} ${groupName(i.group)}`);
      return words.every((w) => hay.includes(w));
    });
  }, [items, q]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (i: Item | undefined) => {
    if (!i) return;
    setOpen(false);
    // let the sheet start closing before the next screen animates in
    setTimeout(i.run, 60);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[active]);
    }
  };

  let lastGroup = '';
  return (
    <>
      <Sheet open={open} onClose={() => setOpen(false)} label={tr('খুঁজুন', 'Search')}>
        <div className="pal-box glass">
          <Icon name="search" size={20} />
          <input
            className="pal-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder={tr('প্ল্যান, কাগজ, তারিখ বা কাজ খুঁজুন…', 'Search plans, documents, dates or actions…')}
            aria-label={tr('খুঁজুন', 'Search')}
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            aria-activedescendant={results[active] ? `pal-${results[active].id}` : undefined}
            autoComplete="off"
            enterKeyHint="go"
            data-autofocus
          />
          <kbd className="kbd only-fine">esc</kbd>
        </div>
        <div className="pal-list" id="pal-list" role="listbox" aria-label={tr('ফলাফল', 'Results')} ref={listRef}>
          {results.length === 0 && (
            <div className="pal-empty">
              <Icon name="search" size={26} />
              <div className="t1">{tr(`“${q}” পাওয়া গেল না`, `No results for “${q}”`)}</div>
              <div className="t2">{tr('অন্য শব্দে খুঁজুন, বা হোমে প্রশ্নটা লিখুন।', 'Try other words, or ask on the home screen.')}</div>
            </div>
          )}
          {results.map((r, i) => {
            const head = r.group !== lastGroup;
            lastGroup = r.group;
            return (
              <Fragment key={r.id}>
                {head && <div className="pal-group">{groupName(r.group)}</div>}
                <div
                  id={`pal-${r.id}`}
                  data-i={i}
                  role="option"
                  aria-selected={i === active}
                  className={`pal-item${i === active ? ' on' : ''}${r.group === 'sos' ? ' danger' : ''}`}
                  onMouseMove={() => i !== active && setActive(i)}
                  onClick={() => choose(r)}
                >
                  <span className={`sq md ${r.tone}`}>
                    <Icon name={r.icon} size={19} />
                  </span>
                  <span className="grow">
                    <span className="t1" style={{ display: 'block' }}>
                      {r.title}
                    </span>
                    {r.sub && (
                      <span className="t2" style={{ display: 'block' }}>
                        {r.sub}
                      </span>
                    )}
                  </span>
                  <span className="pal-go" aria-hidden="true">
                    <Icon name="arrow" size={16} />
                  </span>
                </div>
              </Fragment>
            );
          })}
        </div>
        <div className="pal-foot only-fine" aria-hidden="true">
          <span>
            <kbd className="kbd">↑</kbd>
            <kbd className="kbd">↓</kbd> {tr('বাছুন', 'select')}
          </span>
          <span>
            <kbd className="kbd">↵</kbd> {tr('খুলুন', 'open')}
          </span>
          <span>
            <kbd className="kbd">{shortcutLabel()}</kbd> {tr('যেকোনো জায়গা থেকে', 'from anywhere')}
          </span>
        </div>
      </Sheet>
      <MedicalIdSheet open={medOpen} onClose={() => setMedOpen(false)} />
    </>
  );
}
