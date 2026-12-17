import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Icon } from './Icon';
import { tr } from '../lib/i18n';

/** Go back inside the app when there is history, otherwise to a sensible parent. */
export function useBack(fallback = '/') {
  const navigate = useNavigate();
  const location = useLocation();
  return () => {
    if (location.key !== 'default') navigate(-1);
    else navigate(fallback, { replace: true });
  };
}

export function BackButton({ fallback = '/', label, style }: { fallback?: string; label?: string; style?: React.CSSProperties }) {
  const back = useBack(fallback);
  return (
    <button className="ib" aria-label={label ?? tr('ফিরে যান', 'Go back')} onClick={back} style={style}>
      <Icon name="back" />
    </button>
  );
}

export function TopBar({ left, title, right, heading }: { left?: ReactNode; title?: ReactNode; right?: ReactNode; heading?: boolean }) {
  return (
    <header className="topbar">
      {left ?? <span className="spacer" />}
      {title !== undefined && (heading ? <h1 className="title">{title}</h1> : <div className="title">{title}</div>)}
      {right ?? <span className="spacer" />}
    </header>
  );
}

export function SectionHead({ title, link, aside, id }: { title: string; link?: { to: string; label: string }; aside?: ReactNode; id?: string }) {
  return (
    <div className="sec">
      <h2 id={id}>{title}</h2>
      {link ? (
        <Link className="link" to={link.to}>
          {link.label}
        </Link>
      ) : (
        aside && <span className="sm mut">{aside}</span>
      )}
    </div>
  );
}

export function Switch({ on, onToggle, label, tone }: { on: boolean; onToggle: () => void; label: string; tone?: 'ember' }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`switch${tone ? ' ' + tone : ''}`} onClick={onToggle} />;
}

/** The small square status marks used in checklists. */
export function Mini({ kind, children }: { kind: 'ok' | 'warn' | 'ai' | 'off'; children?: ReactNode }) {
  return (
    <span className={`mini ${kind}`} aria-hidden="true">
      {children ?? (kind === 'ok' ? <Icon name="check" size={14} stroke={3} /> : kind === 'warn' ? '!' : null)}
    </span>
  );
}

export function Check({ size = 16, stroke = 3 }: { size?: number; stroke?: number }) {
  return <Icon name="check" size={size} stroke={stroke} />;
}
