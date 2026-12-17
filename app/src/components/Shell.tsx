import { useEffect, useState } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useStore } from '../state/store';
import { Icon, type IconName } from './Icon';
import { Brand, ShaplaMark } from './Logo';
import { Palette, openPalette, shortcutLabel } from './Palette';
import { Tour, openTour } from './Guide';
import { prefersReducedMotion } from '../lib/device';
import { applyDocument, slogan, tr } from '../lib/i18n';
import { useReminders } from '../lib/remind';
import { Onboarding } from './Onboarding';
import { PlanMaker } from './PlanMaker';
import { ProfileSheet, Settings, openSettings } from './Settings';
import { AccountSheet, AvatarFace, openAccount } from './Account';
import { CloudSheet, ConflictSheet, useCloudSync } from './Cloud';
import { displayName } from '../state/account';
import { useOnline } from '../lib/nearby';
import { vibrate } from '../lib/device';

const tabs = (): { to: string; label: string; icon: IconName; match: (p: string) => boolean }[] => [
  { to: '/', label: tr('হোম', 'Home'), icon: 'home', match: (p) => p === '/' },
  { to: '/plans', label: tr('প্ল্যান', 'Plans'), icon: 'checklist', match: (p) => p.startsWith('/plans') || p.startsWith('/plan/') || p === '/scan' },
  { to: '/timeline', label: tr('টাইমলাইন', 'Timeline'), icon: 'calendar', match: (p) => p.startsWith('/timeline') },
  { to: '/vault', label: tr('ভল্ট', 'Vault'), icon: 'lock', match: (p) => p.startsWith('/vault') },
];
/** routes that show the bottom tab bar on phones */
const TAB_ROUTES = ['/', '/plans', '/timeline', '/vault'];

export const isCrisisPath = (p: string) => p.startsWith('/sos');

export function Shell() {
  const { state } = useStore();
  if (state.mode === 'setup')
    return (
      <div className="app onboarding">
        <Aurora crisis={false} />
        <Onboarding />
      </div>
    );
  return <AppShell />;
}

function AppShell() {
  const { pathname } = useLocation();
  const crisis = isCrisisPath(pathname);
  const showNav = TAB_ROUTES.includes(pathname);

  // the page background and browser chrome follow the mode (night ↔ crisis)
  useEffect(() => {
    document.documentElement.dataset.mode = crisis ? 'crisis' : 'plan';
    applyDocument();
  }, [crisis]);

  // remember where to return to when leaving crisis mode
  useEffect(() => {
    if (!crisis) sessionStorage.setItem('lifeops.lastCalm', pathname);
  }, [crisis, pathname]);

  useSpotlight();
  useReminders();
  useCloudSync();
  const online = useOnline();

  return (
    <div className={`app${crisis ? ' is-crisis' : ''}${online ? '' : ' is-offline'}`}>
      <a className="skip" href="#main">
        {tr('মূল অংশে যান', 'Skip to content')}
      </a>
      <Aurora crisis={crisis} />
      {!online && (
        <div className="offline-pill" role="status">
          <span className="dot" aria-hidden="true" />
          <span className="txt">{tr('অফলাইন · তথ্য আর ৯৯৯ চলবে', 'Offline · your data and 999 still work')}</span>
        </div>
      )}
      {!crisis && <Sidebar pathname={pathname} />}
      <main className="main" id="main">
        <Outlet />
      </main>
      {showNav && <BottomNav pathname={pathname} />}
      <Tour />
      <Palette />
      <Settings />
      <ProfileSheet />
      <AccountSheet />
      <CloudSheet />
      <ConflictSheet />
      <PlanMaker />
      <Intro crisis={crisis} />
      <ScrollRestoration />
    </div>
  );
}

function Aurora({ crisis }: { crisis: boolean }) {
  return (
    <div className={`aurora${crisis ? ' crisis' : ''}`} aria-hidden="true">
      <div className="blob b1" />
      <div className="blob b2" />
      <div className="blob b3" />
      <div className="dots" />
    </div>
  );
}

function BottomNav({ pathname }: { pathname: string }) {
  const TABS = tabs();
  const [home, plans, timeline, vault] = TABS;
  const item = (t: (typeof TABS)[number]) => {
    const on = t.match(pathname);
    return (
      <Link to={t.to} className={on ? 'on' : undefined} aria-current={on ? 'page' : undefined} onClick={() => !on && vibrate(8)}>
        <Icon name={t.icon} />
        {t.label}
      </Link>
    );
  };
  return (
    <nav className="nav" aria-label={tr('মূল মেনু', 'Main menu')}>
      {item(home)}
      {item(plans)}
      <Link to="/sos" className="sos" onClick={() => vibrate(30)} aria-label={tr('জরুরি সাহায্য', 'Emergency help')}>
        SOS
      </Link>
      {item(timeline)}
      {item(vault)}
    </nav>
  );
}

function Sidebar({ pathname }: { pathname: string }) {
  const { state } = useStore();
  return (
    <aside className="side" aria-label={tr('পাশের মেনু', 'Sidebar')}>
      <Link to="/" aria-label={tr('LifeOps হোম', 'LifeOps home')}>
        <Brand />
      </Link>
      <button className="side-search" onClick={openPalette} title={tr('খুঁজুন', 'Search')}>
        <Icon name="search" size={18} />
        <span className="grow">{tr('খুঁজুন', 'Search')}</span>
        <kbd className="kbd">{shortcutLabel()}</kbd>
      </button>
      <nav className="side-nav" aria-label={tr('মূল মেনু', 'Main menu')}>
        {tabs().map((t) => {
          const on = t.match(pathname);
          return (
            <Link key={t.to} to={t.to} title={t.label} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
              <Icon name={t.icon} />
              {t.label}
            </Link>
          );
        })}
      </nav>
      <Link to="/sos" className="side-sos" title={tr('জরুরি সাহায্য', 'Emergency help')}>
        <span className="dot">SOS</span>
        <span>
          <b>{tr('জরুরি সাহায্য', 'Emergency help')}</b>
          <small>{tr('৯৯৯ · হাসপাতাল · রক্ত', '999 · Hospital · Blood')}</small>
        </span>
      </Link>
      <div className="side-foot">
        <div className="side-tools">
          <button className="side-help" onClick={openTour} title={tr('LifeOps কীভাবে চলে', 'How LifeOps works')}>
            <Icon name="info" size={18} />
            <span>{tr('কীভাবে চলে', 'How it works')}</span>
          </button>
          <button className="side-help" onClick={openSettings} title={tr('সেটিংস', 'Settings')}>
            <Icon name="settings" size={18} />
            <span>{tr('সেটিংস', 'Settings')}</span>
          </button>
        </div>
        <button className="me glass press" onClick={openAccount} aria-label={tr('অ্যাকাউন্ট', 'Account')}>
          <span className="avatar">
            <AvatarFace profile={state.profile} />
          </span>
          <span className="grow">
            <span className="t1" style={{ display: 'block' }}>
              {displayName(state.profile)}
            </span>
            <span className="t2" style={{ display: 'block' }}>
              {state.profile.area || (state.mode === 'guest' ? tr('তথ্য যোগ করুন', 'Add your details') : '')}
            </span>
          </span>
        </button>
        <p className="demo-note">
          {state.mode === 'demo'
            ? tr('ডেমো · নমুনা তথ্য। সব তথ্য শুধু এই ডিভাইসে থাকে।', 'Demo · sample data. Everything stays on this device.')
            : state.mode === 'guest'
              ? tr('অতিথি · সব তথ্য শুধু এই ডিভাইসে থাকে।', 'Guest · everything stays on this device.')
              : tr('আপনার তথ্য শুধু এই ডিভাইসে থাকে।', 'Your information stays on this device.')}
        </p>
      </div>
    </aside>
  );
}

/** A one-time-per-session reveal of the shapla mark. Never in crisis mode: help must not wait. */
function Intro({ crisis }: { crisis: boolean }) {
  const [show, setShow] = useState(() => !crisis && !sessionStorage.getItem('lifeops.intro') && !prefersReducedMotion());
  useEffect(() => {
    if (!show) return;
    sessionStorage.setItem('lifeops.intro', '1');
    const t = setTimeout(() => setShow(false), 1900);
    return () => clearTimeout(t);
  }, [show]);
  if (!show) return null;
  return (
    <div className="intro" aria-hidden="true">
      <div className="intro-glow" />
      <ShaplaMark size={96} draw />
      <div className="intro-word">LifeOps</div>
      <div className="intro-tag">{slogan()}</div>
    </div>
  );
}

/** Desktop only: a soft light follows the pointer across glass surfaces. */
function useSpotlight() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || prefersReducedMotion()) return;
    let lit: HTMLElement | null = null;
    let frame = 0;
    let last: PointerEvent | null = null;
    const paint = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      const el = (e.target instanceof Element ? e.target.closest<HTMLElement>('.glass, .holo') : null) ?? null;
      if (el !== lit) {
        lit?.style.setProperty('--lit', '0');
        lit = el;
      }
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
      el.style.setProperty('--lit', '1');
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      lit?.style.setProperty('--lit', '0');
      lit = null;
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, []);
}
